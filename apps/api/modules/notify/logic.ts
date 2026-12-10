export type Severity = "info" | "warning" | "critical";

export function toDay(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

export function daysLeft(dueOn: string | Date | null, today = new Date()): number | null {
  if (!dueOn) return null;
  const day = toDay(dueOn) as string;
  const target = Date.parse(day + "T00:00:00Z");
  const base = Date.parse(today.toISOString().slice(0, 10) + "T00:00:00Z");
  return Math.round((target - base) / 86400000);
}

export function severityFor(days: number | null): Severity {
  if (days === null) return "info";
  if (days < 0) return "critical";
  if (days <= 14) return "warning";
  return "info";
}

export function dedupeKey(ruleCode: string, entityType: string, entityId: string | null, dueOn: string | null): string {
  const due = dueOn ? String(dueOn).slice(0, 10) : "none";
  return [ruleCode, entityType, entityId ?? "none", due].join(":");
}

export function validateThreshold(value: unknown): string[] {
  const errors: string[] = [];
  const n = Number(value);
  if (!Number.isInteger(n)) errors.push("thresholdDays must be an integer");
  else if (n < 0 || n > 365) errors.push("thresholdDays must be between 0 and 365");
  return errors;
}

export function sortAlerts<T extends { severity: string; due_on?: string | null }>(items: T[]): T[] {
  const rank: Record<string, number> = { critical: 0, warning: 1, info: 2 };
  return [...items].sort((a, b) => {
    const bySeverity = (rank[a.severity] ?? 3) - (rank[b.severity] ?? 3);
    if (bySeverity !== 0) return bySeverity;
    return String(a.due_on ?? "9999-12-31").localeCompare(String(b.due_on ?? "9999-12-31"));
  });
}