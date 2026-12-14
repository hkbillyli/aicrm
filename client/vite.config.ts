import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import pkg from "./package.json";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Surface version info in the UI footer (see components/Layout.tsx).
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  server: {
    port: 5173,
    // Listen on all interfaces so the nginx container can reach this dev
    // server via host.docker.internal (localhost-only binding is not
    // guaranteed to be reachable from containers on Docker Desktop).
    host: true,
    // Accept any Host header (requests arrive through the nginx proxy on
    // port 80, possibly via localhost or a LAN IP). Dev-only convenience.
    allowedHosts: true,
    proxy: {
      "/api": {
        target: "http://localhost:3001",
        changeOrigin: true,
      },
    },
  },
});