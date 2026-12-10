import { Pool, type PoolClient } from "pg";

// Пул приложения: роль без BYPASSRLS, поэтому политики арендатора действуют всегда.
export const appPool = new Pool({
  connectionString: process.env.APP_DATABASE_URL ?? process.env.DATABASE_URL,
  max: 5
});

// Пул администратора: миграции, подготовка тестовых данных, обход RLS осознанно.
export const adminPool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 2
});

export async function withTenant<T>(tenantId: string, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await appPool.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.tenant_id', $1, true)", [tenantId]);
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }
}