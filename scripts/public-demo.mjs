import { createServer, request } from "node:http";
import { createReadStream, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";

// Публичная демонстрация: отдаёт собранный веб по префиксу /shipping
// и проксирует /shipping-api в API. Отдельный процесс, чтобы Funnel
// не зависел от dev-сервера Vite.
const PORT = Number(process.env.DEMO_PORT ?? 8098);
const ROOT = join(process.cwd(), "apps/web/dist");
const API = { host: "127.0.0.1", port: Number(process.env.API_PORT ?? 3000) };
const PREFIX = "/shipping";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2"
};

function proxy(req, res) {
  const path = req.url.replace(/^\/shipping-api/, "/api");
  const upstream = request({ host: API.host, port: API.port, path, method: req.method, headers: { ...req.headers, host: API.host + ":" + API.port } }, (up) => {
    res.writeHead(up.statusCode ?? 502, up.headers);
    up.pipe(res);
  });
  upstream.on("error", () => { res.writeHead(502); res.end("api unavailable"); });
  req.pipe(upstream);
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://local");
  if (url.pathname.startsWith("/shipping-api")) return proxy(req, res);
  // Funnel срезает префикс /shipping, локальная проверка идёт с ним.
  const path = url.pathname.startsWith(PREFIX) ? url.pathname.slice(PREFIX.length) : url.pathname;
  let rel = path || "/";
  if (rel === "/") rel = "/index.html";
  const file = normalize(join(ROOT, rel));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end("forbidden"); }
  try {
    const st = statSync(file);
    if (st.isDirectory()) throw new Error("dir");
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": extname(file) === ".html" ? "no-store" : "public, max-age=3600" });
    createReadStream(file).pipe(res);
  } catch {
    res.writeHead(200, { "content-type": TYPES[".html"], "cache-control": "no-store" });
    createReadStream(join(ROOT, "index.html")).pipe(res);
  }
});

server.listen(PORT, "127.0.0.1", () => console.log("public demo on 127.0.0.1:" + PORT + PREFIX + "/"));
