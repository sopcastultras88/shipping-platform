import { meta, outbox, remove, setMeta } from "./db";

export const HEADERS: Record<string, string> = {
  "x-tenant-code": "demo",
  "x-user-email": "captain@demo.shipping",
  "content-type": "application/json"
};

export interface SyncOutcome { applied: number; failed: number; conflicts: number; errors: string[]; }

export async function push(): Promise<SyncOutcome> {
  const ops = await outbox();
  const outcome: SyncOutcome = { applied: 0, failed: 0, conflicts: 0, errors: [] };
  if (ops.length === 0) return outcome;
  const payload = ops.map((o) => ({
    operationId: o.id,
    entity: o.entity,
    action: o.action,
    id: o.recordId,
    baseVersion: o.baseVersion,
    payload: o.payload
  }));
  const res = await fetch("/api/core/sync/push", { method: "POST", headers: HEADERS, body: JSON.stringify({ operations: payload }) });
  if (!res.ok) { outcome.errors.push("HTTP " + res.status); return outcome; }
  const data = await res.json();
  for (let i = 0; i < data.results.length; i += 1) {
    const r = data.results[i];
    const op = ops[i];
    if (r.status === "applied") { outcome.applied += 1; await remove(op.id); }
    else if (r.status === "duplicate") { await remove(op.id); }
    else if (r.status === "conflict") { outcome.conflicts += 1; await setMeta("conflict:" + op.id, JSON.stringify(r.current ?? {})); }
    else { outcome.failed += 1; outcome.errors.push(r.status + (r.reason ? ": " + r.reason : "")); }
  }
  return outcome;
}

export interface PullOutcome { count: number; cursor: string; }

export async function pull(): Promise<PullOutcome> {
  const since = (await meta("cursor")) ?? "1970-01-01T00:00:00Z";
  const res = await fetch("/api/core/sync/pull?since=" + encodeURIComponent(since) + "&limit=200", { headers: HEADERS });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const data = await res.json();
  await setMeta("cursor", data.cursor);
  await setMeta("lastPull", new Date().toISOString());
  return { count: data.items.length, cursor: data.cursor };
}