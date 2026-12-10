module.exports = {
  forbidden: [
    {
      name: "no-cross-module-internals",
      severity: "error",
      from: { path: "^apps/api/src/modules/([^/]+)/" },
      to: { path: "^apps/api/src/modules/(?!$1)([^/]+)/(?!index\\.ts)" }
    },
    {
      name: "no-core-into-modules",
      severity: "error",
      from: { path: "^apps/api/src/core/" },
      to: { path: "^apps/api/src/modules/" }
    }
  ],
  options: { doNotFollow: { path: "node_modules" }, tsPreCompilationDeps: true }
};