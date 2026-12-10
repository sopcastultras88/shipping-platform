export type VoyageStatus = "planned" | "in_progress" | "completed" | "cancelled";

const ALLOWED: Record<VoyageStatus, VoyageStatus[]> = {
  planned: ["in_progress", "cancelled"],
  in_progress: ["completed", "cancelled"],
  completed: [],
  cancelled: []
};

export function canTransition(from: string, to: VoyageStatus): boolean {
  const allowed = ALLOWED[from as VoyageStatus];
  if (!allowed) return false;
  return allowed.includes(to);
}

export interface NoonReportInput {
  reportedAt?: string;
  lat?: number;
  lon?: number;
  speedKn?: number;
  distanceNm?: number;
  robMt?: number;
  consumptionMt?: number;
}

export function validateNoonReport(input: NoonReportInput): string[] {
  const errors: string[] = [];
  if (!input.reportedAt || Number.isNaN(Date.parse(input.reportedAt))) errors.push("reportedAt is required");
  if (input.lat !== undefined && (input.lat < -90 || input.lat > 90)) errors.push("lat out of range");
  if (input.lon !== undefined && (input.lon < -180 || input.lon > 180)) errors.push("lon out of range");
  if (input.speedKn !== undefined && input.speedKn < 0) errors.push("speed cannot be negative");
  if (input.robMt !== undefined && input.robMt < 0) errors.push("ROB cannot be negative");
  if (input.consumptionMt !== undefined && input.consumptionMt < 0) errors.push("consumption cannot be negative");
  return errors;
}

export function voyageProgress(legsDone: number, legsTotal: number): number {
  if (legsTotal <= 0) return 0;
  return Math.min(100, Math.round((legsDone / legsTotal) * 100));
}