import { createApp } from "./app";
import { config } from "./config";
import { requeueInterrupted, startOcrQueue } from "./services/ocrQueue";

const app = createApp();

// Background OCR worker: re-queue jobs interrupted by a crash, then start polling.
requeueInterrupted()
  .catch((err) => console.error("[ocr-queue] requeue failed:", err))
  .finally(() => startOcrQueue());

app.listen(config.port, () => {
  console.log(`CRM server listening on http://localhost:${config.port}`);
  console.log(`Health check:           http://localhost:${config.port}/api/health`);
});