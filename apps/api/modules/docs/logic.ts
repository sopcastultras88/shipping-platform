export const MAX_SIZE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_TYPES = ["application/pdf", "image/png", "image/jpeg", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"];

export function validateUpload(input: { filename?: string; contentType?: string; sizeBytes?: number }): string[] {
  const errors: string[] = [];
  if (!input.filename || !input.filename.trim()) errors.push("filename is required");
  if (!input.contentType || !ALLOWED_TYPES.includes(input.contentType)) errors.push("content type is not allowed");
  if (!input.sizeBytes || input.sizeBytes <= 0) errors.push("file is empty");
  else if (input.sizeBytes > MAX_SIZE_BYTES) errors.push("file exceeds 5 MB");
  return errors;
}

export function nextVersion(existing: number[]): number {
  return existing.length === 0 ? 1 : Math.max(...existing) + 1;
}

export function expiryState(expiresOn: string | Date | null, today = new Date(), warningDays = 30): "none" | "expired" | "warning" | "ok" {
  if (!expiresOn) return "none";
  const value = expiresOn instanceof Date ? expiresOn.toISOString().slice(0, 10) : String(expiresOn).slice(0, 10);
  const target = Date.parse(value + "T00:00:00Z");
  const base = Date.parse(today.toISOString().slice(0, 10) + "T00:00:00Z");
  const days = Math.round((target - base) / 86400000);
  if (days < 0) return "expired";
  if (days <= warningDays) return "warning";
  return "ok";
}