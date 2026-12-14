import { FormEvent, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getSettings, saveSettings, testSettings } from "../api/settings";
import { changePassword } from "../api/auth";
import { downloadBackup, importBackup } from "../api/backup";
import { ApiError } from "../api/client";
import { useToast } from "../context/ToastContext";
import { SystemUpdate } from "../components/SystemUpdate";
import { FIELD_KEY_RE } from "../lib/fields";
import { PlusIcon, Spinner, TrashIcon } from "../components/icons";
import type { FieldSchema } from "../types";

const inputCls =
  "w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";

interface FieldDraft extends FieldSchema {
  _new?: boolean;
}

export default function Settings() {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();

  // LLM form state
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("");
  const [hasApiKey, setHasApiKey] = useState(false);
  const [apiKeyMasked, setApiKeyMasked] = useState("");

  // Fields form state
  const [fields, setFields] = useState<FieldDraft[]>([]);
  const [fieldError, setFieldError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["settings"],
    queryFn: getSettings,
  });

  useEffect(() => {
    const s = data?.settings;
    if (!s) return;
    setBaseUrl(s.llmBaseUrl);
    setModel(s.llmModel);
    setHasApiKey(s.hasApiKey);
    setApiKeyMasked(s.apiKeyMasked);
    setFields(s.fields.map((f) => ({ ...f })));
  }, [data]);

  const saveMut = useMutation({
    mutationFn: (opts?: { skipApiKey?: boolean }) =>
      saveSettings({
        llmBaseUrl: baseUrl,
        llmModel: model,
        ...(opts?.skipApiKey || apiKey === "" ? {} : { llmApiKey: apiKey }),
        fields,
      }),
    onSuccess: ({ settings }) => {
      toast.success(t("settings.saved"));
      setApiKey("");
      setHasApiKey(settings.hasApiKey);
      setApiKeyMasked(settings.apiKeyMasked);
      queryClient.invalidateQueries({ queryKey: ["settings"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Save failed");
    },
  });

  const testMut = useMutation({
    mutationFn: testSettings,
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Test failed");
    },
  });

  const removeKeyMut = useMutation({
    mutationFn: () => saveSettings({ clearApiKey: true }),
    onSuccess: () => {
      setHasApiKey(false);
      setApiKeyMasked("");
      setApiKey("");
      toast.success(t("settings.keyRemoved"));
      queryClient.invalidateQueries({ queryKey: ["settings"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Remove failed");
    },
  });

  // Backup / restore
  const [pendingImport, setPendingImport] = useState<File | null>(null);

  const exportMut = useMutation({
    mutationFn: downloadBackup,
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Export failed");
    },
  });

  const importMut = useMutation({
    mutationFn: (file: File) => importBackup(file),
    onSuccess: (summary) => {
      toast.success(
        t("settings.importDone", {
          contacts: summary.contacts.created + summary.contacts.updated,
          namecards: summary.namecards.created + summary.namecards.updated,
          images: summary.images,
        })
      );
      setPendingImport(null);
      queryClient.invalidateQueries({ queryKey: ["contacts"] });
      queryClient.invalidateQueries({ queryKey: ["contact-tags"] });
      queryClient.invalidateQueries({ queryKey: ["namecards"] });
      queryClient.invalidateQueries({ queryKey: ["namecard-count"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Import failed");
    },
  });

  // Change password
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwError, setPwError] = useState<string | null>(null);

  const passwordMut = useMutation({
    mutationFn: () => changePassword(currentPassword, newPassword),
    onSuccess: () => {
      toast.success(t("settings.passwordChanged"));
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwError(null);
    },
    onError: (err) => {
      setPwError(err instanceof ApiError ? err.message : "Password change failed");
    },
  });

  function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      setPwError(t("settings.passwordTooShort"));
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError(t("settings.passwordMismatch"));
      return;
    }
    setPwError(null);
    passwordMut.mutate();
  }

  function handleSave(e: FormEvent) {
    e.preventDefault();
    // validate custom field keys client-side
    const seen = new Set<string>();
    for (const f of fields) {
      if (seen.has(f.key)) {
        setFieldError(t("settings.duplicateKey"));
        return;
      }
      seen.add(f.key);
      if (!f.builtin && !FIELD_KEY_RE.test(f.key)) {
        setFieldError(t("settings.keyInvalid"));
        return;
      }
      if (!f.builtin && !f.key.trim()) {
        setFieldError(t("settings.keyInvalid"));
        return;
      }
    }
    setFieldError(null);
    saveMut.mutate();
  }

  function updateField(index: number, patch: Partial<FieldDraft>) {
    setFields((prev) => prev.map((f, i) => (i === index ? { ...f, ...patch } : f)));
  }

  function moveField(index: number, dir: -1 | 1) {
    setFields((prev) => {
      const next = [...prev];
      const target = index + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function removeField(index: number) {
    setFields((prev) => prev.filter((_, i) => i !== index));
  }

  function addField() {
    setFields((prev) => [
      ...prev,
      {
        key: "",
        label: "",
        labelZh: "",
        builtin: false,
        enabled: true,
        _new: true,
      },
    ]);
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-16 text-slate-400">
        <Spinner className="h-7 w-7" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-5 text-2xl font-semibold tracking-tight">{t("settings.title")}</h1>

      <form onSubmit={handleSave} className="space-y-6">
        {/* LLM configuration */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">{t("settings.llm")}</h2>
          <p className="mb-4 mt-1 text-sm text-slate-500">{t("settings.llmHint")}</p>

          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                {t("settings.baseUrl")}
              </label>
              <input
                className={inputCls}
                placeholder={t("settings.baseUrlPlaceholder")}
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-2 text-sm font-medium text-slate-700">
                {t("settings.apiKey")}
                {hasApiKey && (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                    {t("settings.apiKeyConfigured")} {apiKeyMasked}
                  </span>
                )}
              </label>
              <input
                type="password"
                autoComplete="new-password"
                className={inputCls}
                placeholder={
                  hasApiKey ? t("settings.apiKeyPlaceholder") : "sk-…"
                }
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
              />
              {hasApiKey && (
                <button
                  type="button"
                  disabled={removeKeyMut.isPending}
                  onClick={() => removeKeyMut.mutate()}
                  className="mt-1.5 text-xs font-medium text-rose-600 hover:underline disabled:opacity-50"
                >
                  {removeKeyMut.isPending ? "…" : t("settings.removeKey")}
                </button>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                {t("settings.model")}
              </label>
              <input
                className={inputCls}
                placeholder={t("settings.modelPlaceholder")}
                value={model}
                onChange={(e) => setModel(e.target.value)}
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={saveMut.isPending}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
            >
              {saveMut.isPending && <Spinner className="h-4 w-4" />}
              {t("settings.save")}
            </button>
            <button
              type="button"
              disabled={testMut.isPending}
              onClick={() => testMut.mutate()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
            >
              {testMut.isPending && <Spinner className="h-4 w-4" />}
              {testMut.isPending ? t("settings.testing") : t("settings.test")}
            </button>
            {testMut.data && (
              <span
                className={`text-sm ${testMut.data.ok ? "text-emerald-600" : "text-rose-600"}`}
              >
                {testMut.data.ok ? "✓" : "✗"} {testMut.data.message}
                {typeof testMut.data.latencyMs === "number" &&
                  ` (${testMut.data.latencyMs}ms)`}
              </span>
            )}
          </div>
          <p className="mt-2 text-xs text-slate-400">{t("settings.testHint")}</p>
        </section>

        {/* OCR field schema */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">{t("settings.fields")}</h2>
          <p className="mb-4 mt-1 text-sm text-slate-500">{t("settings.fieldsHint")}</p>

          {fieldError && (
            <div className="mb-3 rounded-lg bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
              {fieldError}
            </div>
          )}

          <div className="space-y-2">
            {/* header (desktop) */}
            <div className="hidden grid-cols-[auto_1fr_1fr_1fr_auto_auto] items-center gap-2 px-1 text-[11px] font-medium uppercase tracking-wide text-slate-400 lg:grid">
              <span className="w-16" />
              <span>{t("settings.fieldKey")}</span>
              <span>{t("settings.fieldLabel")}</span>
              <span>{t("settings.fieldLabelZh")}</span>
              <span className="w-14 text-center">{t("settings.enabled")}</span>
              <span className="w-16" />
            </div>

            {fields.map((f, i) => (
              <div
                key={f.builtin ? f.key : `custom-${i}`}
                className="grid grid-cols-2 items-center gap-2 rounded-lg border border-slate-100 bg-slate-50/60 p-2 lg:grid-cols-[auto_1fr_1fr_1fr_auto_auto] lg:border-0 lg:bg-transparent lg:p-0"
              >
                {/* move + badge */}
                <div className="flex w-16 items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => moveField(i, -1)}
                    disabled={i === 0}
                    title="↑"
                    className="rounded p-1 text-slate-400 hover:bg-slate-200 disabled:opacity-30"
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    onClick={() => moveField(i, 1)}
                    disabled={i === fields.length - 1}
                    title="↓"
                    className="rounded p-1 text-slate-400 hover:bg-slate-200 disabled:opacity-30"
                  >
                    ▼
                  </button>
                </div>

                {/* key */}
                <div>
                  {f.builtin ? (
                    <p className="px-1 py-2 font-mono text-xs text-slate-500">{f.key}</p>
                  ) : (
                    <input
                      className={`${inputCls} px-2 py-1.5 font-mono text-xs`}
                      value={f.key}
                      placeholder="e.g. wechat"
                      onChange={(e) => updateField(i, { key: e.target.value })}
                    />
                  )}
                </div>

                {/* label EN */}
                <input
                  className={`${inputCls} px-2 py-1.5`}
                  value={f.label}
                  placeholder={t("settings.fieldLabel")}
                  onChange={(e) => updateField(i, { label: e.target.value })}
                />

                {/* label ZH */}
                <input
                  className={`${inputCls} px-2 py-1.5`}
                  value={f.labelZh}
                  placeholder={t("settings.fieldLabelZh")}
                  onChange={(e) => updateField(i, { labelZh: e.target.value })}
                />

                {/* enabled toggle */}
                <label className="flex w-14 items-center justify-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={f.enabled}
                    onChange={(e) => updateField(i, { enabled: e.target.checked })}
                    className="h-4 w-4 accent-indigo-600"
                  />
                </label>

                {/* remove */}
                <div className="flex w-16 justify-end">
                  {!f.builtin && (
                    <button
                      type="button"
                      onClick={() => removeField(i)}
                      title={t("settings.remove")}
                      className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* hint (spans full width on small screens) */}
                <div className="col-span-2 lg:col-span-6">
                  <input
                    className={`${inputCls} px-2 py-1.5 text-xs`}
                    value={f.hint ?? ""}
                    placeholder={`${t("settings.fieldHint")} — ${t("common.optional")}`}
                    onChange={(e) => updateField(i, { hint: e.target.value })}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={addField}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              <PlusIcon className="h-4 w-4" />
              {t("settings.addField")}
            </button>
            <button
              type="submit"
              disabled={saveMut.isPending}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
            >
              {saveMut.isPending && <Spinner className="h-4 w-4" />}
              {t("settings.saveFields")}
            </button>
          </div>
        </section>
      </form>

      {/* Backup & restore (not part of the settings form) */}
      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">{t("settings.backup")}</h2>
        <p className="mb-4 mt-1 text-sm text-slate-500">{t("settings.backupHint")}</p>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportMut.mutate()}
            disabled={exportMut.isPending}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
          >
            {exportMut.isPending && <Spinner className="h-4 w-4" />}
            {exportMut.isPending ? t("settings.exporting") : t("settings.exportBtn")}
          </button>

          {pendingImport ? (
            <span className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => importMut.mutate(pendingImport)}
                disabled={importMut.isPending}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-amber-700 disabled:opacity-60"
              >
                {importMut.isPending && <Spinner className="h-4 w-4" />}
                {importMut.isPending ? t("settings.importing") : t("settings.importConfirmBtn")}
              </button>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                disabled={importMut.isPending}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-600 transition-colors hover:bg-slate-50"
              >
                {t("common.cancel")}
              </button>
            </span>
          ) : (
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50">
              {t("settings.importBtn")}
              <input
                type="file"
                accept=".zip,application/zip,application/x-zip-compressed"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) setPendingImport(file);
                  e.target.value = "";
                }}
              />
            </label>
          )}
        </div>

        <p className={`mt-3 text-xs ${pendingImport ? "text-amber-600" : "text-slate-400"}`}>
          {pendingImport
            ? t("settings.importConfirm", { name: pendingImport.name })
            : t("settings.importHint")}
        </p>
      </section>

      {/* Change password (own form; not part of the settings form) */}
      <form
        onSubmit={handleChangePassword}
        className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <h2 className="text-lg font-semibold">{t("settings.password")}</h2>
        <p className="mb-4 mt-1 text-sm text-slate-500">{t("settings.passwordHint")}</p>

        {pwError && (
          <div className="mb-3 rounded-lg bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
            {pwError}
          </div>
        )}

        <div className="max-w-sm space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              {t("settings.currentPassword")}
            </label>
            <input
              type="password"
              autoComplete="current-password"
              className={inputCls}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              {t("settings.newPassword")}
            </label>
            <input
              type="password"
              autoComplete="new-password"
              className={inputCls}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={8}
              required
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              {t("settings.confirmPassword")}
            </label>
            <input
              type="password"
              autoComplete="new-password"
              className={inputCls}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              minLength={8}
              required
            />
          </div>
        </div>

        <div className="mt-4">
          <button
            type="submit"
            disabled={passwordMut.isPending}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
          >
            {passwordMut.isPending && <Spinner className="h-4 w-4" />}
            {t("settings.changePassword")}
          </button>
        </div>
      </form>

      {/* Admin-only: pull latest code and rebuild the stack */}
      <SystemUpdate />
    </div>
  );
}