export interface CallLike { arrived_at: string | Date; departed_at?: string | Date | null; status: string; }

export function toIso(value: string | Date): number {
  return (value instanceof Date ? value : new Date(value)).getTime();
}

export function intervalsOverlap(a: CallLike, b: CallLike): boolean {
  const aStart = toIso(a.arrived_at);
  const aEnd = a.departed_at ? toIso(a.departed_at) : null;
  const bStart = toIso(b.arrived_at);
  const bEnd = b.departed_at ? toIso(b.departed_at) : null;
  if (aEnd !== null && bEnd !== null) return aStart < bEnd && bStart < aEnd;
  return true;
}

export function findBerthConflict(existing: CallLike[], candidate: CallLike): CallLike | null {
  const active = existing.filter((c) => c.status === "planned" || c.status === "berthed");
  for (const c of active) if (intervalsOverlap(c, candidate)) return c;
  return null;
}

export function stayHours(call: CallLike): number | null {
  if (!call.departed_at) return null;
  const hours = (toIso(call.departed_at) - toIso(call.arrived_at)) / 3600000;
  return Math.round(hours * 100) / 100;
}

export function productivity(quantity: number, startedAt: string, endedAt: string | null): number | null {
  if (!endedAt) return null;
  const hours = (toIso(endedAt) - toIso(startedAt)) / 3600000;
  if (hours <= 0) return null;
  return Math.round((quantity / hours) * 1000) / 1000;
}

export function validateCall(input: { arrivedAt?: string }): string[] {
  const errors: string[] = [];
  if (!input.arrivedAt || Number.isNaN(Date.parse(input.arrivedAt))) errors.push("arrivedAt is required");
  return errors;
}