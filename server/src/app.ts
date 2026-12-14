import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import { config } from "./config";
import { errorHandler } from "./middleware/error";
import authRoutes from "./routes/auth";
import contactRoutes from "./routes/contacts";
import namecardRoutes from "./routes/namecards";
import settingsRoutes from "./routes/settings";
import backupRoutes from "./routes/backup";
import systemRoutes from "./routes/system";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.use(cors({ origin: config.clientOrigin, credentials: true }));
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, time: new Date().toISOString() });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/contacts", contactRoutes);
  app.use("/api/namecards", namecardRoutes);
  app.use("/api/settings", settingsRoutes);
  app.use("/api/backup", backupRoutes);
  app.use("/api/system", systemRoutes);

  app.use((_req, res) => {
    res.status(404).json({ error: { message: "Not found", code: "NOT_FOUND" } });
  });

  app.use(errorHandler);

  return app;
}