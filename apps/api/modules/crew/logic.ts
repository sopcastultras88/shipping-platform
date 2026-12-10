export type DocState = "expired" | "warning" | "ok";

export function toDateString(value: string | Date): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

export function daysUntil(date: string | Date, today = new Date()): number {
  const target = Date.parse(toDateString(date) + "T00:00:00Z");
  const base = Date.parse(today.toISOString().slice(0, 10) + "T00:00:00Z");
  return Math.round((target - base) / 86400000);
}

export function documentState(expiresOn: string | Date, today = new Date(), warningDays = 30): DocState {
  const days = daysUntil(expiresOn, today);
  if (days < 0) return "expired";
  if (days <= warningDays) return "warning";
  return "ok";
}

export interface RotationLike { sign_on: string | Date; sign_off: string | Date; status: string; }

export function rotationsOverlap(a: RotationLike, b: RotationLike): boolean {
  const aOn = Date.parse(toDateString(a.sign_on)), aOff = Date.parse(toDateString(a.sign_off));
  const bOn = Date.parse(toDateString(b.sign_on)), bOff = Date.parse(toDateString(b.sign_off));
  return aOn < bOff && bOn < aOff;
}

export function findConflict(existing: RotationLike[], candidate: RotationLike): RotationLike | null {
  const active = existing.filter((r) => r.status === "planned" || r.status === "active");
  for (const r of active) if (rotationsOverlap(r, candidate)) return r;
  return null;
}

export function validateRotation(input: { signOn?: string; signOff?: string }): string[] {
  const errors: string[] = [];
  if (!input.signOn || Number.isNaN(Date.parse(input.signOn))) errors.push("signOn is required");
  if (!input.signOff || Number.isNaN(Date.parse(input.signOff))) errors.push("signOff is required");
  if (input.signOn && input.signOff && Date.parse(input.signOff) <= Date.parse(input.signOn)) errors.push("signOff must be after signOn");
  return errors;
}