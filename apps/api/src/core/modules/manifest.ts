export interface ModuleManifest {
  id: string;
  name: string;
  version: string;
  coreApi: string;
  schema: string;
  permissions?: string[];
  events?: { published?: string[]; consumed?: string[] };
}

export interface ModuleDefinition {
  manifest: ModuleManifest;
  register: (router: import("express").Router, ctx?: unknown) => void;
}

export function validateManifest(raw: unknown, expectedId?: string): ModuleManifest {
  const m = raw as Partial<ModuleManifest> | null;
  if (!m || typeof m !== "object") throw new Error("manifest: not an object");
  for (const key of ["id", "name", "version", "coreApi", "schema"] as const) {
    if (typeof m[key] !== "string" || !m[key]) throw new Error("manifest: missing " + key);
  }
  if (expectedId && m.id !== expectedId) throw new Error("manifest: id mismatch with directory");
  if (!/^\d+\.\d+\.\d+/.test(m.version as string)) throw new Error("manifest: version is not semver");
  if (!/^\^?1(\.|$)/.test(m.coreApi as string)) throw new Error("manifest: unsupported coreApi " + m.coreApi);
  if (!/^mod_[a-z0-9_]+$/.test(m.schema as string)) throw new Error("manifest: schema must start with mod_");
  return m as ModuleManifest;
}