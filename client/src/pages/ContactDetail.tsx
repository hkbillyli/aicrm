import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteContact, getContact } from "../api/contacts";
import { getSettings } from "../api/settings";
import { namecardImageUrl } from "../api/namecards";
import { ApiError } from "../api/client";
import { useToast } from "../context/ToastContext";
import { CheckIcon, CopyIcon, Spinner, TrashIcon, WhatsAppIcon } from "../components/icons";
import { copyText } from "../lib/clipboard";
import { contactToText } from "../lib/contactText";

/** Normalize a phone number for wa.me: digits only, drop international "00" prefix. */
function whatsappNumber(raw: string): string {
  return raw.replace(/\D/g, "").replace(/^00/, "");
}

function Field({ label, value }: { label: string; value?: string }) {
  const { t } = useTranslation();
  const [done, setDone] = useState(false);
  if (!value) return null;
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="mt-0.5 flex items-start gap-1.5">
        <span className="text-sm text-slate-800 break-words whitespace-pre-wrap">{value}</span>
        <button
          type="button"
          title={t("common.copy")}
          onClick={async () => {
            if (await copyText(value)) {
              setDone(true);
              setTimeout(() => setDone(false), 1500);
            }
          }}
          className={`mt-0.5 shrink-0 transition-colors ${
            done ? "text-emerald-500" : "text-slate-300 hover:text-indigo-600"
          }`}
        >
          {done ? (
            <CheckIcon className="h-3.5 w-3.5" />
          ) : (
            <CopyIcon className="h-3.5 w-3.5" />
          )}
        </button>
      </dd>
    </div>
  );
}

/** Contact name as a heading with its own copy button. */
function NameHeading({ name }: { name: string }) {
  const { t } = useTranslation();
  const [done, setDone] = useState(false);
  return (
    <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
      <span className="truncate">{name}</span>
      <button
        type="button"
        title={t("common.copy")}
        onClick={async () => {
          if (await copyText(name)) {
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          }
        }}
        className={`shrink-0 transition-colors ${
          done ? "text-emerald-500" : "text-slate-300 hover:text-indigo-600"
        }`}
      >
        {done ? (
          <CheckIcon className="h-5 w-5" />
        ) : (
          <CopyIcon className="h-5 w-5" />
        )}
      </button>
    </h1>
  );
}

export default function ContactDetail() {
  const { id } = useParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["contacts", id],
    queryFn: () => getContact(id!),
    enabled: !!id,
  });

  const { data: settingsData } = useQuery({
    queryKey: ["settings"],
    queryFn: getSettings,
  });

  const deleteMut = useMutation({
    mutationFn: () => deleteContact(id!),
    onSuccess: () => {
      toast.success(t("contacts.deleted"));
      queryClient.invalidateQueries({ queryKey: ["contacts"] });
      queryClient.invalidateQueries({ queryKey: ["contact-tags"] });
      navigate("/contacts", { replace: true });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Delete failed");
    },
  });

  if (isLoading) {
    return (
      <div className="flex justify-center py-16 text-slate-400">
        <Spinner className="h-7 w-7" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-8 text-center">
        <p className="text-slate-600">{t("contacts.noResults")}</p>
        <Link to="/contacts" className="mt-3 inline-block text-sm font-medium text-indigo-600 hover:underline">
          {t("common.back")}
        </Link>
      </div>
    );
  }

  const contact = data.contact;
  const isZh = i18n.resolvedLanguage?.startsWith("zh");
  // Prefer the mobile number for WhatsApp, fall back to the landline.
  const waNumber = whatsappNumber(contact.mobile || contact.phone);
  const customFields = (settingsData?.settings.fields ?? []).filter(
    (f) => !f.builtin && f.enabled
  );
  const customLabels: Record<string, string> = {};
  for (const f of customFields) {
    customLabels[f.key] = isZh && f.labelZh ? f.labelZh : f.label;
  }

  const rows: { label: string; value: string }[] = [
    { label: t("contacts.title"), value: contact.title },
    { label: t("contacts.company"), value: contact.company },
    { label: t("contacts.email"), value: contact.email },
    { label: t("contacts.phone"), value: contact.phone },
    { label: t("contacts.mobile"), value: contact.mobile },
    { label: t("contacts.address"), value: contact.address },
    { label: t("contacts.website"), value: contact.website },
    { label: t("contacts.notes"), value: contact.notes },
  ];

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-5 flex items-center justify-between gap-3">
        <Link to="/contacts" className="text-sm font-medium text-slate-500 hover:text-slate-800">
          ← {t("common.back")}
        </Link>
        <div className="flex gap-2">
          <button
            type="button"
            title={t("contacts.copyAll")}
            onClick={async () => {
              const ok = await copyText(
                contactToText(
                  contact,
                  {
                    title: t("contacts.title"),
                    company: t("contacts.company"),
                    email: t("contacts.email"),
                    phone: t("contacts.phone"),
                    mobile: t("contacts.mobile"),
                    address: t("contacts.address"),
                    website: t("contacts.website"),
                    notes: t("contacts.notes"),
                    tags: t("contacts.tags"),
                  },
                  customFields.map((f) => ({ key: f.key, label: customLabels[f.key] ?? f.label }))
                )
              );
              if (ok) toast.success(t("contacts.copied"));
              else toast.error("Copy failed");
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <CopyIcon className="h-4 w-4" />
            {t("contacts.copyAll")}
          </button>
          {waNumber && (
            <a
              href={`https://wa.me/${waNumber}`}
              target="_blank"
              rel="noreferrer"
              title={contact.mobile || contact.phone}
              className="inline-flex items-center gap-2 rounded-lg bg-[#25D366] px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1fb457]"
            >
              <WhatsAppIcon className="h-4 w-4" />
              {t("contacts.whatsapp")}
            </a>
          )}
          <Link
            to={`/contacts/${contact.id}/edit`}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            {t("contacts.edit")}
          </Link>
          {confirming ? (
            <span className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => deleteMut.mutate()}
                disabled={deleteMut.isPending}
                className="rounded-lg bg-rose-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deleteMut.isPending ? <Spinner className="h-4 w-4" /> : t("contacts.delete")}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
              >
                {t("contacts.cancel")}
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              title={t("contacts.delete")}
              className="rounded-lg border border-slate-300 bg-white p-2 text-slate-500 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600"
            >
              <TrashIcon className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
        <div className="mb-5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <NameHeading name={contact.name} />
            {contact.tags.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {contact.tags.map((tag) => (
                  <Link
                    key={tag}
                    to={`/contacts?tag=${encodeURIComponent(tag)}`}
                    title={t("contacts.filterByTag")}
                    className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 transition-colors hover:bg-indigo-100 hover:text-indigo-700"
                  >
                    {tag}
                  </Link>
                ))}
              </div>
            )}
          </div>
          <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-500">
            {contact.source === "namecard"
              ? t("contacts.sourceNamecard")
              : t("contacts.sourceManual")}
          </span>
        </div>

        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {rows.map((r) => (
            <Field key={r.label} label={r.label} value={r.value} />
          ))}
          {customFields.map((f) => (
            <Field
              key={f.key}
              label={customLabels[f.key] ?? f.label}
              value={contact.custom?.[f.key]}
            />
          ))}
        </dl>

        {contact.namecards && contact.namecards.length > 0 && (
          <div className="mt-6 border-t border-slate-100 pt-5">
            <p className="mb-3 text-xs font-medium uppercase tracking-wide text-slate-400">
              {t("contacts.linkedNamecards")}
            </p>
            <div className="flex flex-wrap gap-3">
              {contact.namecards.map((nc) => (
                <a
                  key={nc.id}
                  href={namecardImageUrl(nc.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="block overflow-hidden rounded-lg border border-slate-200 transition-shadow hover:shadow-md"
                  title={t("contacts.viewContact")}
                >
                  <img
                    src={namecardImageUrl(nc.id)}
                    alt=""
                    className="h-20 w-auto object-cover"
                    loading="lazy"
                  />
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}