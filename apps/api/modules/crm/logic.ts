export type QuoteStatus = "draft" | "sent" | "accepted" | "rejected" | "expired";
const ALLOWED: Record<QuoteStatus, QuoteStatus[]> = {
  draft: ["sent", "rejected"],
  sent: ["accepted", "rejected", "expired"],
  accepted: [],
  rejected: [],
  expired: []
};

export function canTransition(from: string, to: QuoteStatus): boolean {
  const allowed = ALLOWED[from as QuoteStatus];
  return Boolean(allowed && allowed.includes(to));
}

export function toDay(value: string | Date): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

export function contractActive(validFrom: string | Date, validTo: string | Date | null | undefined, today = new Date()): boolean {
  const day = today.toISOString().slice(0, 10);
  if (toDay(validFrom) > day) return false;
  if (validTo && toDay(validTo) < day) return false;
  return true;
}

export function quoteExpired(validUntil: string | Date | null | undefined, today = new Date()): boolean {
  if (!validUntil) return false;
  return toDay(validUntil) < today.toISOString().slice(0, 10);
}

export function validateContract(input: { number?: string; kind?: string; validFrom?: string }): string[] {
  const errors: string[] = [];
  if (!input.number || !input.number.trim()) errors.push("number is required");
  if (!input.kind || !["freight","hire","service","agency"].includes(input.kind)) errors.push("unknown contract kind");
  if (!input.validFrom || Number.isNaN(Date.parse(input.validFrom))) errors.push("validFrom is required");
  return errors;
}