#!/usr/bin/env bash
# Запуск демонстрации в один клик: база, миграции, модули, сервисы, прогон сценария.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== 1. База и кеш"
docker compose up -d postgres redis >/dev/null
for i in $(seq 1 30); do
  docker compose exec -T postgres pg_isready -U "${POSTGRES_USER:-shipping}" -d "${POSTGRES_DB:-shipping}" >/dev/null 2>&1 && break
  sleep 1
done
echo "PostgreSQL готов"

echo "== 2. Переменные окружения"
if [ ! -f .env ]; then cp .env.example .env 2>/dev/null || true; fi
set -a; . ./.env; set +a

echo "== 3. Миграции"
node apps/api/scripts/migrate.mjs

echo "== 4. Сборка"
npm run build >/dev/null

echo "== 5. Сервисы"
systemctl --user restart shipping-api shipping-web shipping-pwa 2>/dev/null || {
  echo "Сервисы systemd не найдены, запускаю API напрямую в фоне";
  nohup node apps/api/dist/main.js >/tmp/shipping-api.log 2>&1 &
}
sleep 5

echo "== 6. Модули"
for m in voyage-ops fuel-ops charter finance procurement fleet hse crew docs port crm; do
  curl -s -o /dev/null -X POST -H 'x-tenant-code: demo' -H 'x-user-email: admin@demo.shipping' "http://127.0.0.1:3000/api/core/modules/$m/install" || true
  curl -s -o /dev/null -X POST -H 'x-tenant-code: demo' -H 'x-user-email: admin@demo.shipping' "http://127.0.0.1:3000/api/core/modules/$m/activate" || true
  printf '%s ' "$m"
done
echo

echo "== 7. Сценарий"
node scripts/demo.mjs

echo ""
echo "Офис:  http://localhost:5173/?as=admin@demo.shipping"
echo "Борт:  http://localhost:5174/"
echo "API:   http://localhost:3000/api/health"
