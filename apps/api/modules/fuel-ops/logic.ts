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