import { Router } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { zipSync, unzipSync } from "fflate";
import { prisma } from "../db";
import { config } from "../config";
import { requireAuth } from "../middleware/auth";
import { ApiError } from "../lib/errors";

const router = Router();
router.use(requireAuth);

const BACKUP_APP = "contact-crm";
const BACKUP_VERSION = 1;

const zipUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, config.uploadDir),
    filename: (_req, _file, cb) => cb(null, `backup-${crypto.randomUUID()}.tmp`),
  }),
  limits: { fileSize: 100 * 1024 * 1024 }, // 100MB
  fileFilter: (_req, file, cb) => {
    const looksLikeZip =
      /zip/.test(file.mimetype) || file.originalname.toLowerCase().endsWith(".zip");
    if (looksLikeZip) cb(null, true);
    else cb(new ApiError(400, "Please choose a .zip backup file", "UNSUPPORTED_FILE"));
  },
});

/** Only allow bare file names (no directories / traversal) for image paths. */
function safeImageName(filePath: string): string | null {
  const base = path.basename(filePath);
  if (!base || base.startsWith(".")) return null;
  if (base !== filePath || base.includes("/") || base.includes("\\")) return null;
  return base;
}

const backupSchema = z.object({
  app: z.string(),
  version: z.number(),
  exportedAt: z.string().optional(),
  contacts: z
    .array(
      z.object({
        id: z.string().uuid(),
        name: z.string().min(1).max(200),
        title: z.string().max(200).default(""),
        company: z.string().max(200).default(""),
        email: z.string().max(200).default(""),
        phone: z.string().max(60).default(""),
        mobile: z.string().max(60).default(""),
        address: z.string().max(500).default(""),
        website: z.string().max(300).default(""),
        notes: z.string().max(5000).default(""),
        tags: z.array(z.string().max(50)).max(30).default([]),
        custom: z.record(z.any()).default({}),
        source: z.string().max(50).default("manual"),
        createdAt: z.string().optional(),
        updatedAt: z.string().optional(),
      })
    )
    .default([]),
  namecards: z
    .array(
      z.object({
        id: z.string().uuid(),
        status: z.enum(["processing", "pending", "approved", "discarded", "error"]),
        filePath: z.string().min(1).max(300),
        mimeType: z.string().max(100),
        ocrRaw: z.any().nullish(),
        ocrError: z.string().max(2000).nullish(),
        contactId: z.string().uuid().nullish(),
        createdAt: z.string().optional(),
        updatedAt: z.string().optional(),
      })
    )
    .default([]),
  missingImages: z.array(z.string()).default([]),
});

type BackupData = z.infer<typeof backupSchema>;

/** GET /api/backup/export — download all records + raw namecard images as a ZIP. */
router.get("/export", async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const [user, contacts, namecards] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { name: true, email: true },
      }),
      prisma.contact.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
      prisma.namecard.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    ]);

    const missingImages: string[] = [];
    const files: Record<string, Uint8Array> = {};

    const manifest = {
      app: BACKUP_APP,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      user: user ? { name: user.name, email: user.email } : null,
      counts: { contacts: contacts.length, namecards: namecards.length },
      contacts,
      namecards,
      missingImages,
    };

    for (const nc of namecards) {
      const filePath = path.join(config.uploadDir, nc.filePath);
      if (fs.existsSync(filePath)) {
        files[`images/${nc.filePath}`] = new Uint8Array(fs.readFileSync(filePath));
      } else {
        missingImages.push(nc.filePath);
      }
    }

    // manifest last so missingImages is complete
    files["backup.json"] = new TextEncoder().encode(JSON.stringify(manifest, null, 2));

    const zip = zipSync(files, { level: 6 });
    const date = new Date().toISOString().slice(0, 10);
    res.setHeader("Content-Type", "application/zip");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="crm-backup-${date}.zip"`
    );
    res.send(Buffer.from(zip));
  } catch (err) {
    next(err);
  }
});

/** POST /api/backup/import (multipart field: "file") — restore a backup ZIP.
 *  Records are matched by id: ones already owned by this user are updated in
 *  place; ids owned by another user are copied under a fresh id (namecard →
 *  contact links are remapped); free ids are created as-is. Contacts are
 *  imported before namecards so the contactId foreign key stays valid. */
router.post("/import", zipUpload.single("file"), async (req, res, next) => {
  const userId = req.user!.id;
  try {
    if (!req.file) {
      throw new ApiError(400, "No backup file provided (field name must be 'file')", "NO_FILE");
    }

    let data: BackupData;
    let unzipped: Record<string, Uint8Array> = {};
    try {
      const buf = fs.readFileSync(req.file.path);
      unzipped = unzipSync(new Uint8Array(buf));
      const manifestBytes = unzipped["backup.json"];
      if (!manifestBytes) {
        throw new ApiError(400, "Backup archive is missing backup.json", "INVALID_BACKUP");
      }
      let json: unknown;
      try {
        json = JSON.parse(new TextDecoder().decode(manifestBytes));
      } catch {
        throw new ApiError(400, "backup.json is not valid JSON", "INVALID_BACKUP");
      }
      const parsed = backupSchema.safeParse(json);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw new ApiError(
          400,
          `Invalid backup file: ${issue.path.join(".") || "root"} — ${issue.message}`,
          "INVALID_BACKUP"
        );
      }
      if (parsed.data.app !== BACKUP_APP) {
        throw new ApiError(400, "This is not a ContactCRM backup file", "INVALID_BACKUP");
      }
      if (parsed.data.version !== BACKUP_VERSION) {
        throw new ApiError(
          400,
          `Unsupported backup version ${parsed.data.version} (expected ${BACKUP_VERSION})`,
          "INVALID_BACKUP"
        );
      }
      data = parsed.data;
    } finally {
      fs.unlink(req.file.path, () => undefined);
    }

    // 1) write raw images first (deterministic names taken from the manifest)
    const warnings: string[] = [];
    let imagesWritten = 0;
    for (const nc of data.namecards) {
      const base = safeImageName(nc.filePath);
      if (!base) {
        warnings.push(`Skipped unsafe image path: ${nc.filePath}`);
        continue;
      }
      const entry = unzipped[`images/${base}`];
      if (!entry) {
        warnings.push(`Image missing in backup: ${base}`);
        continue;
      }
      fs.writeFileSync(path.join(config.uploadDir, base), entry);
      imagesWritten++;
    }

    // 2) upsert records in a transaction (contacts before namecards: FK order).
    // Record ids are global primary keys:
    // - id free or owned by this user  -> keep the id (restore / update in place)
    // - id owned by another user       -> create a copy under a fresh id and
    //   remap namecard -> contact links through the id map
    const stats = await prisma.$transaction(async (tx) => {
      const contacts = { created: 0, updated: 0 };
      const idMap = new Map<string, string>(); // old contact id -> id in this account
      const ownedContactIds = new Set<string>();

      for (const c of data.contacts) {
        let id = c.id;
        const existing = await tx.contact.findUnique({
          where: { id },
          select: { userId: true },
        });
        let isNew = true;
        if (existing) {
          if (existing.userId === userId) {
            isNew = false; // mine: update in place, keep the id
          } else {
            id = crypto.randomUUID(); // someone else's: copy under a fresh id
            idMap.set(c.id, id);
          }
        }
        const payload = {
          name: c.name,
          title: c.title,
          company: c.company,
          email: c.email,
          phone: c.phone,
          mobile: c.mobile,
          address: c.address,
          website: c.website,
          notes: c.notes,
          tags: c.tags,
          custom: c.custom as Prisma.InputJsonValue,
          source: c.source,
        };
        if (isNew) {
          await tx.contact.create({
            data: {
              id,
              userId,
              ...payload,
              createdAt: c.createdAt ? new Date(c.createdAt) : undefined,
              updatedAt: c.updatedAt ? new Date(c.updatedAt) : undefined,
            },
          });
          contacts.created++;
        } else {
          await tx.contact.update({ where: { id }, data: payload });
          contacts.updated++;
        }
        ownedContactIds.add(id);
      }

      const namecards = { created: 0, updated: 0 };
      for (const nc of data.namecards) {
        const base = safeImageName(nc.filePath);
        if (!base) continue;
        let id = nc.id;
        const existing = await tx.namecard.findUnique({
          where: { id },
          select: { userId: true },
        });
        let isNew = true;
        if (existing) {
          if (existing.userId === userId) {
            isNew = false;
          } else {
            id = crypto.randomUUID();
          }
        }
        // keep the contact link only if that contact exists for this user
        const mappedContactId = nc.contactId
          ? idMap.get(nc.contactId) ?? nc.contactId
          : null;
        const contactId =
          mappedContactId && ownedContactIds.has(mappedContactId) ? mappedContactId : null;
        const payload = {
          filePath: base,
          mimeType: nc.mimeType,
          status: nc.status,
          ocrRaw:
            nc.ocrRaw === undefined || nc.ocrRaw === null
              ? Prisma.DbNull
              : (nc.ocrRaw as Prisma.InputJsonValue),
          ocrError: nc.ocrError ?? null,
          contactId,
        };
        if (isNew) {
          await tx.namecard.create({
            data: {
              id,
              userId,
              ...payload,
              createdAt: nc.createdAt ? new Date(nc.createdAt) : undefined,
              updatedAt: nc.updatedAt ? new Date(nc.updatedAt) : undefined,
            },
          });
          namecards.created++;
        } else {
          await tx.namecard.update({ where: { id }, data: payload });
          namecards.updated++;
        }
      }

      return { contacts, namecards };
    });

    for (const m of data.missingImages) {
      warnings.push(`Backup was missing image for: ${m}`);
    }

    res.json({ ok: true, ...stats, images: imagesWritten, warnings });
  } catch (err) {
    next(err);
  }
});

export default router;