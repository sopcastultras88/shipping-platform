import type { Router } from "express";

export const manifest = {
  id: "example",
  name: "Example Module",
  version: "1.0.0",
  coreApi: "^1",
  schema: "mod_example"
};

export function register(router: Router, _ctx?: unknown): void {
  router.get("/ping", (_req, res) => {
    res.json({ module: manifest.id, version: manifest.version, at: new Date().toISOString() });
  });
}
