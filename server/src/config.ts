import "dotenv/config";
import path from "path";

function required(name: string): string {
  const v = process.env[name];
  if (!v) {
    throw new Error(
      `Missing required environment variable: ${name}. ` +
        `Copy server/.env.example to server/.env and fill it in.`
    );
  }
  return v;
}

export const config = {
  port: parseInt(process.env.PORT || "3001", 10),
  jwtSecret: required("JWT_SECRET"),
  encryptionKey: required("ENCRYPTION_KEY"),
  uploadDir: path.resolve(process.env.UPLOAD_DIR || "./uploads"),
  clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  nodeEnv: process.env.NODE_ENV || "development",
  // Secure cookies by default in production; set COOKIE_SECURE=false when
  // serving over plain HTTP (e.g. local testing without TLS).
  cookieSecure:
    process.env.COOKIE_SECURE !== undefined
      ? process.env.COOKIE_SECURE === "true"
      : (process.env.NODE_ENV || "development") === "production",
};