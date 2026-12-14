import { api } from "./client";

export interface UpdateStatus {
  state: "none" | "running" | "finished";
  running: boolean;
  exitCode: number | null;
  log: string;
}

export async function startUpdate() {
  return api.post<{ ok: boolean; started: boolean }>("/system/update");
}

export async function getUpdateStatus(): Promise<UpdateStatus> {
  return api.get<UpdateStatus>("/system/update/status");
}