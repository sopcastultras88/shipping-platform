export type WorkOrderStatus = "open" | "in_progress" | "done" | "cancelled";
const ALLOWED: Record<WorkOrderStatus, WorkOrderStatus[]> = {
  open: ["in_progress", "done", "cancelled"],
  in_progress: ["done", "cancelled"],
  done: [],
  cancelled: []
};

export function canTransition(from: string, to: WorkOrderStatus): boolean {
  const allowed = ALLOWED[from as WorkOrderStatus];
  return Boolean(allowed && allowed.includes(to));
}

export function nextDue(lastDone: string, intervalDays: number): string {
  const d = new Date(lastDone + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + intervalDays);
  return d.toISOString().slice(0, 10);
}

export function toDateString(value: string | Date): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

export function daysUntil(date: string | Date, today = new Date()): number {
  const target = Date.parse(toDateString(date) + "T00:00:00Z");
  const base = Date.parse(today.toISOString().slice(0, 10) + "T00:00:00Z");
  return Math.round((target - base) / 86400000);
}

export type CertState = "expired" | "warning" | "ok";

export function certificateState(expiresOn: string | Date, today = new Date(), warningDays = 30): CertState {
  const days = daysUntil(expiresOn, today);
  if (days < 0) return "expired";
  if (days <= warningDays) return "warning";
  return "ok";
}

export function isOverdue(nextDueDate: string | Date | null, today = new Date()): boolean {
  if (!nextDueDate) return false;
  return daysUntil(nextDueDate, today) < 0;
}