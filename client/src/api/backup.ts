import { api, ApiError } from "./client";

export interface ImportSummary {
  ok: boolean;
  contacts: { created: number; updated: number };
  namecards: { created: number; updated: number };
  images: number;
  warnings: string[];
}

/** Download the full backup ZIP (contacts + namecards + raw images). */
export async function downloadBackup() {
  const res = await fetch("/api/backup/export", { credentials: "include" });
  if (!res.ok) {
    let message = "Export failed";
    try {
      const data = await res.json();
      message = data?.error?.message || message;
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, message);
  }
  const blob = await res.blob();
  const match = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "");
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = match?.[1] ?? "crm-backup.zip";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Upload and restore a backup ZIP. */
export async function importBackup(file: File) {
  const fd = new FormData();
  fd.append("file", file);
  return api.post<ImportSummary>("/backup/import", fd);
}