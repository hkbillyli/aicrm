import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { listNamecards, namecardImageUrl, namecardStatusCount, retryNamecard } from "../api/namecards";
import { ApiError } from "../api/client";
import { useToast } from "../context/ToastContext";
import { InboxIcon, Spinner } from "../components/icons";
import type { Namecard, NamecardStatus } from "../types";

type QueueFilter = NamecardStatus | "inprogress" | "all";
const FILTERS: QueueFilter[] = ["pending", "inprogress", "error", "approved", "all"];

function StatusBadge({ status }: { status: NamecardStatus }) {
  const { t } = useTranslation();
  const styles: Record<NamecardStatus, string> = {
    queued: "bg-indigo-100 text-indigo-700",
    pending: "bg-amber-100 text-amber-700",
    error: "bg-rose-100 text-rose-700",
    approved: "bg-emerald-100 text-emerald-700",
    discarded: "bg-slate-100 text-slate-500",
    processing: "bg-sky-100 text-sky-700",
  };
  const labels: Record<NamecardStatus, string> = {
    queued: t("review.queued"),
    pending: t("review.pending"),
    error: t("review.error"),
    approved: t("review.approved"),
    discarded: t("review.discarded"),
    processing: t("review.processing"),
  };
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${styles[status]}`}>
      {labels[status]}
    </span>
  );
}

function QueueCard({ nc }: { nc: Namecard }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const isZh = i18n.resolvedLanguage?.startsWith("zh");

  const retryMut = useMutation({
    mutationFn: () => retryNamecard(nc.id),
    onSuccess: () => {
      toast.success(t("review.requeued"));
      queryClient.invalidateQueries({ queryKey: ["namecards"] });
      queryClient.invalidateQueries({ queryKey: ["namecard-count"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : t("review.ocrFailed"));
      queryClient.invalidateQueries({ queryKey: ["namecards"] });
    },
  });

  const name = nc.ocrRaw?.values?.name || "";
  const company = nc.ocrRaw?.values?.company || "";
  const busy = nc.status === "processing" || nc.status === "queued";
  const clickable = !busy;

  return (
    <li
      role="button"
      tabIndex={0}
      aria-label={`${name || "Namecard"}${company ? ", " + company : ""}`}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && clickable) {
          e.preventDefault();
          navigate(`/review/${nc.id}`);
        }
      }}
      className={`group overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
        clickable ? "cursor-pointer hover:border-indigo-300" : ""
      }`}
      onClick={() => {
        if (clickable) navigate(`/review/${nc.id}`);
      }}
    >
      <div className="flex gap-3 p-3">
        <div className="relative h-20 w-28 shrink-0 overflow-hidden rounded-lg bg-slate-100">
          {busy ? (
            <div className="flex h-full items-center justify-center">
              <Spinner className="h-5 w-5 text-sky-500" />
            </div>
          ) : (
            <img
              src={namecardImageUrl(nc.id)}
              alt=""
              className="h-full w-full object-cover"
              loading="lazy"
            />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">
                {name || (busy ? t("review.processing") : "—")}
              </p>
              {company && (
                <p className="truncate text-xs text-slate-500">{company}</p>
              )}
            </div>
            <StatusBadge status={nc.status} />
          </div>
          {nc.status === "error" && nc.ocrError && (
            <p className="mt-1 line-clamp-2 text-xs text-rose-600">{nc.ocrError}</p>
          )}
          {nc.ocrStartedAt && (
            <p className="mt-1 text-[11px] text-sky-700/80">
              {t("review.startedAt")} {new Date(nc.ocrStartedAt).toLocaleTimeString(isZh ? "zh-CN" : "en")}
              {nc.ocrEndedAt && (
                <> · {t("review.endedAt")} {new Date(nc.ocrEndedAt).toLocaleTimeString(isZh ? "zh-CN" : "en")}</>
              )}
              {nc.ocrTps != null && <> · {nc.ocrTps.toFixed(1)} {t("review.tpsUnit")}</>}
              {nc.ocrTokens != null && <> · {nc.ocrTokens} {t("review.tokenUnit")}</>}
            </p>
          )}
          <div className="mt-1.5 flex items-center gap-3">
            <span className="text-[11px] text-slate-400">
              {new Date(nc.createdAt).toLocaleString(isZh ? "zh-CN" : "en")}
            </span>
            {nc.status === "error" && (
              <button
                type="button"
                disabled={retryMut.isPending}
                onClick={(e) => {
                  e.stopPropagation();
                  retryMut.mutate();
                }}
                className="text-[11px] font-semibold text-indigo-600 hover:underline disabled:opacity-50"
              >
                {retryMut.isPending ? t("review.retrying") : t("review.retry")}
              </button>
            )}
            {nc.status === "approved" && nc.contactId && (
              <Link
                to={`/contacts/${nc.contactId}`}
                onClick={(e) => e.stopPropagation()}
                className="text-[11px] font-semibold text-indigo-600 hover:underline"
              >
                {t("contacts.viewContact")}
              </Link>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

export default function ReviewQueue() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const [filter, setFilter] = useState<QueueFilter>(
    searchParams.get("status") === "inprogress" ? "inprogress" : "pending"
  );

  const { data, isLoading } = useQuery({
    queryKey: ["namecards", filter],
    queryFn: () => listNamecards(filter),
    refetchInterval: (query) =>
      query.state.data?.items.some((i) => i.status === "queued" || i.status === "processing")
        ? 3000
        : 15_000,
  });

  // Live count of jobs the background worker is chewing through, so
  // freshly uploaded photos are never invisible on this page.
  const { data: queueCounts } = useQuery({
    queryKey: ["namecard-queue-counts"],
    queryFn: async () => {
      const [q, p] = await Promise.all([
        namecardStatusCount("queued"),
        namecardStatusCount("processing"),
      ]);
      return { queued: q.count, processing: p.count };
    },
    refetchInterval: (query) => {
      const d = query.state.data;
      return d && d.queued + d.processing > 0 ? 2500 : 10_000;
    },
  });
  const inFlight = (queueCounts?.queued ?? 0) + (queueCounts?.processing ?? 0);

  const items = data?.items ?? [];

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">{t("review.title")}</h1>
      <p className="mb-5 text-sm text-slate-500">{t("review.subtitle")}</p>

      {/* Background OCR status banner */}
      {inFlight > 0 && filter !== "inprogress" && (
        <div className="mb-4 flex items-center gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3">
          <Spinner className="h-5 w-5 shrink-0 text-sky-600" />
          <p className="flex-1 text-sm text-sky-800">
            {t("review.inprogressBanner", { n: inFlight })}
          </p>
          <button
            type="button"
            onClick={() => setFilter("inprogress")}
            className="shrink-0 text-sm font-semibold text-sky-700 hover:underline"
          >
            {t("review.viewInProgress")}
          </button>
        </div>
      )}

      {/* Filter tabs */}
      <div className="mb-4 flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
              filter === f
                ? "bg-indigo-600 text-white"
                : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
            }`}
          >
            {t(`review.${f}`)}
          </button>
        ))}
      </div>

      {isLoading && !data && (
        <div className="flex justify-center py-16 text-slate-400">
          <Spinner className="h-7 w-7" />
        </div>
      )}

      {!isLoading && items.length === 0 && inFlight === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white py-16 text-center">
          <InboxIcon className="h-10 w-10 text-slate-300" />
          <div>
            <p className="font-medium text-slate-600">{t("review.empty")}</p>
            <p className="mt-1 text-sm text-slate-400">{t("review.emptyHint")}</p>
          </div>
          <Link
            to="/import"
            className="mt-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            {t("nav.import")}
          </Link>
        </div>
      )}

      {items.length > 0 && (
        <ul className="space-y-3">
          {items.map((nc) => (
            <QueueCard key={nc.id} nc={nc} />
          ))}
        </ul>
      )}
    </div>
  );
}