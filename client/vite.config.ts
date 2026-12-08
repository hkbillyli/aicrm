import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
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