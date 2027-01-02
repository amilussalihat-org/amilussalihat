import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Globe,
  LayoutGrid,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from "lucide-react";
import type { CustomPage, CustomPageNavItem } from "../../shared/types";
import { ensureEditorHtml, stripHtmlToText } from "../../shared/post-html";
import { useApp } from "../context/AppContext";
import { apiFetch, clearClientApiCache } from "../lib/api";
import { RichTextEditor } from "./RichTextEditor";

interface PageFormState {
  id: number | null;
  slug: string;
  title_bn: string;
  title_en: string;
  content_bn: string;
  content_en: string;
  meta_description_bn: string;
  meta_description_en: string;
  is_published: boolean;
  show_in_header: boolean;
  show_in_footer: boolean;
  sort_order: number;
}

const EMPTY_FORM: PageFormState = {
  id: null,
  slug: "",
  title_bn: "",
  title_en: "",
  content_bn: "",
  content_en: "",
  meta_description_bn: "",
  meta_description_en: "",
  is_published: true,
  show_in_header: false,
  show_in_footer: true,
  sort_order: 50,
};

function slugifyTitle(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]+/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function toNavPages(list: CustomPage[]): CustomPageNavItem[] {
  return list
    .filter((p) => Number(p.is_published) === 1 && (Number(p.show_in_header) === 1 || Number(p.show_in_footer) === 1))
    .slice()
    .sort((a, b) => Number(a.sort_order) - Number(b.sort_order) || Number(a.id) - Number(b.id))
    .map((p) => ({
      id: p.id,
      slug: p.slug,
      title_bn: p.title_bn,
      title_en: p.title_en,
      show_in_header: p.show_in_header,
      show_in_footer: p.show_in_footer,
      sort_order: p.sort_order,
    }));
}

export function AdminPagesManager({ initialEditId }: { initialEditId?: number | null }) {
  const { t, setNavPages } = useApp();
  const [pages, setPages] = useState<CustomPage[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [form, setForm] = useState<PageFormState>(EMPTY_FORM);
  const [slugTouched, setSlugTouched] = useState(false);
  const [activeLangTab, setActiveLangTab] = useState<"bn" | "en">("bn");
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editorSession, setEditorSession] = useState(0);

  const syncGlobalNav = useCallback(
    (nextPages: CustomPage[]) => {
      clearClientApiCache();
      const navItems = toNavPages(nextPages);
      setNavPages(navItems);
      window.dispatchEvent(new CustomEvent("amilus:nav-pages-updated", { detail: navItems }));
    },
    [setNavPages]
  );

  const startEditPage = useCallback((page: CustomPage) => {
    setForm({
      id: page.id,
      slug: page.slug,
      title_bn: page.title_bn,
      title_en: page.title_en,
      content_bn: ensureEditorHtml(page.content_bn || ""),
      content_en: ensureEditorHtml(page.content_en || ""),
      meta_description_bn: page.meta_description_bn || "",
      meta_description_en: page.meta_description_en || "",
      is_published: Number(page.is_published) === 1,
      show_in_header: Number(page.show_in_header) === 1,
      show_in_footer: Number(page.show_in_footer) === 1,
      sort_order: Number(page.sort_order ?? 50),
    });
    setSlugTouched(true);
    setError(null);
    setFeedback(null);
    setEditorSession((n) => n + 1);
  }, []);

  const resetToNew = useCallback(() => {
    setForm(EMPTY_FORM);
    setSlugTouched(false);
    setActiveLangTab("bn");
    setError(null);
    setFeedback(null);
    setEditorSession((n) => n + 1);
  }, []);

  const loadPages = useCallback(
    async (selectEditId?: number | null) => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch<{ pages: CustomPage[] }>("/api/admin/pages");
        const list = Array.isArray(res.pages) ? res.pages : [];
        setPages(list);
        syncGlobalNav(list);
        if (selectEditId) {
          const match = list.find((p) => Number(p.id) === Number(selectEditId));
          if (match) startEditPage(match);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : t("পেইজ তালিকা লোড করা যায়নি।", "Failed to load pages."));
      } finally {
        setLoading(false);
      }
    },
    [startEditPage, syncGlobalNav, t]
  );

  useEffect(() => {
    void loadPages(initialEditId);
  }, [initialEditId, loadPages]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    if (form.title_bn.trim().length < 2 && form.title_en.trim().length < 2) {
      setError(t("পেইজের শিরোনাম দিন।", "Please enter a page title."));
      return;
    }

    const hasBn = stripHtmlToText(form.content_bn).length >= 2;
    const hasEn = stripHtmlToText(form.content_en).length >= 2;
    if (!hasBn && !hasEn) {
      setError(t("পেইজের মূল রিচ টেক্সট কনটেন্ট লিখুন।", "Please add rich-text page content."));
      return;
    }

    setSaving(true);
    try {
      const payload = {
        slug: form.slug.trim(),
        title_bn: form.title_bn.trim(),
        title_en: form.title_en.trim(),
        content_bn: form.content_bn,
        content_en: form.content_en,
        meta_description_bn: form.meta_description_bn.trim(),
        meta_description_en: form.meta_description_en.trim(),
        is_published: form.is_published,
        show_in_header: form.show_in_header,
        show_in_footer: form.show_in_footer,
        sort_order: Number(form.sort_order) || 50,
      };

      const isEdit = Boolean(form.id);
      const res = await apiFetch<{ page: CustomPage }>(
        isEdit ? `/api/admin/pages/${form.id}` : "/api/admin/pages",
        {
          method: isEdit ? "PUT" : "POST",
          body: JSON.stringify(payload),
        }
      );

      const saved = res.page;
      setPages((prev) => {
        const next = isEdit
          ? prev.map((p) => (p.id === saved.id ? saved : p))
          : [saved, ...prev];
        syncGlobalNav(next);
        return next;
      });
      startEditPage(saved);
      setFeedback(
        isEdit
          ? t(`পেইজ "/p/${saved.slug}" আপডেট ও সেভ হয়েছে ✓`, `Page "/p/${saved.slug}" updated ✓`)
          : t(`নতুন পেইজ "/p/${saved.slug}" তৈরি ও সেভ হয়েছে ✓`, `Page "/p/${saved.slug}" created ✓`)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t("পেইজ সেভ করা যায়নি।", "Failed to save page."));
    } finally {
      setSaving(false);
    }
  }

  async function handleTogglePublish(page: CustomPage) {
    setBusyId(page.id);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{ page: CustomPage }>(`/api/admin/pages/${page.id}/publish`, {
        method: "PATCH",
        body: JSON.stringify({ is_published: Number(page.is_published) !== 1 }),
      });
      const updated = res.page;
      setPages((prev) => {
        const next = prev.map((p) => (p.id === updated.id ? updated : p));
        syncGlobalNav(next);
        return next;
      });
      if (form.id === updated.id) {
        setForm((prev) => ({ ...prev, is_published: Number(updated.is_published) === 1 }));
      }
      setFeedback(
        Number(updated.is_published) === 1
          ? t(`"${updated.title_bn}" প্রকাশিত হয়েছে`, `Published "${updated.title_bn}"`)
          : t(`"${updated.title_bn}" খসড়ায় নেওয়া হয়েছে`, `Moved "${updated.title_bn}" to draft`)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t("স্ট্যাটাস পরিবর্তন করা যায়নি।", "Failed to update status."));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(page: CustomPage) {
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        t(
          `"${page.title_bn}" (/p/${page.slug}) পেইজটি স্থায়ীভাবে মুছে ফেলতে চান?`,
          `Permanently delete page "${page.title_en || page.title_bn}" (/p/${page.slug})?`
        )
      )
    ) {
      return;
    }

    setBusyId(page.id);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch<{ ok: boolean; id: number }>(`/api/admin/pages/${page.id}`, {
        method: "DELETE",
      });
      setPages((prev) => {
        const next = prev.filter((p) => p.id !== page.id);
        syncGlobalNav(next);
        return next;
      });
      if (form.id === page.id) {
        resetToNew();
      }
      setFeedback(t(`"/p/${page.slug}" মুছে ফেলা হয়েছে।`, `Deleted "/p/${page.slug}".`));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("পেইজ মুছে ফেলা যায়নি।", "Failed to delete page."));
    } finally {
      setBusyId(null);
    }
  }

  function handleCopyPath(slug: string) {
    const url = `${window.location.origin}/p/${slug}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedSlug(slug);
    window.setTimeout(() => setCopiedSlug((cur) => (cur === slug ? null : cur)), 2000);
  }

  const enContentPresent = stripHtmlToText(form.content_en).length > 0;
  const bnContentPresent = stripHtmlToText(form.content_bn).length > 0;

  return (
    <div className="space-y-6" data-testid="admin-pages-manager">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-5">
        <div className="space-y-1">
          <h2 className="font-bengali flex items-center gap-2 text-lg font-bold text-[var(--text-primary)]">
            <LayoutGrid className="h-5 w-5 text-emerald-700 dark:text-[#E0CEBA]" />
            <span>{t("কাস্টম পেইজ এডিটর (Rich Text CMS)", "Custom Pages Manager (Rich Text CMS)")}</span>
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            {t(
              "এখান থেকে আমাদের পরিচয়, নীতিমালা, গাইড, প্রোগ্রাম বা যেকোনো কাস্টম পেইজ (/p/slug) রিচ টেক্সট ফরম্যাটে (কলাম, টেবিল, বক্স, আয়াত কার্ড, লিংক, ইউটিউব) তৈরি ও হেডার/ফুটারে যুক্ত করুন।",
              "Create or edit standalone rich-text pages (/p/slug) with multi-column cards, tables, nested rows, Ayah boxes, Cloudinary images & YouTube embeds, and pin them to Header or Footer."
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadPages()}
            className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>{t("রিফ্রেশ", "Refresh")}</span>
          </button>
          <button
            type="button"
            onClick={resetToNew}
            data-testid="admin-pages-new-btn"
            className="btn-logo inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t("নতুন পেইজ", "New Page")}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}
      {feedback && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-600/35 bg-emerald-600/10 px-4 py-3 text-xs font-semibold text-emerald-800 dark:text-[#E0CEBA]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Saved Pages List */}
        <div className="xl:col-span-4 space-y-3">
          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-2.5">
              <span className="font-bengali text-sm font-bold text-[var(--text-primary)]">
                {t("সংরক্ষিত পেইজসমূহ", "Saved Pages")} ({pages.length})
              </span>
              <span className="text-[11px] text-[var(--text-secondary)]">
                /p/:slug
              </span>
            </div>

            {loading ? (
              <p className="py-8 text-center text-xs text-[var(--text-secondary)]">
                {t("পেইজ লোড হচ্ছে...", "Loading pages...")}
              </p>
            ) : pages.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-soft)] p-6 text-center space-y-1.5">
                <FileText className="mx-auto h-6 w-6 text-[var(--text-secondary)] opacity-60" />
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  {t("এখনো কোনো কাস্টম পেইজ তৈরি হয়নি", "No custom pages created yet")}
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {t(
                    "ডানের এডিটর থেকে প্রথম রিচ টেক্সট পেইজ তৈরি করুন।",
                    "Use the form to publish your first rich-text page."
                  )}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[680px] overflow-y-auto pr-0.5">
                {pages.map((page) => {
                  const isSelected = form.id === page.id;
                  const isPub = Number(page.is_published) === 1;
                  return (
                    <div
                      key={page.id}
                      data-testid={`admin-page-row-${page.slug}`}
                      className={`rounded-xl border p-3 transition-all ${
                        isSelected
                          ? "border-emerald-700 bg-emerald-700/8 dark:border-[#E0CEBA] dark:bg-white/10"
                          : "border-[var(--border-soft)] bg-[var(--bg-canvas)]/70"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                isPub
                                  ? "bg-emerald-700/15 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200"
                                  : "bg-amber-500/15 text-amber-800 dark:bg-amber-400/15 dark:text-amber-200"
                              }`}
                            >
                              {isPub ? t("প্রকাশিত", "Live") : t("খসড়া", "Draft")}
                            </span>
                            {Number(page.show_in_header) === 1 && (
                              <span className="rounded-full bg-black/5 px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] dark:bg-white/10">
                                {t("হেডার", "Header")}
                              </span>
                            )}
                            {Number(page.show_in_footer) === 1 && (
                              <span className="rounded-full bg-black/5 px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] dark:bg-white/10">
                                {t("ফুটার", "Footer")}
                              </span>
                            )}
                          </div>
                          <h3 className="mt-1.5 truncate font-bengali text-sm font-bold text-[var(--text-primary)]">
                            {page.title_bn || page.title_en}
                          </h3>
                          {page.title_en && page.title_en !== page.title_bn && (
                            <p className="truncate text-[11px] text-[var(--text-secondary)]">
                              {page.title_en}
                            </p>
                          )}
                          <p className="mt-0.5 truncate font-mono text-[11px] text-emerald-800 dark:text-[#E0CEBA]">
                            /p/{page.slug}
                          </p>
                        </div>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[var(--border-soft)] pt-2">
                        <button
                          type="button"
                          onClick={() => startEditPage(page)}
                          data-testid={`admin-page-edit-${page.slug}`}
                          className="btn-logo-outline inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>{t("সম্পাদনা", "Edit")}</span>
                        </button>
                        <Link
                          to={`/p/${page.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-logo-outline inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold"
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>{t("দেখুন", "View")}</span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleCopyPath(page.slug)}
                          title={t("লিঙ্ক কপি", "Copy URL")}
                          className="btn-logo-outline inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold cursor-pointer"
                        >
                          <Copy className="h-3 w-3" />
                          <span>{copiedSlug === page.slug ? t("কপি ✓", "Copied ✓") : t("লিঙ্ক", "Link")}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === page.id}
                          onClick={() => void handleTogglePublish(page)}
                          title={isPub ? t("খসড়ায় নিন", "Unpublish") : t("প্রকাশ করুন", "Publish")}
                          className="btn-logo-outline inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold cursor-pointer"
                        >
                          {isPub ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === page.id}
                          onClick={() => void handleDelete(page)}
                          title={t("মুছুন", "Delete")}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-500/10 dark:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Rich Text Page Form */}
        <form
          onSubmit={handleSave}
          className="xl:col-span-8 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-5 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-soft)] pb-3">
            <div>
              <h3 className="font-bengali text-base font-bold text-[var(--text-primary)]">
                {form.id
                  ? t(`পেইজ সম্পাদনা: ${form.title_bn || form.slug}`, `Editing Page: ${form.title_en || form.slug}`)
                  : t("নতুন রিচ টেক্সট পেইজ তৈরি করুন", "Create New Rich Text Page")}
              </h3>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {t(
                  "পোস্ট এডিটরের মতোই আন্ডারলাইন, কলাম, নেস্টেড বক্স, টেবিল, আয়াত কার্ড ও HTML সোর্স এডিট করা যাবে।",
                  "Supports underline, columns, nested rows, tables, Quran Ayah cards, Preview & HTML source editing."
                )}
              </p>
            </div>
            {form.slug.trim() && (
              <Link
                to={`/p/${form.slug.trim().toLowerCase()}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700/30 bg-emerald-700/8 px-3 py-1.5 font-mono text-xs font-semibold text-emerald-900 dark:border-[#E0CEBA]/35 dark:bg-white/10 dark:text-[#E0CEBA]"
              >
                <Globe className="h-3.5 w-3.5" />
                <span>/p/{form.slug.trim().toLowerCase()}</span>
                <ExternalLink className="h-3 w-3" />
              </Link>
            )}
          </div>

          {/* Titles & Slug */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-bengali text-xs font-semibold text-[var(--text-secondary)]">
                {t("বাংলা শিরোনাম *", "Bengali Title *")}
              </label>
              <input
                type="text"
                value={form.title_bn}
                data-testid="admin-page-title-bn"
                onChange={(e) => setForm((prev) => ({ ...prev, title_bn: e.target.value }))}
                placeholder={t("যেমন: আমাদের পরিচয় ও লক্ষ্য", "e.g. আমাদের পরিচয়")}
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm font-medium outline-none focus:border-emerald-700 dark:focus:border-[#E0CEBA]"
              />
            </div>

            <div>
              <label className="mb-1 block font-bengali text-xs font-semibold text-[var(--text-secondary)]">
                {t("ইংরেজি শিরোনাম (EN Mode-এ দেখানো হবে)", "English Title (shown in EN Mode)")}
              </label>
              <input
                type="text"
                value={form.title_en}
                data-testid="admin-page-title-en"
                onChange={(e) => {
                  const nextTitleEn = e.target.value;
                  setForm((prev) => ({
                    ...prev,
                    title_en: nextTitleEn,
                    slug: !prev.id && !slugTouched ? slugifyTitle(nextTitleEn) : prev.slug,
                  }));
                }}
                placeholder="e.g. About Amilus Salihat"
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm font-medium outline-none focus:border-emerald-700 dark:focus:border-[#E0CEBA]"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block font-bengali text-xs font-semibold text-[var(--text-secondary)]">
                {t("URL স্লাগ (ইংরেজি অক্ষর ও হাইফেন, যেমন: about-us)", "URL Slug (e.g. about-us)")}
              </label>
              <div className="flex items-center overflow-hidden rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] focus-within:border-emerald-700 dark:focus-within:border-[#E0CEBA]">
                <span className="border-r border-[var(--border-soft)] bg-black/[0.03] px-3 py-2.5 font-mono text-xs text-[var(--text-secondary)] dark:bg-white/[0.04]">
                  /p/
                </span>
                <input
                  type="text"
                  value={form.slug}
                  data-testid="admin-page-slug"
                  onChange={(e) => {
                    setSlugTouched(true);
                    setForm((prev) => ({
                      ...prev,
                      slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""),
                    }));
                  }}
                  placeholder="about-us"
                  className="w-full bg-transparent px-3 py-2.5 font-mono text-xs outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block font-bengali text-xs font-semibold text-[var(--text-secondary)]">
                {t("মেনু ক্রম (Sort Order)", "Menu Sort Order")}
              </label>
              <input
                type="number"
                min={0}
                max={9999}
                value={form.sort_order}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, sort_order: Number(e.target.value) || 0 }))
                }
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm outline-none focus:border-emerald-700 dark:focus:border-[#E0CEBA]"
              />
            </div>
          </div>

          {/* Rich Text Language Switcher */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-1">
                <button
                  type="button"
                  data-testid="admin-page-tab-bn"
                  onClick={() => setActiveLangTab("bn")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    activeLangTab === "bn"
                      ? "btn-logo"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {t("বাংলা মূল লেখা (BN)", "Bengali Content (BN)")}{" "}
                  {bnContentPresent ? "✓" : ""}
                </button>
                <button
                  type="button"
                  data-testid="admin-page-tab-en"
                  onClick={() => setActiveLangTab("en")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    activeLangTab === "en"
                      ? "btn-logo"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {t("ইংরেজি লেখা (EN)", "English Content (EN)")}{" "}
                  {enContentPresent ? "✓" : ""}
                </button>
              </div>
              <span className="text-[11px] text-[var(--text-secondary)]">
                {t(
                  "ইংরেজি ফাঁকা রাখলেও সাইটে EN মোডে স্বয়ংক্রিয় অনুবাদ কাজ করবে।",
                  "If English content is omitted, auto-translation still works on EN view."
                )}
              </span>
            </div>

            {activeLangTab === "bn" ? (
              <div key={`bn-${form.id ?? "new"}-${editorSession}`}>
                <label className="mb-1.5 block font-bengali text-xs font-semibold text-[var(--text-secondary)]">
                  {t("বাংলা পেইজ কনটেন্ট (Rich Text ও HTML কোড এডিটর) *", "Bengali Rich Text Content *")}
                </label>
                <RichTextEditor
                  value={form.content_bn}
                  onChange={(nextHtml) => setForm((prev) => ({ ...prev, content_bn: nextHtml }))}
                  editorKey={`custom-page-bn-${form.id ?? "new"}-${editorSession}`}
                  placeholder={t(
                    "এখানে পেইজের বিস্তারিত লিখুন... উপরের 'রিচ ব্লক' বাটন দিয়ে কলাম, টেবিল, নেস্টেড বক্স বা আয়াত কার্ড যোগ করতে পারেন।",
                    "Write page content... Use the 'Rich Blocks' menu above to add columns, tables, nested rows, or Ayah cards."
                  )}
                />
              </div>
            ) : (
              <div key={`en-${form.id ?? "new"}-${editorSession}`}>
                <label className="mb-1.5 block font-bengali text-xs font-semibold text-[var(--text-secondary)]">
                  {t("ইংরেজি পেইজ কনটেন্ট (Rich Text ও HTML কোড এডিটর)", "English Rich Text Content")}
                </label>
                <RichTextEditor
                  value={form.content_en}
                  onChange={(nextHtml) => setForm((prev) => ({ ...prev, content_en: nextHtml }))}
                  editorKey={`custom-page-en-${form.id ?? "new"}-${editorSession}`}
                  placeholder="Write English rich-text content... Supports columns, tables, callouts, links, images & videos."
                />
              </div>
            )}
          </div>

          {/* SEO Meta Descriptions */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-bengali text-xs font-semibold text-[var(--text-secondary)]">
                {t("SEO মেটা বিবরণ (বাংলা)", "SEO Meta Description (BN)")}
              </label>
              <textarea
                rows={2}
                value={form.meta_description_bn}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, meta_description_bn: e.target.value }))
                }
                placeholder={t("সার্চ ইঞ্জিন ও শেয়ারিং প্রিভিউয়ের জন্য সংক্ষিপ্ত সারসংক্ষেপ...", "Short summary for search engines...")}
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs outline-none focus:border-emerald-700 dark:focus:border-[#E0CEBA]"
              />
            </div>

            <div>
              <label className="mb-1 block font-bengali text-xs font-semibold text-[var(--text-secondary)]">
                {t("SEO মেটা বিবরণ (ইংরেজি)", "SEO Meta Description (EN)")}
              </label>
              <textarea
                rows={2}
                value={form.meta_description_en}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, meta_description_en: e.target.value }))
                }
                placeholder="Short summary for English SEO & social cards..."
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs outline-none focus:border-emerald-700 dark:focus:border-[#E0CEBA]"
              />
            </div>
          </div>

          {/* Visibility & Navigation Toggles */}
          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/70 px-4 py-3 text-xs">
            <label className="inline-flex items-center gap-2 font-semibold text-[var(--text-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_published}
                onChange={(e) => setForm((prev) => ({ ...prev, is_published: e.target.checked }))}
                className="h-4 w-4 accent-emerald-700"
              />
              <span>{t("পাবলিশ করুন (Live)", "Publish Page (Live)")}</span>
            </label>

            <label className="inline-flex items-center gap-2 font-medium text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={form.show_in_header}
                onChange={(e) => setForm((prev) => ({ ...prev, show_in_header: e.target.checked }))}
                className="h-4 w-4 accent-emerald-700"
              />
              <span>{t("হেডার মেনুতে দেখান", "Show in Header Menu")}</span>
            </label>

            <label className="inline-flex items-center gap-2 font-medium text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={form.show_in_footer}
                onChange={(e) => setForm((prev) => ({ ...prev, show_in_footer: e.target.checked }))}
                className="h-4 w-4 accent-emerald-700"
              />
              <span>{t("ফুটারে দেখান", "Show in Footer")}</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            {form.id && (
              <button
                type="button"
                onClick={resetToNew}
                className="btn-logo-outline rounded-xl px-4 py-2.5 text-xs font-semibold cursor-pointer"
              >
                {t("বাতিল / নতুন তৈরি", "Cancel Edit")}
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              data-testid="admin-page-save-btn"
              className="btn-logo inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold disabled:opacity-60 cursor-pointer"
            >
              <Save className="h-4 w-4" />
              <span>
                {saving
                  ? t("সংরক্ষণ হচ্ছে...", "Saving...")
                  : form.id
                  ? t("পেইজ আপডেট সেভ করুন", "Update Page")
                  : t("পেইজ তৈরি ও সেভ করুন", "Create & Save Page")}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
