export interface ExceptionWindow { from: string; to: string; }

export interface StatementInput {
  commencedAt: string;
  completedAt: string;
  exceptions?: ExceptionWindow[];
}

export interface StatementResult {
  totalHours: number;
  excludedHours: number;
  usedHours: number;
  demurrageHours: number;
  direction: "demurrage" | "despatch" | "none";
  amount: number;
}

function hours(a: string, b: string): number {
  return (Date.parse(b) - Date.parse(a)) / 3600000;
}

export function validateStatement(input: StatementInput): string[] {
  const errors: string[] = [];
  if (!input.commencedAt || Number.isNaN(Date.parse(input.commencedAt))) errors.push("commencedAt is required");
  if (!input.completedAt || Number.isNaN(Date.parse(input.completedAt))) errors.push("completedAt is required");
  if (input.commencedAt && input.completedAt && Date.parse(input.completedAt) <= Date.parse(input.commencedAt)) errors.push("completedAt must be after commencedAt");
  return errors;
}

export function calculateStatement(
  input: StatementInput,
  params: { laytimeHours: number; demurragePerDay: number; despatchPerDay: number }
): StatementResult {
  const totalHours = hours(input.commencedAt, input.completedAt);
  const excluded = (input.exceptions ?? []).reduce((acc, e) => acc + Math.max(0, hours(e.from, e.to)), 0);
  const usedHours = Math.max(0, totalHours - excluded);
  const diff = usedHours - params.laytimeHours;
  if (diff <= 0) {
    const despatchHours = Math.abs(diff);
    const amount = round2((despatchHours / 24) * params.despatchPerDay);
    return { totalHours: round2(totalHours), excludedHours: round2(excluded), usedHours: round2(usedHours), demurrageHours: 0, direction: amount > 0 ? "despatch" : "none", amount };
  }
  const amount = round2((diff / 24) * params.demurragePerDay);
  return { totalHours: round2(totalHours), excludedHours: round2(excluded), usedHours: round2(usedHours), demurrageHours: round2(diff), direction: "demurrage", amount };
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function canApprove(status: string, actor: string, createdBy: string): string | null {
  if (status !== "draft") return "statement is already approved";
  if (!actor) return "actor is required";
  if (actor === createdBy) return "author cannot approve own statement";
  return null;
}