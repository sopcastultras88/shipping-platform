export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function toBase(amount: number, fxRate: number): number {
  if (!Number.isFinite(amount) || !Number.isFinite(fxRate) || fxRate <= 0) return 0;
  return round2(amount * fxRate);
}

export function voyageDays(start?: string | null, end?: string | null): number | null {
  if (!start || !end) return null;
  const a = Date.parse(start + "T00:00:00Z");
  const b = Date.parse(end + "T00:00:00Z");
  if (Number.isNaN(a) || Number.isNaN(b) || b <= a) return null;
  return Math.round((b - a) / 86400000);
}

export function tce(revenue: number, costs: number, days: number | null): number | null {
  if (!days || days <= 0) return null;
  return round2((revenue - costs) / days);
}

export function margin(revenue: number, costs: number): number {
  return round2(revenue - costs);
}

export function outstanding(amount: number, paid: number): number {
  return round2(Math.max(0, amount - paid));
}

export function validateCost(input: { category?: string; amount?: number; currency?: string }): string[] {
  const errors: string[] = [];
  const cats = ["fuel","port","agency","charter","crew","other"];
  if (!input.category || !cats.includes(input.category)) errors.push("unknown category");
  if (input.amount === undefined || input.amount < 0) errors.push("amount must be non-negative");
  if (!input.currency || input.currency.length !== 3) errors.push("currency must be ISO-4217");
  return errors;
}