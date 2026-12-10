// Общие типы контрактов API и модулей.
export interface HealthPayload {
  status: "ok" | "degraded";
  service: string;
  version: string;
  time: string;
  checks?: Record<string, "ok" | "fail">;
}

export interface TenantScoped {
  tenantId: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}