import fs from "fs";
import path from "path";
import { prisma } from "../db";
import { config } from "../config";
import { ApiError } from "../lib/errors";
import { getLlmConfig, extractNamecard } from "./llm";
import { FieldSchema } from "./fields";

/**
 * Background OCR queue.
 *
 * Uploads only create "queued" records; this worker picks them up and runs
 * OCR independently of any HTTP request, so a disconnected browser session
 * can never interrupt (or lose) already-uploaded photos.
 */

const CONCURRENCY = 2;
const POLL_MS = 1500;

let active = 0;
let started = false;

/** Re-queue jobs left in "processing" by a previous crash/restart. */
export async function requeueInterrupted(): Promise<void> {
  const { count } = await prisma.namecard.updateMany({
    where: { status: "processing" },
    data: { status: "queued" },
  });
  if (count > 0) {
    console.log(`[ocr-queue] re-queued ${count} interrupted job(s)`);
  }
}

async function getFields(userId: string): Promise<FieldSchema[]> {
  const settings = await prisma.settings.findUnique({ where: { userId } });
  return (settings?.fields as unknown as FieldSchema[]) ?? [];
}

async function processOne(id: string): Promise<void> {
  const nc = await prisma.namecard.findUnique({ where: { id } });
  if (!nc) return;
  try {
    const llmConfig = await getLlmConfig(nc.userId);
    if (!llmConfig) {
      throw new ApiError(
        400,
        "LLM is not configured yet. Add your API endpoint, key and model in Settings, then retry this namecard.",
        "LLM_NOT_CONFIGURED"
      );
    }
    const fields = await getFields(nc.userId);
    const imageBuffer = fs.readFileSync(path.join(config.uploadDir, nc.filePath));
    const { values, raw, usage } = await extractNamecard(
      llmConfig,
      imageBuffer.toString("base64"),
      nc.mimeType,
      fields
    );
    const startedAt = nc.ocrStartedAt ?? nc.createdAt;
    const elapsedSec = Math.max(0.001, (Date.now() - startedAt.getTime()) / 1000);
    const completionTokens = usage?.completionTokens ?? null;
    await prisma.namecard.update({
      where: { id },
      data: {
        status: "pending",
        ocrRaw: { values, raw } as any,
        ocrError: null,
        ocrEndedAt: new Date(),
        ocrTokens: completionTokens,
        ocrTps: completionTokens && completionTokens > 0 ? completionTokens / elapsedSec : null,
      },
    });
  } catch (err) {
    const message = err instanceof ApiError ? err.message : "OCR failed unexpectedly";
    await prisma.namecard.update({
      where: { id },
      data: { status: "error", ocrError: message, ocrEndedAt: new Date() },
    });
  }
}

async function tick(): Promise<void> {
  if (active >= CONCURRENCY) return;
  const candidates = await prisma.namecard.findMany({
    where: { status: "queued" },
    orderBy: { createdAt: "asc" },
    take: CONCURRENCY - active,
  });
  for (const nc of candidates) {
    // atomic claim: only the worker that flips queued->processing owns the job
    const claimed = await prisma.namecard.updateMany({
      where: { id: nc.id, status: "queued" },
      data: { status: "processing", ocrStartedAt: new Date() },
    });
    if (claimed.count === 1) {
      active += 1;
      void processOne(nc.id).finally(() => {
        active -= 1;
      });
    }
  }
}

export function startOcrQueue(): void {
  if (started) return;
  started = true;
  setInterval(() => {
    void tick().catch(() => undefined);
  }, POLL_MS);
  void tick().catch(() => undefined);
}