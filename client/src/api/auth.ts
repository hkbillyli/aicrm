import { api } from "./client";
import type { User } from "../types";

export async function login(email: string, password: string) {
  return api.post<{ user: User }>("/auth/login", { email, password });
}

export async function register(name: string, email: string, password: string) {
  return api.post<{ user: User }>("/auth/register", { name, email, password });
}

export async function logout() {
  return api.post<{ ok: boolean }>("/auth/logout");
}

export async function me() {
  return api.get<{ user: User }>("/auth/me");
}

export async function changePassword(currentPassword: string, newPassword: string) {
  return api.post<{ ok: boolean }>("/auth/change-password", { currentPassword, newPassword });
}