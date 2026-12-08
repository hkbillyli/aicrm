import type { Contact, FieldSchema } from "../types";

export interface ContactTextLabels {
  title: string;
  company: string;
  email: string;
  phone: string;
  mobile: string;
  address: string;
  website: string;
  notes: string;
  tags: string;
}

/** Resolve the display label of a custom field for the current language. */
export function customFieldLabels(
  fields: FieldSchema[] | undefined,
  isZh: boolean
): { key: string; label: string }[] {
  return (fields ?? [])
    .filter((f) => !f.builtin && f.enabled)
    .map((f) => ({ key: f.key, label: isZh && f.labelZh ? f.labelZh : f.label }));
}

/**
 * Render a contact as readable multi-line text ("label: value" per line),
 * used by the copy buttons on the contacts list and detail pages.
 */
export function contactToText(
  c: Contact,
  L: ContactTextLabels,
  custom: { key: string; label: string }[]
): string {
  const lines: string[] = [c.name];
  const add = (label: string, value?: string) => {
    if (value) lines.push(`${label}: ${value}`);
  };
  add(L.title, c.title);
  add(L.company, c.company);
  add(L.email, c.email);
  add(L.phone, c.phone);
  add(L.mobile, c.mobile);
  add(L.address, c.address);
  add(L.website, c.website);
  add(L.notes, c.notes);
  if (c.tags.length > 0) add(L.tags, c.tags.join(", "));
  for (const f of custom) add(f.label, c.custom?.[f.key]);
  return lines.join("\n");
}