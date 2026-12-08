import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db";
import { requireAuth } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { encrypt, decrypt, maskKey } from "../lib/crypto";
import { getLlmConfig, testLlmConnection } from "../services/llm";
import { defaultFields, normalizeFields } from "../services/fields";
import { ApiError } from "../lib/errors";

const router = Router();
router.use(requireAuth);

const settingsSchema = z.object({
  llmBaseUrl: z.string().max(300).optional(),
  llmApiKey: z.string().max(300).optional(),
  clearApiKey: z.boolean().optional(),
  llmModel: z.string().max(120).optional(),
  fields: z.array(z.any()).max(60).optional(),
});

function shapeSettings(settings: {
  llmBaseUrl: string | null;
  llmApiKeyEnc: string | null;
  llmModel: string | null;
  fields: unknown;
}) {
  let apiKeyMasked = "";
  if (settings.llmApiKeyEnc) {
    try {
      apiKeyMasked = maskKey(decrypt(settings.llmApiKeyEnc));
    } catch {
      apiKeyMasked = "****";
    }
  }
  return {
    llmBaseUrl: settings.llmBaseUrl ?? "",
    llmModel: settings.llmModel ?? "",
    hasApiKey: !!settings.llmApiKeyEnc,
    apiKeyMasked,
    fields: normalizeFields(settings.fields),
  };
}

/** GET /api/settings — creates default settings on first access */
router.get("/", async (req, res, next) => {
  try {
    const userId = req.user!.id;
    let settings = await prisma.settings.findUnique({ where: { userId } });
    if (!settings) {
      settings = await prisma.settings.create({
        data: { userId, fields: defaultFields() as any },
      });
    }
    res.json({ settings: shapeSettings(settings) });
  } catch (err) {
    next(err);
  }
});

/** PUT /api/settings — update LLM config and/or OCR field schema */
router.put("/", validateBody(settingsSchema), async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const body = req.body;
    const data: any = {};

    if (body.llmBaseUrl !== undefined) {
      const v = String(body.llmBaseUrl || "").trim();
      if (v) {
        try {
          // eslint-disable-next-line no-new
          new URL(v);
        } catch {
          throw new ApiError(400, "LLM base URL is not a valid URL", "INVALID_URL");
        }
      }
      data.llmBaseUrl = v || null;
    }

    if (body.llmModel !== undefined) {
      data.llmModel = String(body.llmModel || "").trim() || null;
    }

    if (body.clearApiKey === true) {
      data.llmApiKeyEnc = null;
    } else if (body.llmApiKey !== undefined && String(body.llmApiKey) !== "") {
      data.llmApiKeyEnc = encrypt(String(body.llmApiKey));
    }

    if (body.fields !== undefined) {
      data.fields = normalizeFields(body.fields) as any;
    }

    const settings = await prisma.settings.upsert({
      where: { userId },
      update: data,
      create: {
        userId,
        ...data,
        fields: (data.fields ?? defaultFields()) as any,
      },
    });

    res.json({ settings: shapeSettings(settings) });
  } catch (err) {
    next(err);
  }
});

/** POST /api/settings/test — smoke-test the stored LLM configuration */
router.post("/test", async (req, res, next) => {
  try {
    const llmConfig = await getLlmConfig(req.user!.id);
    if (!llmConfig) {
      throw new ApiError(
        400,
        "Configure the LLM endpoint, API key and model first, then save before testing.",
        "LLM_NOT_CONFIGURED"
      );
    }
    const started = Date.now();
    const result = await testLlmConnection(llmConfig);
    res.json({ ...result, latencyMs: Date.now() - started });
  } catch (err) {
    next(err);
  }
});

export default router;