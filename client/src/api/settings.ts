import { api } from "./client";
import type { AppSettings, FieldSchema } from "../types";

export async function getSettings() {
  return api.get<{ settings: AppSettings }>("/settings");
}

export async function saveSettings(payload: {
  llmBaseUrl?: string;
  llmApiKey?: string;
  clearApiKey?: boolean;
  llmModel?: string;
  fields?: FieldSchema[];
}) {
  return api.put<{ settings: AppSettings }>("/settings", payload);
}

export async function testSettings() {
  return api.post<{ ok: boolean; message: string; latencyMs: number }>(
    "/settings/test"
  );
}