# ADR-0001: Стек и структура репозитория

Статус: принято · 10.12.2026

## Контекст
Спецификация фиксирует NestJS/TypeScript, PostgreSQL, Redis, S3-совместимое хранилище и React. Альтернатива Python/FastAPI расходится с документом.

## Решение
- Монорепозиторий на npm workspaces: apps/api, apps/web, packages/contracts.
- API: NestJS 11, TypeScript 5, сборка через tsc.
- БД: PostgreSQL 16, доступ через pg и SQL-миграции. ORM на старте нет: меньше магии в границах схем.
- Очередь событий: Redis 7 Streams, outbox-таблица в БД.
- Файлы: MinIO (S3 API) в Docker Compose.
- Веб: React 18 + Vite. Тесты: Vitest. CI: GitHub Actions.

## Последствия
- Общие типы между API и вебом живут в packages/contracts.
- Ручные миграции и явные SQL-запросы: медленнее на старте, предсказуемее в границах.
- Смена части стека оформляется новым ADR.