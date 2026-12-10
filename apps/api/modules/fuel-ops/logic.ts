export interface ConsumptionRow { day: string; fuel_type: string; quantity_mt: number; }
export interface ReceiptRow { received_mt: number; }

export function totalsByFuel(rows: ConsumptionRow[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) out[r.fuel_type] = Math.round(((out[r.fuel_type] ?? 0) + Number(r.quantity_mt)) * 1000) / 1000;
  return out;
}

export function averagePerDay(rows: ConsumptionRow[]): number {
  if (rows.length === 0) return 0;
  const days = new Set(rows.map((r) => r.day));
  const total = rows.reduce((acc, r) => acc + Number(r.quantity_mt), 0);
  return Math.round((total / days.size) * 1000) / 1000;
}

export function bunkerBalance(planned: number, received: number): { planned: number; received: number; difference: number; fulfilled: number } {
  const difference = Math.round((received - planned) * 1000) / 1000;
  const fulfilled = planned > 0 ? Math.min(100, Math.round((received / planned) * 1000) / 10) : 0;
  return { planned, received, difference, fulfilled };
}

export function validateConsumption(input: { day?: string; quantityMt?: number; fuelType?: string }): string[] {
  const errors: string[] = [];
  if (!input.day || Number.isNaN(Date.parse(input.day))) errors.push("day is required");
  if (input.quantityMt === undefined || input.quantityMt < 0) errors.push("quantity must be non-negative");
  if (!input.fuelType || !["HFO","VLSFO","MGO","LSMGO"].includes(input.fuelType)) errors.push("unknown fuel type");
  return errors;
}
export interface FuelVarianceRow { fuel_type: string; planned_mt: number; consumed_mt: number; }
export interface FuelVariance {
  plannedMt: number;
  consumedMt: number;
  varianceMt: number;
  variancePct: number;
  status: "ok" | "warning" | "critical";
  byFuel: Array<{ fuel_type: string; plannedMt: number; consumedMt: number; variancePct: number; status: string }>;
}

export function varianceStatus(variancePct: number, thresholdPct = 10): "ok" | "warning" | "critical" {
  if (variancePct <= 0) return "ok";
  if (variancePct <= thresholdPct) return "warning";
  return "critical";
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const round1 = (n: number) => Math.round(n * 10) / 10;

export function voyageVariance(rows: FuelVarianceRow[], thresholdPct = 10): FuelVariance {
  const plannedMt = round3(rows.reduce((a, r) => a + Number(r.planned_mt), 0));
  const consumedMt = round3(rows.reduce((a, r) => a + Number(r.consumed_mt), 0));
  const varianceMt = round3(consumedMt - plannedMt);
  const variancePct = plannedMt > 0 ? round1(((consumedMt - plannedMt) / plannedMt) * 100) : 0;
  const byFuel = rows.map((r) => {
    const planned = Number(r.planned_mt);
    const consumed = Number(r.consumed_mt);
    const pct = planned > 0 ? round1(((consumed - planned) / planned) * 100) : 0;
    return { fuel_type: r.fuel_type, plannedMt: round3(planned), consumedMt: round3(consumed), variancePct: pct, status: varianceStatus(pct, thresholdPct) };
  });
  return { plannedMt, consumedMt, varianceMt, variancePct, status: varianceStatus(variancePct, thresholdPct), byFuel };
}