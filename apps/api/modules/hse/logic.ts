export type IncidentStatus = "reported" | "investigating" | "capa" | "closed";
const ALLOWED: Record<IncidentStatus, IncidentStatus[]> = {
  reported: ["investigating"],
  investigating: ["capa"],
  capa: ["closed"],
  closed: []
};

export function canTransition(from: string, to: IncidentStatus): boolean {
  const allowed = ALLOWED[from as IncidentStatus];
  return Boolean(allowed && allowed.includes(to));
}

export interface CapaLike { status: string; }

export function closeBlockers(rootCause: string | null | undefined, capas: CapaLike[]): string[] {
  const blockers: string[] = [];
  if (!rootCause || !rootCause.trim()) blockers.push("root cause is required");
  if (capas.length === 0) blockers.push("at least one CAPA is required");
  if (capas.some((c) => c.status === "open")) blockers.push("all CAPA must be closed");
  return blockers;
}

export function canClose(rootCause: string | null | undefined, capas: CapaLike[]): boolean {
  return closeBlockers(rootCause, capas).length === 0;
}

export function validateIncident(input: { kind?: string; severity?: string; description?: string; occurredAt?: string }): string[] {
  const errors: string[] = [];
  const kinds = ["injury","equipment","environment","near_miss","security"];
  const severities = ["low","medium","high","critical"];
  if (!input.kind || !kinds.includes(input.kind)) errors.push("unknown kind");
  if (!input.severity || !severities.includes(input.severity)) errors.push("unknown severity");
  if (!input.description || !input.description.trim()) errors.push("description is required");
  if (!input.occurredAt || Number.isNaN(Date.parse(input.occurredAt))) errors.push("occurredAt is required");
  return errors;
}

export function severityWeight(severity: string): number {
  return { low: 1, medium: 2, high: 3, critical: 4 }[severity] ?? 0;
}