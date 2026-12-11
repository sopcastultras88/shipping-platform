export const FUEL_TYPES = ["HFO", "VLSFO", "MGO", "LSMGO"] as const;
export const CARGO_TYPES = ["bulk", "container", "general", "liquid"] as const;
export const PORT_COST_CATEGORIES = ["port", "agency"] as const;

export interface TermsInput {
  quantity?: number | null;
  unitCode?: string | null;
  freightBasis: "per_unit" | "lumpsum";
  freightRate: number;
  currency: string;
  fxRate?: number;
  commissionPct?: number;
}
export interface CostInput { category: string; amount: number; }
export interface FuelPlanInput { fuelType: string; plannedMt: number; pricePerMt: number; }
export interface EstimateInput {
  terms: TermsInput;
  fuelCostOverride?: number;
  costs?: CostInput[];
  fuel?: FuelPlanInput[];
  plannedStart?: string | null;
  plannedEnd?: string | null;
}
export interface Estimate {
  currency: string;
  revenue: number;
  commission: number;
  revenueNet: number;
  fuelCost: number;
  portCost: number;
  otherCost: number;
  totalCost: number;
  margin: number;
  marginBase: number;
  days: number;
  tcePerDay: number;
  breakeven: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const r1 = (n: number) => Math.round(n * 10) / 10;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

export function toDay(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

export function daysBetween(start?: string | Date | null, end?: string | Date | null): number {
  const from = toDay(start);
  const to = toDay(end);
  if (!from || !to) return 1;
  const a = Date.parse(from + "T00:00:00Z");
  const b = Date.parse(to + "T00:00:00Z");
  if (Number.isNaN(a) || Number.isNaN(b)) return 1;
  return Math.max(1, Math.round((b - a) / 86400000));
}

export function validateTerms(terms: TermsInput): string[] {
  const errors: string[] = [];
  if (!terms) return ["terms are required"];
  if (!terms.freightBasis || (terms.freightBasis !== "per_unit" && terms.freightBasis !== "lumpsum")) errors.push("freightBasis must be per_unit or lumpsum");
  if (terms.freightRate === undefined || terms.freightRate === null || Number(terms.freightRate) < 0) errors.push("freightRate must be non-negative");
  if (terms.freightBasis === "per_unit" && (!terms.quantity || Number(terms.quantity) <= 0)) errors.push("quantity must be positive for per_unit freight");
  if (terms.freightBasis === "per_unit" && !terms.unitCode) errors.push("unitCode is required for per_unit freight");
  if (!terms.currency || !/^[A-Z]{3}$/.test(String(terms.currency))) errors.push("currency must be a three-letter code");
  if (terms.fxRate !== undefined && Number(terms.fxRate) <= 0) errors.push("fxRate must be positive");
  if (terms.commissionPct !== undefined && (Number(terms.commissionPct) < 0 || Number(terms.commissionPct) > 100)) errors.push("commissionPct must be between 0 and 100");
  return errors;
}

export function validateSchedule(start?: string | null, end?: string | null): string[] {
  const errors: string[] = [];
  if (start && Number.isNaN(Date.parse(start))) errors.push("plannedStart is not a date");
  if (end && Number.isNaN(Date.parse(end))) errors.push("plannedEnd is not a date");
  if (start && end && Date.parse(end) < Date.parse(start)) errors.push("plannedEnd must not be earlier than plannedStart");
  return errors;
}

export function computeEstimate(input: EstimateInput): Estimate {
  const t = input.terms;
  const qty = Number(t.quantity ?? 0);
  const rate = Number(t.freightRate ?? 0);
  const fx = Number(t.fxRate ?? 1);
  const commissionPct = Number(t.commissionPct ?? 0);
  const revenue = t.freightBasis === "per_unit" ? qty * rate : rate;
  const commission = revenue * (commissionPct / 100);
  const revenueNet = revenue - commission;
  const fuelCost = input.fuelCostOverride !== undefined
    ? Number(input.fuelCostOverride)
    : (input.fuel ?? []).reduce((acc, f) => acc + Number(f.plannedMt) * Number(f.pricePerMt), 0);
  let portCost = 0;
  let otherCost = 0;
  for (const c of input.costs ?? []) {
    if ((PORT_COST_CATEGORIES as readonly string[]).includes(c.category)) portCost += Number(c.amount);
    else if (c.category !== "fuel") otherCost += Number(c.amount);
  }
  const totalCost = fuelCost + portCost + otherCost;
  const margin = revenueNet - totalCost;
  const days = daysBetween(input.plannedStart, input.plannedEnd);
  const breakeven = t.freightBasis === "per_unit" && qty > 0 ? totalCost / qty : totalCost;
  return {
    currency: t.currency,
    revenue: r2(revenue),
    commission: r2(commission),
    revenueNet: r2(revenueNet),
    fuelCost: r2(fuelCost),
    portCost: r2(portCost),
    otherCost: r2(otherCost),
    totalCost: r2(totalCost),
    margin: r2(margin),
    marginBase: r2(margin * fx),
    days,
    tcePerDay: r2(margin / days),
    breakeven: r2(breakeven)
  };
}

export function nextVoyageNumber(existing: string[], year: number): string {
  const prefix = "VOY-" + year + "-";
  const used = existing
    .filter((n) => n.startsWith(prefix))
    .map((n) => Number(n.slice(prefix.length)))
    .filter((n) => Number.isFinite(n));
  const next = used.length ? Math.max(...used) + 1 : 100;
  return prefix + String(next).padStart(3, "0");
}

export function legsFromPorts(ports: string[]): Array<{ from: string; to: string }> {
  const legs: Array<{ from: string; to: string }> = [];
  for (let i = 0; i < ports.length - 1; i += 1) legs.push({ from: ports[i], to: ports[i + 1] });
  return legs;
}

export function validateRoute(loadPortId?: string | null, dischargePortId?: string | null, via: string[] = []): string[] {
  const errors: string[] = [];
  if (!loadPortId) errors.push("load port is required");
  if (!dischargePortId) errors.push("discharge port is required");
  if (loadPortId && dischargePortId && loadPortId === dischargePortId) errors.push("load and discharge ports must differ");
  if (via.length > 3) errors.push("no more than three intermediate ports");
  if (via.includes(String(loadPortId)) || via.includes(String(dischargePortId))) errors.push("intermediate port duplicates load or discharge port");
  return errors;
}
