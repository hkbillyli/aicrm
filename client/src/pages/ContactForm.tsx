import { FormEvent, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { createContact, getContact, updateContact } from "../api/contacts";
import { namecardImageUrl } from "../api/namecards";
import { getSettings } from "../api/settings";
import { ApiError } from "../api/client";
import { useToast } from "../context/ToastContext";
import { Spinner } from "../components/icons";

interface FormValues {
  name: string;
  title: string;
  company: string;
  email: string;
  phone: string;
  mobile: string;
  address: string;
  website: string;
  notes: string;
  tags: string;
  custom: Record<string, string>;
}

const EMPTY: FormValues = {
  name: "",
  title: "",
  company: "",
  email: "",
  phone: "",
  mobile: "",
  address: "",
  website: "",
  notes: "",
  tags: "",
  custom: {},
};

const inputCls =
  "w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";

function Labeled({
  label,
  children,
  required,
}: {
  label: string;
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-sm font-medium text-slate-700">
        {label}
        {required && <span className="ml-0.5 text-rose-500">*</span>}
      </label>
      {children}
    </div>
  );
}

export default function ContactForm({ mode }: { mode: "create" | "edit" }) {
  const { id } = useParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const isZh = i18n.resolvedLanguage?.startsWith("zh");

  const [values, setValues] = useState<FormValues>(EMPTY);
  const [loaded, setLoaded] = useState(mode === "create");
  const [error, setError] = useState<string | null>(null);

  const { data: contactData } = useQuery({
    queryKey: ["contacts", id],
    queryFn: () => getContact(id!),
    enabled: mode === "edit" && !!id,
  });

  const { data: settingsData } = useQuery({
    queryKey: ["settings"],
    queryFn: getSettings,
  });

  useEffect(() => {
    if (mode === "edit" && contactData) {
      const c = contactData.contact;
      setValues({
        name: c.name,
        title: c.title,
        company: c.company,
        email: c.email,
        phone: c.phone,
        mobile: c.mobile,
        address: c.address,
        website: c.website,
        notes: c.notes,
        tags: (c.tags ?? []).join(", "),
        custom: { ...(c.custom ?? {}) },
      });
      setLoaded(true);
    }
  }, [mode, contactData]);

  const customFields = (settingsData?.settings.fields ?? []).filter(
    (f) => !f.builtin && f.enabled
  );

  const saveMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      mode === "create" ? createContact(payload) : updateContact(id!, payload),
    onSuccess: ({ contact }) => {
      toast.success(t("contacts.saved"));
      queryClient.invalidateQueries({ queryKey: ["contacts"] });
      queryClient.invalidateQueries({ queryKey: ["contact-tags"] });
      navigate(`/contacts/${contact.id}`, { replace: true });
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : "Save failed");
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
  });

  function set<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!values.name.trim()) {
      setError(t("contacts.nameRequired"));
      return;
    }
    const custom: Record<string, string> = {};
    for (const f of customFields) {
      custom[f.key] = values.custom[f.key] ?? "";
    }
    saveMut.mutate({
      name: values.name.trim(),
      title: values.title,
      company: values.company,
      email: values.email,
      phone: values.phone,
      mobile: values.mobile,
      address: values.address,
      website: values.website,
      notes: values.notes,
      tags: values.tags
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      custom,
    });
  }

  if (!loaded) {
    return (
      <div className="flex justify-center py-16 text-slate-400">
        <Spinner className="h-7 w-7" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-5">
        <Link to="/contacts" className="text-sm font-medium text-slate-500 hover:text-slate-800">
          ← {t("common.back")}
        </Link>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
        <h1 className="mb-5 text-xl font-semibold tracking-tight">
          {mode === "create" ? t("contacts.new") : t("contacts.editContact")}
        </h1>

        {mode === "edit" && (contactData?.contact.namecards?.length ?? 0) > 0 && (
          <div className="mb-5 border-b border-slate-100 pb-5">
            <p className="mb-3 text-xs font-medium uppercase tracking-wide text-slate-400">
              {t("contacts.linkedNamecards")}
            </p>
            <div className="flex flex-wrap gap-3">
              {contactData!.contact.namecards!.map((nc) => (
                <a
                  key={nc.id}
                  href={namecardImageUrl(nc.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="block w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-50 transition-shadow hover:shadow-md"
                >
                  <img
                    src={namecardImageUrl(nc.id)}
                    alt=""
                    className="w-full object-contain"
                    loading="lazy"
                  />
                </a>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-lg bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Labeled label={t("contacts.name")} required>
            <input
              className={inputCls}
              value={values.name}
              onChange={(e) => set("name", e.target.value)}
              required
            />
          </Labeled>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Labeled label={t("contacts.title")}>
              <input
                className={inputCls}
                value={values.title}
                onChange={(e) => set("title", e.target.value)}
              />
            </Labeled>
            <Labeled label={t("contacts.company")}>
              <input
                className={inputCls}
                value={values.company}
                onChange={(e) => set("company", e.target.value)}
              />
            </Labeled>
            <Labeled label={t("contacts.email")}>
              <input
                type="email"
                className={inputCls}
                value={values.email}
                onChange={(e) => set("email", e.target.value)}
              />
            </Labeled>
            <Labeled label={t("contacts.phone")}>
              <input
                className={inputCls}
                value={values.phone}
                onChange={(e) => set("phone", e.target.value)}
              />
            </Labeled>
            <Labeled label={t("contacts.mobile")}>
              <input
                className={inputCls}
                value={values.mobile}
                onChange={(e) => set("mobile", e.target.value)}
              />
            </Labeled>
            <Labeled label={t("contacts.website")}>
              <input
                className={inputCls}
                value={values.website}
                onChange={(e) => set("website", e.target.value)}
              />
            </Labeled>
          </div>

          <Labeled label={t("contacts.address")}>
            <textarea
              className={`${inputCls} min-h-20 resize-y`}
              value={values.address}
              onChange={(e) => set("address", e.target.value)}
            />
          </Labeled>

          {customFields.length > 0 && (
            <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
              {customFields.map((f) => (
                <Labeled
                  key={f.key}
                  label={isZh && f.labelZh ? f.labelZh : f.label}
                >
                  <input
                    className={inputCls}
                    value={values.custom[f.key] ?? ""}
                    onChange={(e) =>
                      setValues((v) => ({
                        ...v,
                        custom: { ...v.custom, [f.key]: e.target.value },
                      }))
                    }
                  />
                </Labeled>
              ))}
            </div>
          )}

          <Labeled label={t("contacts.tags")}>
            <input
              className={inputCls}
              placeholder={t("contacts.tagsPlaceholder")}
              value={values.tags}
              onChange={(e) => set("tags", e.target.value)}
            />
          </Labeled>

          <Labeled label={t("contacts.notes")}>
            <textarea
              className={`${inputCls} min-h-24 resize-y`}
              value={values.notes}
              onChange={(e) => set("notes", e.target.value)}
            />
          </Labeled>

          <div className="flex justify-end gap-2 pt-2">
            <Link
              to="/contacts"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              {t("common.cancel")}
            </Link>
            <button
              type="submit"
              disabled={saveMut.isPending}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60"
            >
              {saveMut.isPending && <Spinner className="h-4 w-4" />}
              {t("common.save")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}