import { Router } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { prisma } from "../db";
import { config } from "../config";
import { requireAuth } from "../middleware/auth";
import { ApiError } from "../lib/errors";
import { getLlmConfig, extractNamecard } from "../services/llm";
import { FieldSchema } from "../services/fields";

const router = Router();
router.use(requireAuth);

const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

fs.mkdirSync(config.uploadDir, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, config.uploadDir),
    filename: (_req, file, cb) =>
      cb(null, `${crypto.randomUUID()}${ALLOWED_TYPES[file.mimetype] || ".jpg"}`),
  }),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_TYPES[file.mimetype]) {
      cb(null, true);
    } else {
      cb(new ApiError(400, "Only JPEG, PNG or WebP images are allowed", "UNSUPPORTED_FILE"));
    }
  },
});

async function getFields(userId: string): Promise<FieldSchema[]> {
  const settings = await prisma.settings.findUnique({ where: { userId } });
  return (settings?.fields as unknown as FieldSchema[]) ?? [];
}

/**
 * POST /api/namecards/import  (multipart field: "image")
 * Saves the image, runs OCR, and returns the namecard record.
 * - success  -> status "pending" with ocrRaw.values ready for review
 * - failure  -> status "error" with ocrError message (retryable)
 */
router.post("/import", upload.single("image"), async (req, res, next) => {
  const userId = req.user!.id;
  try {
    if (!req.file) {
      throw new ApiError(400, "No image file provided (field name must be 'image')", "NO_FILE");
    }

    let namecard;
    try {
      namecard = await prisma.namecard.create({
        data: {
          userId,
          filePath: req.file.filename,
          mimeType: req.file.mimetype,
          status: "processing",
        },
      });
    } catch (err) {
      // record failed to save -> don't orphan the file
      fs.unlink(req.file.path, () => undefined);
      throw err;
    }

    try {
      const llmConfig = await getLlmConfig(userId);
      if (!llmConfig) {
        throw new ApiError(
          400,
          "LLM is not configured yet. Add your API endpoint, key and model in Settings, then retry this namecard.",
          "LLM_NOT_CONFIGURED"
        );
      }
      const fields = await getFields(userId);
      const imageBuffer = fs.readFileSync(req.file.path);
      const { values, raw } = await extractNamecard(
        llmConfig,
        imageBuffer.toString("base64"),
        req.file.mimetype,
        fields
      );
      namecard = await prisma.namecard.update({
        where: { id: namecard.id },
        data: { status: "pending", ocrRaw: { values, raw } as any, ocrError: null },
      });
    } catch (ocrErr) {
      const message =
        ocrErr instanceof ApiError ? ocrErr.message : "OCR failed unexpectedly";
      namecard = await prisma.namecard.update({
        where: { id: namecard.id },
        data: { status: "error", ocrError: message },
      });
    }

    res.status(201).json({ namecard });
  } catch (err) {
    next(err);
  }
});

/** GET /api/namecards?status=pending|error|approved|discarded|all */
router.get("/", async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const where: any = { userId };
    if (status && status !== "all") {
      where.status = status;
    }
    const items = await prisma.namecard.findMany({
      where,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        status: true,
        ocrRaw: true,
        ocrError: true,
        createdAt: true,
        contactId: true,
      },
    });
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

/** GET /api/namecards/count?status=pending — badge counter */
router.get("/count", async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const status = typeof req.query.status === "string" ? req.query.status : "pending";
    const count = await prisma.namecard.count({
      where: { userId, status: status as any },
    });
    res.json({ count });
  } catch (err) {
    next(err);
  }
});

/** GET /api/namecards/:id — single record for the review screen */
router.get("/:id", async (req, res, next) => {
  try {
    const nc = await prisma.namecard.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });
    if (!nc) {
      throw new ApiError(404, "Namecard not found", "NOT_FOUND");
    }
    res.json({ namecard: nc });
  } catch (err) {
    next(err);
  }
});

/** GET /api/namecards/:id/image — authenticated image serving */
router.get("/:id/image", async (req, res, next) => {
  try {
    const nc = await prisma.namecard.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });
    if (!nc) {
      throw new ApiError(404, "Namecard not found", "NOT_FOUND");
    }
    const filePath = path.join(config.uploadDir, nc.filePath);
    if (!fs.existsSync(filePath)) {
      throw new ApiError(404, "Image file is missing", "NOT_FOUND");
    }
    res.type(nc.mimeType).sendFile(filePath);
  } catch (err) {
    next(err);
  }
});

/** POST /api/namecards/:id/retry — re-run OCR (after fixing settings or a transient error) */
router.post("/:id/retry", async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const nc = await prisma.namecard.findFirst({
      where: { id: req.params.id, userId },
    });
    if (!nc) {
      throw new ApiError(404, "Namecard not found", "NOT_FOUND");
    }
    if (nc.status === "approved") {
      throw new ApiError(409, "This namecard was already submitted as a contact", "ALREADY_APPROVED");
    }

    await prisma.namecard.update({
      where: { id: nc.id },
      data: { status: "processing", ocrError: null },
    });

    try {
      const llmConfig = await getLlmConfig(userId);
      if (!llmConfig) {
        throw new ApiError(
          400,
          "LLM is not configured yet. Add your API endpoint, key and model in Settings, then retry.",
          "LLM_NOT_CONFIGURED"
        );
      }
      const fields = await getFields(userId);
      const imageBuffer = fs.readFileSync(path.join(config.uploadDir, nc.filePath));
      const { values, raw } = await extractNamecard(
        llmConfig,
        imageBuffer.toString("base64"),
        nc.mimeType,
        fields
      );
      const updated = await prisma.namecard.update({
        where: { id: nc.id },
        data: { status: "pending", ocrRaw: { values, raw } as any, ocrError: null },
      });
      res.json({ namecard: updated });
    } catch (ocrErr) {
      const message =
        ocrErr instanceof ApiError ? ocrErr.message : "OCR failed unexpectedly";
      const updated = await prisma.namecard.update({
        where: { id: nc.id },
        data: { status: "error", ocrError: message },
      });
      res.status(502).json({ namecard: updated });
    }
  } catch (err) {
    next(err);
  }
});

/** DELETE /api/namecards/:id — discard (removes record + image file) */
router.delete("/:id", async (req, res, next) => {
  try {
    const nc = await prisma.namecard.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
    });
    if (!nc) {
      throw new ApiError(404, "Namecard not found", "NOT_FOUND");
    }
    await prisma.namecard.delete({ where: { id: nc.id } });
    fs.unlink(path.join(config.uploadDir, nc.filePath), () => undefined);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;