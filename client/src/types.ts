export interface User {
  id: string;
  email: string;
  name: string;
  role: string;
}

export interface FieldSchema {
  key: string;
  label: string;
  labelZh: string;
  builtin: boolean;
  enabled: boolean;
  hint?: string;
}

export interface Contact {
  id: string;
  name: string;
  title: string;
  company: string;
  email: string;
  phone: string;
  mobile: string;
  address: string;
  website: string;
  notes: string;
  tags: string[];
  custom: Record<string, string>;
  source: string;
  createdAt: string;
  updatedAt: string;
  namecards?: { id: string; status: string; createdAt: string }[];
}

export interface ContactListResponse {
  items: Contact[];
  total: number;
  page: number;
  pageSize: number;
}

export type NamecardStatus =
  | "queued"
  | "processing"
  | "pending"
  | "approved"
  | "discarded"
  | "error";

export interface OcrRaw {
  values: Record<string, string>;
  raw: string;
  /** Set when one photo contained several business cards. */
  cardCount?: number;
  cardIndex?: number;
}

export interface Namecard {
  id: string;
  status: NamecardStatus;
  ocrRaw: OcrRaw | null;
  ocrError: string | null;
  ocrStartedAt?: string | null;
  ocrEndedAt?: string | null;
  ocrTokens?: number | null;
  ocrTps?: number | null;
  createdAt: string;
  contactId: string | null;
}

export interface AppSettings {
  llmBaseUrl: string;
  llmModel: string;
  hasApiKey: boolean;
  apiKeyMasked: string;
  fields: FieldSchema[];
}