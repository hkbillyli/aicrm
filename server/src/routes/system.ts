import { Router } from "express";
import { spawn } from "child_process";
import { requireAuth } from "../middleware/auth";
import { ApiError } from "../lib/errors";

/**
 * Admin-only self-update endpoint.
 *
 * The API container cannot run `git pull` + `docker compose up` on itself
 * (it would be replaced mid-request), so the work is delegated to a short
 * helper container started on the host Docker daemon via the mounted socket.
 * The helper outlives the API container replacement; its logs stay readable
 * with `docker logs`.
 */

const router = Router();
router.use(requireAuth);

const HELPER_NAME = "crm-update";
const REPO_DIR = process.env.UPDATE_REPO_DIR || "/root/ainamecard/aicrm";
const COMPOSE_FILE = process.env.UPDATE_COMPOSE_FILE || "docker-compose.prod.yml";
const HELPER_IMAGE = process.env.UPDATE_HELPER_IMAGE || "docker:cli";

function requireAdmin(req: { user?: { role: string } }) {
  if (req.user?.role !== "admin") {
    throw new ApiError(403, "Administrator role required", "FORBIDDEN");
  }
}

interface DockerResult {
  code: number;
  stdout: string;
  stderr: string;
}

function runDocker(args: string[]): Promise<DockerResult> {
  return new Promise((resolve) => {
    const child = spawn("docker", args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("close", (code) => resolve({ code: code ?? 1, stdout, stderr }));
    child.on("error", (err) =>
      resolve({ code: 127, stdout, stderr: `docker CLI unavailable (${err.message})` })
    );
  });
}

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) + "…" : s;
}

/** POST /api/system/update — pull latest code and rebuild/restart the stack. */
router.post("/update", async (_req, res, next) => {
  try {
    requireAdmin(_req);

    const inspect = await runDocker(["inspect", "--format", "{{.State.Status}}", HELPER_NAME]);
    if (inspect.code === 0) {
      if (inspect.stdout.trim() === "running") {
        throw new ApiError(409, "An update is already running", "UPDATE_RUNNING");
      }
      // previous (finished) helper: remove it so logs of the new run are clean
      await runDocker(["rm", HELPER_NAME]);
    }

    const script = [
      "apk add --no-cache git",
      "git pull --ff-only",
      `docker compose -f ${COMPOSE_FILE} up -d --build`,
    ].join(" && ");

    // No --rm: keep the exited container around so the UI can still show the
    // final state and logs; it is removed before the next update.
    const result = await runDocker([
      "run",
      "-d",
      "--name",
      HELPER_NAME,
      "-v",
      "/var/run/docker.sock:/var/run/docker.sock",
      "-v",
      `${REPO_DIR}:${REPO_DIR}`,
      "-w",
      REPO_DIR,
      "-e",
      "GIT_TERMINAL_PROMPT=0",
      HELPER_IMAGE,
      "sh",
      "-c",
      script,
    ]);
    if (result.code !== 0) {
      throw new ApiError(
        500,
        `Failed to start update helper: ${truncate(result.stderr.trim() || result.stdout.trim(), 300)}`,
        "UPDATE_START_FAILED"
      );
    }

    res.json({ ok: true, started: true });
  } catch (err) {
    next(err);
  }
});

/** GET /api/system/update/status — helper state + recent logs. */
router.get("/update/status", async (_req, res, next) => {
  try {
    requireAdmin(_req);

    const inspect = await runDocker([
      "inspect",
      "--format",
      "{{.State.Status}}|{{.State.ExitCode}}",
      HELPER_NAME,
    ]);
    if (inspect.code !== 0) {
      res.json({ state: "none", running: false, exitCode: null, log: "" });
      return;
    }

    const [status, exitRaw] = inspect.stdout.trim().split("|");
    const logs = await runDocker(["logs", "--tail", "80", HELPER_NAME]);
    const logText = `${logs.stdout}${logs.stderr}`.split("\n").slice(-80).join("\n");
    const exitCode = Number(exitRaw);

    res.json({
      state: status === "running" ? "running" : "finished",
      running: status === "running",
      exitCode: Number.isFinite(exitCode) ? exitCode : null,
      log: logText,
    });
  } catch (err) {
    next(err);
  }
});

export default router;