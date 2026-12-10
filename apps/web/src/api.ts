export interface Session { tenantCode: string; email: string; name: string; permissions?: string[]; }
const KEY = "shipping.session";

// Публикация через Funnel идёт по префиксу /shipping/, API — по /shipping-api.
export const API_BASE = location.pathname.startsWith("/shipping") ? "/shipping-api" : "/api";
export function apiUrl(path: string): string {
  return path.startsWith("/api/") ? API_BASE + path.slice(4) : path;
}
export function getSession(): Session | null {
  const raw = localStorage.getItem(KEY);
  if (!raw) return null;
  try { return JSON.parse(raw) as Session; } catch { return null; }
}
export function setSession(s: Session | null): void {
  if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY);
}
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const s = getSession();
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (s) { headers["x-tenant-code"] = s.tenantCode; headers["x-user-email"] = s.email; }
  const res = await fetch(apiUrl(path), { ...init, headers: { ...headers, ...(init.headers as Record<string, string> ?? {}) } });
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error((body && (body.message || body.error)) || "HTTP " + res.status);
  return body as T;
}