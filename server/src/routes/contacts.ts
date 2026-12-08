import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db";
import { requireAuth } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { ApiError } from "../lib/errors";

const router = Router();
router.use(requireAuth);

const contactBodySchema = z.object({
  name: z.string().min(1, "Name is required").max(200),
  title: z.string().max(200).optional().default(""),
  company: z.string().max(200).optional().default(""),
  email: z.string().max(200).optional().default(""),
  phone: z.string().max(60).optional().default(""),
  mobile: z.string().max(60).optional().default(""),
  address: z.string().max(500).optional().default(""),
  website: z.string().max(300).optional().default(""),
  notes: z.string().max(5000).optional().default(""),
  tags: z.array(z.string().max(50)).max(30).optional().default([]),
  custom: z.record(z.string().max(500)).optional().default({}),
  namecardId: z.string().uuid().optional(),
  source: z.string().max(50).optional().default("manual"),
});

const SORTABLE = ["name", "company", "createdAt", "updatedAt"] as const;

/** GET /api/contacts?q=&tag=&page=&pageSize=&sort=&order= */
router.get("/", async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const tag = typeof req.query.tag === "string" ? req.query.tag.trim() : "";
    const page = Math.max(1, parseInt(String(req.query.page), 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(String(req.query.pageSize), 10) || 20));
    const sortRaw = String(req.query.sort || "updatedAt");
    const sort = (SORTABLE as readonly string[]).includes(sortRaw) ? sortRaw : "updatedAt";
    const order = req.query.order === "asc" ? "asc" : "desc";

    const where: any = { userId };
    if (q) {
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { company: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { phone: { contains: q, mode: "insensitive" } },
        { mobile: { contains: q, mode: "insensitive" } },
        { title: { contains: q, mode: "insensitive" } },
      ];
    }
    if (tag) {
      where.tags = { has: tag };
    }

    const [items, total] = await prisma.$transaction([
      prisma.contact.findMany({
        where,
        orderBy: { [sort]: order } as any,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.contact.count({ where }),
    ]);

    res.json({ items, total, page, pageSize });
  } catch (err) {
    next(err);
  }
});

/** GET /api/contacts/tags — distinct tags with contact counts (for the filter UI).
 *  Registered before /:id so it is not shadowed. */
router.get("/tags", async (req, res, next) => {
  try {
    const rows = await prisma.contact.findMany({
      where: { userId: req.user!.id },
      select: { tags: true },
    });
    const counts = new Map<string, number>();
    for (const row of rows) {
      for (const tag of row.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    const tags = Array.from(counts, ([tag, count]) => ({ tag, count })).sort(
      (a, b) => b.count - a.count || a.tag.localeCompare(b.tag)
    );
    res.json({ tags });
  } catch (err) {
    next(err);
  }
});

/** GET /api/contacts/:id */
router.get("/:id", async (req, res, next) => {
  try {
    const contact = await prisma.contact.findFirst({
      where: { id: req.params.id, userId: req.user!.id },
      include: {
        namecards: {
          select: { id: true, status: true, createdAt: true },
          orderBy: { createdAt: "desc" },
        },
      },
    });
    if (!contact) {
      throw new ApiError(404, "Contact not found", "NOT_FOUND");
    }
    res.json({ contact });
  } catch (err) {
    next(err);
  }
});

/** POST /api/contacts — optionally approves a pending namecard in the same transaction */
router.post("/", validateBody(contactBodySchema), async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const body = req.body;

    if (body.namecardId) {
      const nc = await prisma.namecard.findFirst({
        where: { id: body.namecardId, userId },
      });
      if (!nc) {
        throw new ApiError(404, "Namecard not found", "NOT_FOUND");
      }
      if (nc.status === "approved") {
        throw new ApiError(
          409,
          "This namecard has already been submitted as a contact",
          "ALREADY_APPROVED"
        );
      }
    }

    const contact = await prisma.$transaction(async (tx) => {
      const created = await tx.contact.create({
        data: {
          userId,
          name: body.name,
          title: body.title,
          company: body.company,
          email: body.email,
          phone: body.phone,
          mobile: body.mobile,
          address: body.address,
          website: body.website,
          notes: body.notes,
          tags: body.tags,
          custom: body.custom as any,
          source: body.source,
        },
      });
      if (body.namecardId) {
        await tx.namecard.update({
          where: { id: body.namecardId },
          data: { status: "approved", contactId: created.id },
        });
      }
      return created;
    });

    res.status(201).json({ contact });
  } catch (err) {
    next(err);
  }
});

/** PUT /api/contacts/:id */
router.put("/:id", validateBody(contactBodySchema), async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const body = req.body;

    const existing = await prisma.contact.findFirst({
      where: { id: req.params.id, userId },
      select: { id: true },
    });
    if (!existing) {
      throw new ApiError(404, "Contact not found", "NOT_FOUND");
    }

    const contact = await prisma.contact.update({
      where: { id: existing.id },
      data: {
        name: body.name,
        title: body.title,
        company: body.company,
        email: body.email,
        phone: body.phone,
        mobile: body.mobile,
        address: body.address,
        website: body.website,
        notes: body.notes,
        tags: body.tags,
        custom: body.custom as any,
      },
    });

    res.json({ contact });
  } catch (err) {
    next(err);
  }
});

/** DELETE /api/contacts/:id */
router.delete("/:id", async (req, res, next) => {
  try {
    const result = await prisma.contact.deleteMany({
      where: { id: req.params.id, userId: req.user!.id },
    });
    if (result.count === 0) {
      throw new ApiError(404, "Contact not found", "NOT_FOUND");
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;