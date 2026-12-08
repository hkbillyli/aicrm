import { api } from "./client";
import type { Contact, ContactListResponse } from "../types";

export interface ContactQuery {
  q?: string;
  tag?: string;
  page?: number;
  pageSize?: number;
  sort?: string;
  order?: "asc" | "desc";
}

export interface TagCount {
  tag: string;
  count: number;
}

export async function listContacts(query: ContactQuery = {}) {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.tag) params.set("tag", query.tag);
  if (query.page) params.set("page", String(query.page));
  if (query.pageSize) params.set("pageSize", String(query.pageSize));
  if (query.sort) params.set("sort", query.sort);
  if (query.order) params.set("order", query.order);
  const qs = params.toString();
  return api.get<ContactListResponse>(`/contacts${qs ? `?${qs}` : ""}`);
}

export async function listTags() {
  return api.get<{ tags: TagCount[] }>("/contacts/tags");
}

export async function getContact(id: string) {
  return api.get<{ contact: Contact }>(`/contacts/${id}`);
}

export async function createContact(payload: Record<string, unknown>) {
  return api.post<{ contact: Contact }>("/contacts", payload);
}

export async function updateContact(id: string, payload: Record<string, unknown>) {
  return api.put<{ contact: Contact }>(`/contacts/${id}`, payload);
}

export async function deleteContact(id: string) {
  return api.delete<{ ok: boolean }>(`/contacts/${id}`);
}