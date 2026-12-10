# Shipping Platform

Модульная платформа управления судоходной компанией: ядро (аренда, доступ, мастер-данные, реестр модулей, аудит, синхронизация) и подключаемые модули. Борт работает офлайн с пакетной синхронизацией.

Исходное ТЗ — `tz/SPEC.md`. Архитектурные решения — `docs/adr/`.

## Состав

| Компонент | Назначение |
|---|---|
| `apps/api` | NestJS, REST, PostgreSQL, RLS, реестр модулей, синхронизация |
| `apps/web` | Офисный интерфейс: рейсы, флот, аналитика |
| `apps/vessel-pwa` | Бортовой офлайн-клиент: очередь операций, синхронизация |
| `packages/contracts` | Общие типы |
| `apps/api/modules` | Модули: `voyage-ops`, `fuel-ops`, `example` |
| `apps/api/migrations` | SQL-миграции, применяются раннером |

## Архитектура коротко

- Модульный монолит: ядро + модули, каждый модуль владеет своей схемой `mod_<id>`.
- Границы проверяются в CI (`dependency-cruiser`), кросс-модульные импорты запрещены.
- Мультитенантность: `tenant_id` во всех бизнес-таблицах, PostgreSQL RLS с `app.tenant_id`, роль приложения без `BYPASSRLS`.
- Модуль объявляет манифест (`module.json`): id, версия, `coreApi`, схема, права, события.
- Активация модуля на тенанта — запись в `core.module_install`, без перезапуска.
- Аудит — append-only журнал с цепочкой хешей.
- Синхронизация: клиентская очередь (IndexedDB), идемпотентность по `operation_id`, дельта по `updated_at`, конфликт при устаревшей версии.

## Запуск

```bash
cp .env.example .env
docker compose up -d          # postgres, redis (minio — профиль storage)
npm install
npm run build
set -a; . ./.env; set +a
npm run db:migrate -w @shipping/api
npm run dev:api               # http://localhost:3000, /api/health
npm run dev:web               # http://localhost:5173
npm run dev -w @shipping/vessel-pwa  # http://localhost:5174
```

## Демо-доступ

Пароли не нужны, доступ выбирается пользователем. Тенант `demo`.

| Пользователь | Роль |
|---|---|
| `admin@demo.shipping` | администратор, все права |
| `ops@demo.shipping` | оператор рейсов |
| `captain@demo.shipping` | капитан, только чтение рейсов |

## Основные точки API

- `GET /api/health`, `GET /api/health/ready`
- `GET /api/core/me`, `GET /api/core/audit`
- `GET /api/core/modules`, `POST /api/core/modules/:id/install|activate|deactivate`
- `GET/POST /api/core/masterdata/vessels`, `ports`, `counterparties`, `units`, `currencies`, `convert`
- `GET /api/core/sync/pull`, `POST /api/core/sync/push`
- `GET /api/core/analytics/kpi`
- `GET /api/core/integrations/1c/health`, `POST /api/core/integrations/1c/exchange` (заглушка)
- `GET/POST /api/modules/voyage-ops/voyages`, `.../legs`, `.../port-calls`, `.../noon-reports`, `.../status`
- `GET/POST /api/modules/fuel-ops/consumption`, `rob`, `bunker-plans`, `bunker-receipts`, `GET /report/:voyageId`

## Гейты

```bash
npm run typecheck && npm run test && npm run deps:check && npm run build
```

## Ограничения текущего среза

- Keycloak и настоящие сессии не подключены: доступ по заголовкам, в production-guard отключён.
- MinIO недоступен в текущем окружении (Docker Hub отказывает), файловое хранилище отложено до этапа DMS.
- Интеграция с 1С и PMS — контракт и заглушка, реального обмена нет.
- Бортовой клиент проверен сборкой и API-сценариями, на планшете в море не испытывался.
- Аналитика считается по представлениям модулей; тяжёлая BI-нагрузка не проверялась.

## Документы

- `docs/adr/0001..0004` — стек, tenancy, синхронизация, контракт модуля.
- `docs/SCENARIO.md` — сценарий показа.
- `docs/GLOSSARY.md` — глоссарий терминов.
- `docs/ACCEPTANCE.md` — результаты приёмки.