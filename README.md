# Shipping Platform

Модульная платформа управления судоходной компанией. Ядро (аренда, доступ, мастер-данные, аудит, реестр модулей) и подключаемые модули; борт работает офлайн с последующей синхронизацией.

Исходное ТЗ: tz/SPEC.md. Решения: docs/adr/.

## Состав
- apps/api — NestJS, REST, PostgreSQL, Redis Streams.
- apps/web — React + Vite, офисный интерфейс.
- packages/contracts — общие типы.
- infra — вспомогательное для развёртывания.

## Запуск
1. cp .env.example .env
2. docker compose up -d
3. npm install
4. npm run build
5. npm run dev:api  (порт 3000, GET /api/health, /api/health/ready)
6. npm run dev:web  (порт 5173, прокси /api на 3000)

## Гейты
npm run typecheck && npm run test && npm run deps:check && npm run build