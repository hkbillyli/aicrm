import { useTranslation } from "react-i18next";
import { GlobeIcon } from "./icons";

export function LanguageSwitcher() {
  const { i18n } = useTranslation();
  const current = i18n.resolvedLanguage?.startsWith("zh") ? "zh" : "en";
  return (
    <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5">
      <GlobeIcon className="ml-1.5 h-4 w-4 text-slate-400" />
      {(["en", "zh"] as const).map((lng) => (
        <button
          key={lng}
          type="button"
          onClick={() => i18n.changeLanguage(lng)}
          className={`rounded-md px-2 py-1 text-xs font-medium transition-colors ${
            current === lng
              ? "bg-indigo-600 text-white"
              : "text-slate-500 hover:bg-slate-100"
          }`}
        >
          {lng === "en" ? "EN" : "中文"}
        </button>
      ))}
    </div>
  );
}