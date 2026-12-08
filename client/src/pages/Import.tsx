import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getSettings } from "../api/settings";
import { importNamecard } from "../api/namecards";
import { ApiError } from "../api/client";
import { useToast } from "../context/ToastContext";
import { compressImage } from "../lib/fields";
import CameraModal from "../components/CameraModal";
import { CameraIcon, UploadIcon, Spinner } from "../components/icons";

interface PendingBlob {
  blob: Blob;
  name: string;
}

export default function Import() {
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [progress, setProgress] = useState<{ total: number; done: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const { data: settingsData } = useQuery({
    queryKey: ["settings"],
    queryFn: getSettings,
  });
  const s = settingsData?.settings;
  const llmConfigured = !!(s?.llmBaseUrl && s?.hasApiKey && s?.llmModel);

  async function handleBlobs(items: PendingBlob[]) {
    if (items.length === 0) return;
    setProgress({ total: items.length, done: 0 });
    let ok = 0;
    let fail = 0;
    let notConfigured = false;

    for (const { blob, name } of items) {
      try {
        const compressed = await compressImage(blob);
        const { namecard } = await importNamecard(compressed, name);
        if (namecard.status === "pending") {
          ok += 1;
        } else {
          fail += 1;
          if (namecard.status === "error") {
            // detect the "not configured" case by re-checking settings is enough
          }
        }
      } catch (err) {
        fail += 1;
        if (err instanceof ApiError && err.code === "LLM_NOT_CONFIGURED") {
          notConfigured = true;
        }
      }
      setProgress((p) => (p ? { ...p, done: p.done + 1 } : p));
    }

    setProgress(null);
    if (!llmConfigured || notConfigured) {
      toast.error(t("import.llmNotConfigured"));
    } else if (ok > 0) {
      toast.success(
        ok > 1 ? `${t("import.queuedForReview")} ×${ok}` : t("import.queuedForReview")
      );
    }
    if (fail > 0 && llmConfigured && !notConfigured) {
      toast.error(t("import.ocrError"));
    }

    queryClient.invalidateQueries({ queryKey: ["namecards"] });
    queryClient.invalidateQueries({ queryKey: ["namecard-count"] });
  }

  function handleFiles(files: FileList | File[]) {
    const images = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (images.length === 0) return;
    void handleBlobs(
      images.map((f) => ({ blob: f, name: f.name || "namecard.jpg" }))
    );
  }

  // Paste support (Ctrl+V / Cmd+V)
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) =>
        f.type.startsWith("image/")
      );
      if (files.length > 0) {
        e.preventDefault();
        handleBlobs(files.map((f) => ({ blob: f, name: f.name || "pasted-namecard.jpg" })));
      }
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Prevent the browser from opening dropped files outside the dropzone
  useEffect(() => {
    function prevent(e: DragEvent) {
      e.preventDefault();
    }
    window.addEventListener("dragover", prevent);
    window.addEventListener("drop", prevent);
    return () => {
      window.removeEventListener("dragover", prevent);
      window.removeEventListener("drop", prevent);
    };
  }, []);

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">{t("import.title")}</h1>
      <p className="mb-5 text-sm text-slate-500">{t("import.subtitle")}</p>

      {!llmConfigured && settingsData && (
        <div className="mb-5 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-amber-800">{t("import.llmNotConfigured")}</p>
          <Link
            to="/settings"
            className="shrink-0 rounded-lg bg-amber-600 px-3.5 py-2 text-center text-sm font-semibold text-white transition-colors hover:bg-amber-700"
          >
            {t("import.goToSettings")}
          </Link>
        </div>
      )}

      {/* Action buttons */}
      <div className="mb-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setCameraOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
        >
          <CameraIcon className="h-4 w-4" />
          {t("import.takePhoto")}
        </button>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
        >
          <UploadIcon className="h-4 w-4" />
          {t("import.chooseFiles")}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          handleFiles(e.dataTransfer.files);
        }}
        onClick={() => fileRef.current?.click()}
        className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-14 text-center transition-colors ${
          dragOver
            ? "border-indigo-400 bg-indigo-50"
            : "border-slate-300 bg-white hover:border-indigo-300 hover:bg-slate-50"
        }`}
      >
        {progress ? (
          <>
            <Spinner className="h-8 w-8 text-indigo-500" />
            <p className="text-sm font-medium text-slate-600">
              {t("import.uploading", { done: progress.done, total: progress.total })}
            </p>
          </>
        ) : (
          <>
            <UploadIcon className="h-10 w-10 text-slate-300" />
            <p className="text-sm font-medium text-slate-600">{t("import.dropHint")}</p>
            <p className="text-xs text-slate-400">{t("import.supportedFormats")}</p>
          </>
        )}
      </div>

      {/* Quick links after import */}
      <div className="mt-5 flex justify-center">
        <button
          type="button"
          onClick={() => navigate("/review")}
          className="text-sm font-medium text-indigo-600 hover:underline"
        >
          {t("import.goToReview")} →
        </button>
      </div>

      {cameraOpen && (
        <CameraModal
          onClose={() => setCameraOpen(false)}
          onCapture={(blob) => {
            setCameraOpen(false);
            void handleBlobs([{ blob, name: `camera-${Date.now()}.jpg` }]);
          }}
        />
      )}
    </div>
  );
}