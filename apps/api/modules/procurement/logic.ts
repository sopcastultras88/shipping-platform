export type ReqStatus = "draft" | "submitted" | "approved" | "rejected" | "ordered" | "received" | "cancelled";

const ALLOWED: Record<ReqStatus, ReqStatus[]> = {
  draft: ["submitted", "cancelled"],
  submitted: ["approved", "rejected", "cancelled"],
  approved: ["ordered", "cancelled"],
  rejected: [],
  ordered: ["received", "cancelled"],
  received: [],
  cancelled: []
};

export function canTransition(from: string, to: ReqStatus): boolean {
  const allowed = ALLOWED[from as ReqStatus];
  return Boolean(allowed && allowed.includes(to));
}

export function canApprove(requesterEmail: string, approverEmail: string): boolean {
  return requesterEmail.trim().toLowerCase() !== approverEmail.trim().toLowerCase();
}

export interface LineInput { description?: string; quantity?: number; unitCode?: string; }

export function validateLines(lines: LineInput[]): string[] {
  const errors: string[] = [];
  if (!Array.isArray(lines) || lines.length === 0) return ["at least one line is required"];
  lines.forEach((l, i) => {
    if (!l.description || !l.description.trim()) errors.push("line " + (i + 1) + ": description is required");
    if (l.quantity === undefined || l.quantity <= 0) errors.push("line " + (i + 1) + ": quantity must be positive");
    if (!l.unitCode) errors.push("line " + (i + 1) + ": unitCode is required");
  });
  return errors;
}

export function totalEstimate(lines: Array<{ quantity: number; estPrice?: number }>): number {
  const sum = lines.reduce((acc, l) => acc + Number(l.quantity) * Number(l.estPrice ?? 0), 0);
  return Math.round(sum * 100) / 100;
}