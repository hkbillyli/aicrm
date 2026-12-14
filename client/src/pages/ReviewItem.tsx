import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getNamecard, namecardImageUrl, retryNamecard, discardNamecard } from "../api/namecards";
import { getSettings } from "../api/settings";
import { createContact } from "../api/contacts";
import { ApiError } from "../api/client";
import { useToast } from "../context/ToastContext";
import { splitValues } from "../lib/fields";
import { Spinner, TrashIcon } from "../components/icons";

const inputCls =
  "w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50 disabled:text-slate-500";

export default function ReviewItem() {
  const { id } = useParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const isZh = i18n.resolvedLanguage?.startsWith("zh");

  const [values, setValues] = useState<Record<string, string>>({});
  const [initializedId, setInitializedId] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["namecards", id],
    queryFn: () => getNamecard(id!),
    enabled: !!id,
    refetchInterval: (query) => {
      const s = query.state.data?.namecard.status;
      return s === "processing" || s === "queued" ? 2000 : false;
    },
  });

  const { data: settingsData } = useQuery({
    queryKey: ["settings"],
    queryFn: getSettings,
  });

  const nc = data?.namecard;
  const enabledFields = (settingsData?.settings.fields ?? []).filter((f) => f.enabled);

  // Initialize form values from OCR result (once per namecard / after retry)
  const prevStatusRef = useRef<string | null>(null);
  useEffect(() => {
    if (!nc || !settingsData) return;
    const fresh = nc.ocrRaw?.values;
    if (initializedId !== nc.id) {
      if (fresh) {
        setValues({ ...fresh });
        setInitializedId(nc.id);
      } else if (nc.status === "error" || nc.status === "pending" || nc.status === "queued") {
        // no OCR values yet — start with empty fields for manual entry
        const empty: Record<string, string> = {};
        for (const f of enabledFields) empty[f.key] = "";
        setValues(empty);
        setInitializedId(nc.id);
      }
    } else if (
      fresh &&
      (prevStatusRef.current === "processing" || prevStatusRef.current === "queued")
    ) {
      // a retry finished in the background: refresh the form with the new OCR result
      setValues({ ...fresh });
    }
    prevStatusRef.current = nc.status;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nc, settingsData, initializedId]);

  const submitMut = useMutation({
    mutationFn: () => {
      const { columns, custom } = splitValues(enabledFields, values);
      if (!columns.name || !columns.name.trim()) {
        throw new ApiError(400, t("contacts.nameRequired"), "NAME_REQUIRED");
      }
      return createContact({
        ...columns,
        custom,
        tags: [],
        source: "namecard",
        namecardId: id,
      });
    },
    onSuccess: ({ contact }) => {
      toast.success(t("review.submitted"));
      queryClient.invalidateQueries({ queryKey: ["namecards"] });
      queryClient.invalidateQueries({ queryKey: ["namecard-count"] });
      queryClient.invalidateQueries({ queryKey: ["contacts"] });
      queryClient.invalidateQueries({ queryKey: ["contact-tags"] });
      navigate(`/contacts/${contact.id}`, { replace: true });
    },
    onError: (err) => {
      setSubmitError(err instanceof ApiError ? err.message : "Save failed");
    },
  });

  const retryMut = useMutation({
    mutationFn: () => retryNamecard(id!),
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

  const discardMut = useMutation({
    mutationFn: () => discardNamecard(id!),
    onSuccess: () => {
      toast.success(t("review.discardedMsg"));
      queryClient.invalidateQueries({ queryKey: ["namecards"] });
      queryClient.invalidateQueries({ queryKey: ["namecard-count"] });
      navigate("/review", { replace: true });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Discard failed");
    },
  });

  if (isLoading || !nc) {
    return (
      <div className="flex justify-center py-16 text-slate-400">
        <Spinner className="h-7 w-7" />
      </div>
    );
  }

  const approved = nc.status === "approved";
  const busy = nc.status === "processing" || nc.status === "queued";

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link to="/review" className="text-sm font-medium text-slate-500 hover:text-slate-800">
          ← {t("review.backToQueue")}
        </Link>
        <div className="flex flex-wrap gap-2">
          {(nc.status === "error" || nc.status === "pending") && (
            <button
              type="button"
              onClick={() => retryMut.mutate()}
              disabled={retryMut.isPending || busy}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              {retryMut.isPending && <Spinner className="h-4 w-4" />}
              {retryMut.isPending ? t("review.retrying") : t("review.retry")}
            </button>
          )}
          {!approved &&
            (confirmDiscard ? (
              <span className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => discardMut.mutate()}
                  disabled={discardMut.isPending}
                  className="rounded-lg bg-rose-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                >
                  {t("review.discard")}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDiscard(false)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
                >
                  {t("common.cancel")}
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDiscard(true)}
                title={t("review.discard")}
                className="rounded-lg border border-slate-300 bg-white p-2 text-slate-500 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600"
              >
                <TrashIcon className="h-4 w-4" />
              </button>
            ))}
          {approved && nc.contactId && (
            <Link
              to={`/contacts/${nc.contactId}`}
              className="rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              {t("contacts.viewContact")}
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {/* Image */}
        <div className="md:sticky md:top-4 md:self-start">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            {busy ? (
              <div className="flex h-64 flex-col items-center justify-center gap-3 text-slate-400">
                <Spinner className="h-8 w-8 text-sky-500" />
                <p className="text-sm">
                  {nc.status === "queued" ? t("review.queued") : t("review.processing")}
                </p>
              </div>
            ) : (
              <a href={namecardImageUrl(nc.id)} target="_blank" rel="noreferrer">
                <img
                  src={namecardImageUrl(nc.id)}
                  alt=""
                  className="w-full object-contain"
                />
              </a>
            )}
          </div>
          {nc.ocrRaw && (nc.ocrRaw.cardCount ?? 1) > 1 && (
            <div className="mt-3 rounded-xl border border-indigo-100 bg-indigo-50 px-3 py-2 text-xs font-medium text-indigo-700">
              {t("review.multiCard", {
                index: (nc.ocrRaw.cardIndex ?? 0) + 1,
                total: nc.ocrRaw.cardCount,
              })}
            </div>
          )}
          {nc.ocrStartedAt && (
            <div className="mt-3 rounded-xl border border-sky-100 bg-sky-50 px-3 py-2 text-xs text-sky-800">
              {t("review.startedAt")}{" "}
              {new Date(nc.ocrStartedAt).toLocaleTimeString(isZh ? "zh-CN" : "en")}
              {nc.ocrEndedAt && (
                <>
                  {" · "}
                  {t("review.endedAt")}{" "}
                  {new Date(nc.ocrEndedAt).toLocaleTimeString(isZh ? "zh-CN" : "en")}
                </>
              )}
              {nc.ocrTps != null && (
                <>
                  {" · "}
                  {nc.ocrTps.toFixed(1)} {t("review.tpsUnit")}
                </>
              )}
              {nc.ocrTokens != null && (
                <>
                  {" · "}
                  {nc.ocrTokens} {t("review.tokenUnit")}
                </>
              )}
            </div>
          )}
          {nc.status === "error" && nc.ocrError && (
            <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
              <span className="font-semibold">{t("review.ocrFailed")}:</span> {nc.ocrError}
            </div>
          )}
          {nc.ocrRaw?.raw && (
            <details className="mt-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
              <summary className="cursor-pointer text-sm font-medium text-slate-600">
                {t("review.rawResult")}
              </summary>
              <pre className="mt-2 max-h-60 overflow-auto rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                {nc.ocrRaw.raw}
              </pre>
            </details>
          )}
        </div>

        {/* Editable form */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          {submitError && (
            <div className="mb-4 rounded-lg bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
              {submitError}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSubmitError(null);
              submitMut.mutate();
            }}
            className="space-y-4"
          >
            {enabledFields.map((f) => {
              const label = isZh && f.labelZh ? f.labelZh : f.label;
              const isName = f.key === "name";
              const isLong = f.key === "address" || f.key === "notes";
              return (
                <div key={f.key}>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    {label}
                    {isName && <span className="ml-0.5 text-rose-500">*</span>}
                  </label>
                  {isLong ? (
                    <textarea
                      className={`${inputCls} min-h-20 resize-y`}
                      value={values[f.key] ?? ""}
                      disabled={approved || busy}
                      onChange={(e) =>
                        setValues((v) => ({ ...v, [f.key]: e.target.value }))
                      }
                    />
                  ) : (
                    <input
                      className={inputCls}
                      value={values[f.key] ?? ""}
                      disabled={approved || busy}
                      onChange={(e) =>
                        setValues((v) => ({ ...v, [f.key]: e.target.value }))
                      }
                    />
                  )}
                </div>
              );
            })}

            {!approved && (
              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={submitMut.isPending || busy}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
                >
                  {submitMut.isPending && <Spinner className="h-4 w-4" />}
                  {submitMut.isPending ? t("review.submitting") : t("review.submit")}
                </button>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}