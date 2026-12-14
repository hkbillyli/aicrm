import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery } from "@tanstack/react-query";
import { getUpdateStatus, startUpdate } from "../api/system";
import { useAuth } from "../context/AuthContext";
import { ApiError } from "../api/client";
import { useToast } from "../context/ToastContext";
import { Spinner } from "./icons";

/**
 * Admin-only self-update card on the Settings page: pulls the latest code
 * from Git and rebuilds/restarts the Docker stack. The site may briefly
 * disconnect while the API container is replaced; polling self-heals.
 */
export function SystemUpdate() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const toast = useToast();
  const [polling, setPolling] = useState(false);

  const statusQuery = useQuery({
    queryKey: ["system-update-status"],
    queryFn: getUpdateStatus,
    enabled: polling,
    retry: 1,
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return 3000; // still connecting / api restarting
      return data.running ? 3000 : false;
    },
  });

  const startMut = useMutation({
    mutationFn: startUpdate,
    onSuccess: () => setPolling(true),
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Update failed to start");
    },
  });

  if (user?.role !== "admin") return null;

  const data = statusQuery.data;
  const running = data?.running === true;
  const finished = data != null && data.state === "finished";
  const success = finished && data.exitCode === 0;

  return (
    <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold">{t("settings.systemUpdate")}</h2>
      <p className="mb-4 mt-1 text-sm text-slate-500">{t("settings.systemUpdateHint")}</p>

      <button
        type="button"
        onClick={() => startMut.mutate()}
        disabled={running || startMut.isPending}
        className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
      >
        {(running || startMut.isPending) && <Spinner className="h-4 w-4" />}
        {t("settings.updateNow")}
      </button>

      {data == null && !polling && (
        <p className="mt-3 text-xs text-slate-400">{t("settings.updateNone")}</p>
      )}
      {running && (
        <p className="mt-3 text-sm font-medium text-sky-700">
          {t("settings.updateRunning")}
        </p>
      )}
      {success && (
        <p className="mt-3 text-sm font-medium text-emerald-600">
          {t("settings.updateSuccess")}
        </p>
      )}
      {finished && !success && (
        <p className="mt-3 text-sm font-medium text-rose-600">{t("settings.updateFailed")}</p>
      )}

      {data?.log && (
        <pre className="mt-3 max-h-64 overflow-auto rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
          {data.log}
        </pre>
      )}
    </section>
  );
}