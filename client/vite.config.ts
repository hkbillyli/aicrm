import fs from "fs";
import { execSync } from "child_process";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/**
 * Commit hash baked into the footer (v{version}-{hash}({date})).
 * In Docker the image build writes .git-hash (see client/Dockerfile);
 * on a dev machine we fall back to asking git directly.
 */
function gitHash(): string {
  try {
    const fromFile = fs.readFileSync(".git-hash", "utf8").trim();
    if (fromFile) return fromFile;
  } catch {
    // no generated file — try git
  }
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["pipe", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "unknown";
  }
}

/**
 * Build timestamp, formatted exactly as: ss mm hh dd mm yyyy
 * (e.g. 45 30 14 15 12 2026 -> "45301415122026").
 */
function buildStamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getSeconds())}${p(d.getMinutes())}${p(d.getHours())}${p(d.getDate())}${p(
    d.getMonth() + 1
  )}${d.getFullYear()}`;
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Surface version info in the UI footer (see components/Layout.tsx).
  define: {
    __GIT_HASH__: JSON.stringify(gitHash()),
    __BUILD_STAMP__: JSON.stringify(buildStamp()),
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