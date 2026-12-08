/**
 * OCR field schema.
 *
 * Each field describes one piece of information to extract from a namecard.
 * Built-in fields map 1:1 to columns on the Contact model (fast search/sort);
 * custom fields are stored in Contact.custom (JSONB).
 */

export interface FieldSchema {
  key: string;
  label: string;
  labelZh: string;
  builtin: boolean;
  enabled: boolean;
  hint?: string;
}

export const BUILTIN_FIELD_KEYS = [
  "name",
  "title",
  "company",
  "email",
  "phone",
  "mobile",
  "address",
  "website",
  "notes",
] as const;

/** field key -> Contact column (built-ins only) */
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

const BUILTIN_DEFAULTS: FieldSchema[] = [
  { key: "name", label: "Name", labelZh: "姓名", builtin: true, enabled: true },
  { key: "title", label: "Job Title", labelZh: "职位", builtin: true, enabled: true },
  { key: "company", label: "Company", labelZh: "公司", builtin: true, enabled: true },
  { key: "email", label: "Email", labelZh: "电子邮箱", builtin: true, enabled: true },
  { key: "phone", label: "Phone", labelZh: "电话", builtin: true, enabled: true },
  { key: "mobile", label: "Mobile", labelZh: "手机", builtin: true, enabled: true },
  { key: "address", label: "Address", labelZh: "地址", builtin: true, enabled: true },
  { key: "website", label: "Website", labelZh: "网站", builtin: true, enabled: true },
  { key: "notes", label: "Notes", labelZh: "备注", builtin: true, enabled: true },
];

export function defaultFields(): FieldSchema[] {
  return BUILTIN_DEFAULTS.map((f) => ({ ...f }));
}

const KEY_RE = /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/;

/**
 * Normalize an incoming fields array:
 * - always keeps all built-in fields (canonical keys, user-editable labels/hints/enabled)
 * - appends valid, unique custom fields
 * - drops invalid entries
 */
export function normalizeFields(input: unknown): FieldSchema[] {
  const items: any[] = Array.isArray(input) ? input : [];
  const result: FieldSchema[] = [];
  const seen = new Set<string>();

  for (const def of BUILTIN_DEFAULTS) {
    const match = items.find((i) => i && typeof i === "object" && i.key === def.key);
    result.push({
      key: def.key,
      label:
        match && typeof match.label === "string" && match.label.trim()
          ? match.label.trim().slice(0, 60)
          : def.label,
      labelZh:
        match && typeof match.labelZh === "string"
          ? match.labelZh.trim().slice(0, 60)
          : def.labelZh,
      builtin: true,
      enabled: match ? match.enabled !== false : def.enabled,
      hint:
        match && typeof match.hint === "string" && match.hint.trim()
          ? match.hint.trim().slice(0, 200)
          : undefined,
    });
    seen.add(def.key);
  }

  for (const item of items) {
    if (!item || typeof item !== "object" || typeof item.key !== "string") continue;
    const key = item.key.trim();
    if (!KEY_RE.test(key)) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      key,
      label:
        typeof item.label === "string" && item.label.trim()
          ? item.label.trim().slice(0, 60)
          : key,
      labelZh: typeof item.labelZh === "string" ? item.labelZh.trim().slice(0, 60) : "",
      builtin: false,
      enabled: item.enabled !== false,
      hint:
        typeof item.hint === "string" && item.hint.trim()
          ? item.hint.trim().slice(0, 200)
          : undefined,
    });
  }

  return result;
}

/** Split extracted values into Contact columns + custom JSONB payload. */
export function splitValues(
  fields: FieldSchema[],
  values: Record<string, string>
): { columns: Record<string, string>; custom: Record<string, string> } {
  const columns: Record<string, string> = {};
  const custom: Record<string, string> = {};
  for (const f of fields) {
    const v = values[f.key] ?? "";
    if (f.builtin && BUILTIN_TO_COLUMN[f.key]) {
      columns[BUILTIN_TO_COLUMN[f.key]] = v;
    } else {
      custom[f.key] = v;
    }
  }
  return { columns, custom };
}