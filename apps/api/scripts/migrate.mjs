#!/usr/bin/env node
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import pg from "pg";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(here, "..", "migrations");
const url = process.env.DATABASE_URL;
if (!url) { console.error("DATABASE_URL is required"); process.exit(1); }

const client = new pg.Client({ connectionString: url });
await client.connect();
await client.query("create table if not exists public.schema_migrations (name text primary key, applied_at timestamptz not null default now())");

const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
const applied = new Set((await client.query("select name from public.schema_migrations")).rows.map((r) => r.name));
let count = 0;
for (const file of files) {
  if (applied.has(file)) continue;
  const sql = await readFile(path.join(dir, file), "utf8");
  await client.query("begin");
  try {
    await client.query(sql);
    await client.query("insert into public.schema_migrations (name) values ($1)", [file]);
    await client.query("commit");
    console.log(JSON.stringify({ event: "migration.applied", file }));
    count += 1;
  } catch (err) {
    await client.query("rollback");
    console.error(JSON.stringify({ event: "migration.failed", file, message: String(err) }));
    process.exit(1);
  }
}
await client.end();
console.log(JSON.stringify({ event: "migrations.done", applied: count, total: files.length }));