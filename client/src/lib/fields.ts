/** Client-side mirror of the server's built-in field -> column mapping. */
export const BUILTIN_TO_COLUMN: Record<string, string> = {
  name: "name",
  title: "title",
  company: "company",
  email: "email",
  phone: "phone",
  mobile: "mobile",
  address: "address",
  website: "website",
  notes: "notes",
};

export const FIELD_KEY_RE = /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/;

/** Split extracted values into Contact columns + custom JSONB payload. */
export function splitValues(
  fields: { key: string; builtin: boolean; enabled: boolean }[],
  values: Record<string, string>
): { columns: Record<string, string>; custom: Record<string, string> } {
  const columns: Record<string, string> = {};
  const custom: Record<string, string> = {};
  for (const f of fields) {
    if (!f.enabled) continue;
    const v = values[f.key] ?? "";
    if (f.builtin && BUILTIN_TO_COLUMN[f.key]) {
      columns[BUILTIN_TO_COLUMN[f.key]] = v;
    } else {
      custom[f.key] = v;
    }
  }
  return { columns, custom };
}

/**
 * Downscale + re-encode an image before upload (keeps LLM payloads small).
 * Falls back to the original blob if anything fails.
 */
export async function compressImage(
  input: Blob,
  maxDim = 1600,
  quality = 0.85
): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(input);
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return input;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    return await new Promise<Blob>((resolve) => {
      canvas.toBlob((b) => resolve(b ?? input), "image/jpeg", quality);
    });
  } catch {
    return input;
  }
}