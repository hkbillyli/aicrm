import { Request, Response, NextFunction } from "express";
import { Prisma } from "@prisma/client";
import { ApiError } from "../lib/errors";

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof ApiError) {
    res.status(err.status).json({
      error: { message: err.message, code: err.code },
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      res.status(409).json({
        error: { message: "A record with this value already exists", code: "CONFLICT" },
      });
      return;
    }
    if (err.code === "P2025") {
      res.status(404).json({
        error: { message: "Record not found", code: "NOT_FOUND" },
      });
      return;
    }
  }

  // multer / upload errors
  if (err && typeof err === "object" && "code" in err && String((err as any).code).startsWith("LIMIT_")) {
    const msg =
      (err as any).code === "LIMIT_FILE_SIZE"
        ? "File too large (maximum 10MB)"
        : "Upload failed";
    res.status(400).json({ error: { message: msg, code: "UPLOAD_ERROR" } });
    return;
  }

  console.error("Unexpected error:", err);
  res.status(500).json({
    error: { message: "Internal server error", code: "INTERNAL" },
  });
}