import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Приложение публикуется по пути /shipping/ через Tailscale Funnel,
// поэтому базовый путь и адрес API заданы явно, а не относительно корня.
export default defineConfig({
  plugins: [react()],
  base: "/shipping/",
  server: {
    port: 5173,
    host: "127.0.0.1",
    allowedHosts: true,
    proxy: {
      "/shipping-api": {
        target: "http://localhost:3000",
        changeOrigin: true,
        rewrite: (p: string) => p.replace(/^\/shipping-api/, "/api")
      }
    }
  }
});
