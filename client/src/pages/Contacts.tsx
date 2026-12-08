import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { listContacts, listTags } from "../api/contacts";
import { getSettings } from "../api/settings";
import { useToast } from "../context/ToastContext";
import { CheckIcon, CopyIcon, PlusIcon, Spinner, UsersIcon } from "../components/icons";
import { copyText } from "../lib/clipboard";
import { contactToText, customFieldLabels } from "../lib/contactText";
import type { Contact } from "../types";

const PAGE_SIZE = 20;

/** Copies every parameter of a contact as readable text. */
function CopyContactButton({ contact }: { contact: Contact }) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { data: settingsData } = useQuery({
    queryKey: ["settings"],
    queryFn: getSettings,
  });
  const [done, setDone] = useState(false);
  const isZh = !!i18n.resolvedLanguage?.startsWith("zh");

  return (
    <button
      type="button"
      title={t("contacts.copyAll")}
      onClick={async (e) => {
        // The button may sit inside a <Link> — don't navigate.
        e.preventDefault();
        e.stopPropagation();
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
            customFieldLabels(settingsData?.settings.fields, isZh)
          )
        );
        if (ok) {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
          toast.success(t("contacts.copied"));
        } else {
          toast.error("Copy failed");
        }
      }}
      className={`shrink-0 rounded-md p-1.5 transition-colors ${
        done
          ? "text-emerald-500"
          : "text-slate-300 hover:bg-indigo-50 hover:text-indigo-600"
      }`}
    >
      {done ? <CheckIcon className="h-4 w-4" /> : <CopyIcon className="h-4 w-4" />}
    </button>
  );
}

function TagChip({
  tag,
  count,
  active,
  onFilter,
}: {
  tag: string;
  count?: number;
  active?: boolean;
  onFilter?: (tag: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        // Chips may sit inside a <Link> (mobile cards) — don't navigate.
        e.preventDefault();
        e.stopPropagation();
        onFilter?.(tag);
      }}
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors ${
        active
          ? "bg-indigo-600 text-white"
          : "bg-slate-100 text-slate-600 hover:bg-indigo-100 hover:text-indigo-700"
      }`}
    >
      {tag}
      {typeof count === "number" && (
        <span className={`ml-1 ${active ? "text-indigo-200" : "text-slate-400"}`}>{count}</span>
      )}
    </button>
  );
}

function ContactCards({
  items,
  activeTag,
  onFilterTag,
}: {
  items: Contact[];
  activeTag: string;
  onFilterTag: (tag: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <ul className="space-y-3 md:hidden">
      {items.map((c) => (
        <li key={c.id}>
          <Link
            to={`/contacts/${c.id}`}
            className="block rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-indigo-300"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-semibold">{c.name}</p>
                {c.company && (
                  <p className="truncate text-sm text-slate-500">{c.company}</p>
                )}
              </div>
              <span className="flex shrink-0 items-center gap-1">
                {c.source === "namecard" && (
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-600">
                    {t("contacts.sourceNamecard")}
                  </span>
                )}
                <CopyContactButton contact={c} />
              </span>
            </div>
            {(c.title || c.email || c.phone || c.mobile) && (
              <div className="mt-2 space-y-0.5 text-sm text-slate-600">
                {c.title && <p className="truncate">{c.title}</p>}
                {c.email && <p className="truncate">{c.email}</p>}
                {(c.phone || c.mobile) && (
                  <p className="truncate">{[c.phone, c.mobile].filter(Boolean).join(" · ")}</p>
                )}
              </div>
            )}
            {c.tags.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {c.tags.map((tag) => (
                  <TagChip
                    key={tag}
                    tag={tag}
                    active={tag === activeTag}
                    onFilter={onFilterTag}
                  />
                ))}
              </div>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function ContactTable({
  items,
  activeTag,
  onFilterTag,
}: {
  items: Contact[];
  activeTag: string;
  onFilterTag: (tag: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm md:block">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-3 font-medium">{t("contacts.name")}</th>
            <th className="px-4 py-3 font-medium">{t("contacts.company")}</th>
            <th className="px-4 py-3 font-medium">{t("contacts.title")}</th>
            <th className="px-4 py-3 font-medium">{t("contacts.email")}</th>
            <th className="px-4 py-3 font-medium">{t("contacts.phone")}</th>
            <th className="w-10 px-2 py-3" aria-hidden="true" />
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map((c) => (
            <tr key={c.id} className="transition-colors hover:bg-indigo-50/50">
              <td className="px-4 py-3">
                <Link to={`/contacts/${c.id}`} className="font-medium text-slate-900 hover:text-indigo-600">
                  {c.name}
                </Link>
                {c.tags.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {c.tags.map((tag) => (
                      <TagChip
                        key={tag}
                        tag={tag}
                        active={tag === activeTag}
                        onFilter={onFilterTag}
                      />
                    ))}
                  </div>
                )}
              </td>
              <td className="max-w-40 truncate px-4 py-3 text-slate-600">{c.company || "—"}</td>
              <td className="max-w-40 truncate px-4 py-3 text-slate-600">{c.title || "—"}</td>
              <td className="max-w-52 truncate px-4 py-3 text-slate-600">{c.email || "—"}</td>
              <td className="max-w-40 truncate px-4 py-3 text-slate-600">
                {c.mobile || c.phone || "—"}
              </td>
              <td className="px-2 py-3 text-right">
                <CopyContactButton contact={c} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Contacts() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const tag = searchParams.get("tag") ?? "";

  // debounce search
  useEffect(() => {
    const id = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [search]);

  const { data: tagsData } = useQuery({
    queryKey: ["contact-tags"],
    queryFn: listTags,
  });
  const tags = tagsData?.tags ?? [];

  function setTagFilter(next: string) {
    const params = new URLSearchParams(searchParams);
    if (!next || params.get("tag") === next) params.delete("tag");
    else params.set("tag", next);
    setSearchParams(params);
    setPage(1);
  }

  const { data, isLoading } = useQuery({
    queryKey: ["contacts", q, tag, page],
    queryFn: () =>
      listContacts({ q: q || undefined, tag: tag || undefined, page, pageSize: PAGE_SIZE }),
    placeholderData: (prev) => prev,
  });

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">{t("contacts.pageTitle")}</h1>
        <div className="flex gap-2">
          <Link
            to="/import"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 013.75 9.375v-4.5zM13.5 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5a1.125 1.125 0 01-1.125-1.125v-4.5M6.75 6.75h.75v.75h-.75v-.75zM16.5 6.75h.75v.75h-.75v-.75M6 13.5h4.5l1.5 2.25h6" />
            </svg>
            {t("nav.import")}
          </Link>
          <Link
            to="/contacts/new"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
          >
            <PlusIcon className="h-4 w-4" />
            {t("contacts.new")}
          </Link>
        </div>
      </div>

      <div className="mb-4">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("contacts.search")}
          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 sm:max-w-md"
        />
      </div>

      {tags.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-1.5">
          <TagChip tag={t("contacts.allTags")} active={!tag} onFilter={() => setTagFilter("")} />
          {tags.map(({ tag: tg, count }) => (
            <TagChip
              key={tg}
              tag={tg}
              count={count}
              active={tg === tag}
              onFilter={() => setTagFilter(tg)}
            />
          ))}
        </div>
      )}

      {isLoading && !data && (
        <div className="flex justify-center py-16 text-slate-400">
          <Spinner className="h-7 w-7" />
        </div>
      )}

      {!isLoading && items.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white py-16 text-center">
          <UsersIcon className="h-10 w-10 text-slate-300" />
          <div>
            <p className="font-medium text-slate-600">
              {q || tag ? t("contacts.noResults") : t("contacts.empty")}
            </p>
            {!q && !tag && (
              <p className="mt-1 text-sm text-slate-400">{t("contacts.emptyHint")}</p>
            )}
          </div>
          {!q && !tag && (
            <div className="mt-2 flex gap-2">
              <Link
                to="/contacts/new"
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                {t("contacts.new")}
              </Link>
              <Link
                to="/import"
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {t("nav.import")}
              </Link>
            </div>
          )}
        </div>
      )}

      {items.length > 0 && (
        <>
          <ContactTable items={items} activeTag={tag} onFilterTag={setTagFilter} />
          <ContactCards items={items} activeTag={tag} onFilterTag={setTagFilter} />

          {pages > 1 && (
            <div className="mt-4 flex items-center justify-between text-sm">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-600 disabled:opacity-40"
              >
                {t("contacts.prev")}
              </button>
              <span className="text-slate-500">
                {t("contacts.pageInfo", { page, pages })}
              </span>
              <button
                type="button"
                disabled={page >= pages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-600 disabled:opacity-40"
              >
                {t("contacts.next")}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}