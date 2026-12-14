import { prisma } from "../db";
import { decrypt } from "../lib/crypto";
import { ApiError } from "../lib/errors";
import { FieldSchema } from "./fields";

export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

/** Load the user's LLM config (decrypting the API key). Null if not configured. */
export async function getLlmConfig(userId: string): Promise<LlmConfig | null> {
  const settings = await prisma.settings.findUnique({ where: { userId } });
  if (!settings?.llmBaseUrl || !settings.llmApiKeyEnc || !settings.llmModel) {
    return null;
  }
  return {
    baseUrl: settings.llmBaseUrl,
    apiKey: decrypt(settings.llmApiKeyEnc),
    model: settings.llmModel,
  };
}

/** Accepts ".../v1", ".../v1/" or a full ".../v1/chat/completions" URL. */
function normalizeBaseUrl(base: string): string {
  let url = base.trim().replace(/\/+$/, "");
  if (url.endsWith("/chat/completions")) return url;
  return `${url}/chat/completions`;
}

export function buildPrompt(fields: FieldSchema[]): string {
  const lines = fields
    .filter((f) => f.enabled)
    .map((f) => {
      let line = `- "${f.key}": ${f.label}`;
      if (f.hint) line += ` — ${f.hint}`;
      return line;
    })
    .join("\n");

  return [
    "You are an expert at reading business cards (namecards).",
    "The image may contain ONE or SEVERAL business cards. Read every card you can see.",
    "",
    "Return ONLY a raw JSON array (no markdown, no code fences, no commentary).",
    "Each element of the array is one business card: a JSON object with exactly these keys:",
    lines,
    "",
    "Rules:",
    "- Return exactly one array element per business card visible in the image.",
    "- If there is only one card, still return an array with a single element.",
    '- Use the empty string "" for any field that is not present on the card.',
    "- Preserve the original language and characters used on the card.",
    '- "name" should contain the person\'s full name as printed on the card.',
    "- Do not invent information that is not visible on the card.",
  ].join("\n");
}

export interface OcrUsage {
  promptTokens: number | null;
  completionTokens: number | null;
}

export interface OcrResult {
  /** One value object per business card detected in the image (>= 1). */
  cards: Record<string, string>[];
  raw: string;
  usage: OcrUsage | null;
}

/** Call an OpenAI-compatible chat/completions endpoint with a namecard image. */
export async function extractNamecard(
  config: LlmConfig,
  imageBase64: string,
  mimeType: string,
  fields: FieldSchema[]
): Promise<OcrResult> {
  const enabled = fields.filter((f) => f.enabled);
  if (enabled.length === 0) {
    throw new ApiError(
      400,
      "No OCR fields are enabled. Enable at least one field in Settings.",
      "NO_FIELDS_ENABLED"
    );
  }

  const body = {
    model: config.model,
    temperature: 0,
    messages: [
      { role: "system", content: buildPrompt(fields) },
      {
        role: "user",
        content: [
          { type: "text", text: "Extract the fields from this business card image." },
          {
            type: "image_url",
            image_url: { url: `data:${mimeType};base64,${imageBase64}` },
          },
        ],
      },
    ],
  };

  let res: Awaited<ReturnType<typeof fetch>>;
  try {
    res = await fetch(normalizeBaseUrl(config.baseUrl), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90_000),
    });
  } catch (err: any) {
    const reason = err?.name === "TimeoutError" ? "request timed out" : err?.message || "network error";
    throw new ApiError(502, `Cannot reach the LLM endpoint (${reason})`, "LLM_UNREACHABLE");
  }

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new ApiError(
      502,
      `LLM API error ${res.status}: ${truncate(text, 300)}`,
      "LLM_API_ERROR"
    );
  }

  const data: any = await res.json().catch(() => null);
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || content.trim() === "") {
    throw new ApiError(502, "LLM returned an unexpected response format", "LLM_BAD_RESPONSE");
  }

  const cards = parseJsonContent(content, enabled);
  const u = data?.usage;
  const usage: OcrUsage | null =
    u && (typeof u.completion_tokens === "number" || typeof u.prompt_tokens === "number")
      ? {
          promptTokens: typeof u.prompt_tokens === "number" ? u.prompt_tokens : null,
          completionTokens: typeof u.completion_tokens === "number" ? u.completion_tokens : null,
        }
      : null;
  return { cards, raw: content, usage };
}

/**
 * Normalize the LLM response into one value object per detected card.
 * Accepts a JSON array (expected) or a single object (older models /
 * single-card images). Never returns an empty list: if nothing readable
 * came back, one all-empty card is returned so the reviewer can still
 * fill the fields manually.
 */
function parseJsonContent(
  content: string,
  fields: FieldSchema[]
): Record<string, string>[] {
  let text = content.trim();
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenceMatch) text = fenceMatch[1].trim();

  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch {
    const open = text.startsWith("[") ? "[" : "{";
    const close = open === "[" ? "]" : "}";
    const start = text.indexOf(open);
    const end = text.lastIndexOf(close);
    if (start >= 0 && end > start) {
      try {
        parsed = JSON.parse(text.slice(start, end + 1));
      } catch {
        throw new ApiError(502, "LLM response was not valid JSON", "LLM_BAD_JSON");
      }
    } else {
      throw new ApiError(502, "LLM response was not valid JSON", "LLM_BAD_JSON");
    }
  }

  const toCard = (item: any): Record<string, string> | null => {
    if (typeof item !== "object" || item === null || Array.isArray(item)) return null;
    const values: Record<string, string> = {};
    for (const f of fields) {
      const v = item[f.key];
      values[f.key] =
        typeof v === "string" ? v.trim() : v == null ? "" : String(v);
    }
    return values;
  };

  const items = Array.isArray(parsed) ? parsed : [parsed];
  const cards = items.map(toCard).filter((c): c is Record<string, string> => c !== null);
  if (cards.length === 0) {
    const empty: Record<string, string> = {};
    for (const f of fields) empty[f.key] = "";
    return [empty];
  }
  return cards;
}

/** Smoke-test an LLM configuration with a tiny image + trivial prompt. */
export async function testLlmConnection(
  config: LlmConfig
): Promise<{ ok: boolean; message: string }> {
  // 1x1 transparent PNG
  const TINY_PNG =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
  try {
    const res = await fetch(normalizeBaseUrl(config.baseUrl), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        max_tokens: 16,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: "Reply with the single word: OK" },
              {
                type: "image_url",
                image_url: { url: `data:image/png;base64,${TINY_PNG}` },
              },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(30_000),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return { ok: false, message: `HTTP ${res.status}: ${truncate(text, 200)}` };
    }
    const data: any = await res.json().catch(() => null);
    const reply = data?.choices?.[0]?.message?.content;
    return {
      ok: true,
      message:
        typeof reply === "string" && reply.trim()
          ? `Connected. Model replied: "${truncate(reply.trim(), 80)}"`
          : "Connected.",
    };
  } catch (err: any) {
    const reason = err?.name === "TimeoutError" ? "request timed out" : err?.message || "connection failed";
    return { ok: false, message: reason };
  }
}

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) + "…" : s;
}