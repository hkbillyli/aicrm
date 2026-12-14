import { api } from "./client";
import type { Namecard, NamecardStatus } from "../types";

export async function importNamecard(blob: Blob, filename: string) {
  const fd = new FormData();
  fd.append("image", blob, filename);
  return api.post<{ namecard: Namecard }>("/namecards/import", fd);
}

export async function listNamecards(status: NamecardStatus | "inprogress" | "all" = "pending") {
  return api.get<{ items: Namecard[] }>(`/namecards?status=${status}`);
}

export async function getNamecard(id: string) {
  return api.get<{ namecard: Namecard }>(`/namecards/${id}`);
}

export async function pendingCount() {
  return api.get<{ count: number }>("/namecards/count?status=pending");
}

export async function namecardStatusCount(status: NamecardStatus) {
  return api.get<{ count: number }>(`/namecards/count?status=${status}`);
}

export async function retryNamecard(id: string) {
  return api.post<{ namecard: Namecard }>(`/namecards/${id}/retry`);
}

export async function discardNamecard(id: string) {
  return api.delete<{ ok: boolean }>(`/namecards/${id}`);
}

export function namecardImageUrl(id: string) {
  return `/api/namecards/${id}/image`;
}