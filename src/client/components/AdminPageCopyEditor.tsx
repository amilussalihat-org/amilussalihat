import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  CheckCircle2,
  MousePointerClick,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Type,
  X,
} from "lucide-react";
import {
  type PageCopySettings,
  type PageId,
  sanitizePageCopySettings,
} from "../../shared/page-copy";
import {
  PAGE_COPY_CATALOG,
  type PageCopyCatalogEntry,
  type PageCopyEntryKind,
} from "../../shared/page-copy-catalog";
import { useApp } from "../context/AppContext";
import { apiFetch, clearClientApiCache } from "../lib/api";
import { clearHomeBootstrapCache } from "../lib/home-bootstrap";

type KindFilter = "all" | PageCopyEntryKind | "modified";

function isSecondaryStatusMessage(entry: PageCopyCatalogEntry): boolean {
  const bn = entry.bn.trim();
  const en = entry.en.trim();
  return (
    entry.kind !== "button" &&
    (/\.\.\.$/.test(bn) ||
      /যায়নি।$|ব্যর্থ।$|পড়ুন।$|সফলভাবে|হয়েছে\s*✓?$|failed\.$/i.test(bn) ||
      /Could not|Please enter|Failed to|Unable to/i.test(en))
  );
}

export function AdminPageCopyEditor() {
  const { lang, t, setPageCopy } = useApp();
  const [selectedPageId, setSelectedPageId] = useState<PageId>("home");
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [savedBaseline, setSavedBaseline] = useState<PageCopySettings>({});
  const [draft, setDraft] = useState<PageCopySettings>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const selectorPanelRef = useRef<HTMLElement | null>(null);
  const editorPanelRef = useRef<HTMLDivElement | null>(null);

  const loadFromServer = useCallback(async () => {
    setLoading(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ pageCopy: PageCopySettings }>(
        "/api/admin/site-settings/page-copy"
      );
      const clean = sanitizePageCopySettings(res.pageCopy);
      setSavedBaseline(clean);
      setDraft(clean);
      setPageCopy(clean);
    } catch (err) {
      setStatusMsg({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : t("পেইজ টেক্সট লোড করা যায়নি।", "Failed to load saved page texts."),
      });
    } finally {
      setLoading(false);
    }
  }, [setPageCopy, t]);

  useEffect(() => {
    void loadFromServer();
  }, [loadFromServer]);

  const activeSection = useMemo(
    () => PAGE_COPY_CATALOG.find((s) => s.id === selectedPageId) ?? PAGE_COPY_CATALOG[0],
    [selectedPageId]
  );

  const hasUnsavedChanges = useMemo(
    () => JSON.stringify(sanitizePageCopySettings(draft)) !== JSON.stringify(savedBaseline),
    [draft, savedBaseline]
  );

  const totalModifiedCount = useMemo(() => {
    let count = 0;
    for (const pageMap of Object.values(draft)) {
      if (pageMap) count += Object.keys(pageMap).length;
    }
    return count;
  }, [draft]);

  const isEntryModified = useCallback(
    (pageId: PageId, entry: PageCopyCatalogEntry): boolean => {
      const over = draft[pageId]?.[entry.key];
      if (!over) return false;
      const bnChanged = typeof over.bn === "string" && over.bn !== entry.bn;
      const enChanged = typeof over.en === "string" && over.en !== entry.en;
      return bnChanged || enChanged;
    },
    [draft]
  );

  const sortedAndFilteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...activeSection.entries].sort((a, b) => {
      const aSecondary = isSecondaryStatusMessage(a) ? 1 : 0;
      const bSecondary = isSecondaryStatusMessage(b) ? 1 : 0;
      return aSecondary - bSecondary;
    });

    return sorted.filter((entry) => {
      const mod = isEntryModified(activeSection.id, entry);
      if (kindFilter === "modified" && !mod) return false;
      if (kindFilter !== "all" && kindFilter !== "modified" && entry.kind !== kindFilter) {
        return false;
      }
      if (!q) return true;
      const over = draft[activeSection.id]?.[entry.key];
      return (
        entry.key.toLowerCase().includes(q) ||
        entry.bn.toLowerCase().includes(q) ||
        entry.en.toLowerCase().includes(q) ||
        (over?.bn ?? "").toLowerCase().includes(q) ||
        (over?.en ?? "").toLowerCase().includes(q)
      );
    });
  }, [activeSection, draft, isEntryModified, kindFilter, searchQuery]);

  function updateEntryField(
    pageId: PageId,
    entry: PageCopyCatalogEntry,
    field: "bn" | "en",
    rawValue: string
  ) {
    setStatusMsg(null);
    setDraft((prev) => {
      const next: PageCopySettings = { ...prev };
      const pageMap = { ...(next[pageId] ?? {}) };
      const current = { ...(pageMap[entry.key] ?? {}) };
      const defaultVal = field === "bn" ? entry.bn : entry.en;
      const normalized = rawValue;

      if (!normalized.trim() || normalized.trim() === defaultVal.trim()) {
        delete current[field];
      } else {
        current[field] = normalized;
      }

      if (!current.bn && !current.en) {
        delete pageMap[entry.key];
      } else {
        pageMap[entry.key] = current;
      }

      if (Object.keys(pageMap).length === 0) {
        delete next[pageId];
      } else {
        next[pageId] = pageMap;
      }
      return next;
    });
  }

  function resetSingleEntry(pageId: PageId, key: string) {
    setStatusMsg(null);
    setDraft((prev) => {
      const next: PageCopySettings = { ...prev };
      const pageMap = { ...(next[pageId] ?? {}) };
      delete pageMap[key];
      if (Object.keys(pageMap).length === 0) delete next[pageId];
      else next[pageId] = pageMap;
      return next;
    });
  }

  function resetWholePage(pageId: PageId) {
    const label = lang === "en" ? activeSection.titleEn : activeSection.titleBn;
    if (
      !window.confirm(
        t(
          `"${label}" পেইজের সকল কাস্টম পরিবর্তন মুছে ডিফল্ট টেক্সটে ফিরতে চান?`,
          `Reset all customized texts & buttons on "${label}" back to defaults?`
        )
      )
    ) {
      return;
    }
    setStatusMsg(null);
    setDraft((prev) => {
      const next = { ...prev };
      delete next[pageId];
      return next;
    });
  }

  async function handleSaveAll() {
    setSaving(true);
    setStatusMsg(null);
    try {
      const cleaned = sanitizePageCopySettings(draft);
      const res = await apiFetch<{ ok: boolean; pageCopy: PageCopySettings }>(
        "/api/admin/site-settings/page-copy",
        {
          method: "PUT",
          body: JSON.stringify({ pageCopy: cleaned }),
        }
      );
      const saved = sanitizePageCopySettings(res.pageCopy);
      setSavedBaseline(saved);
      setDraft(saved);
      setPageCopy(saved);
      clearClientApiCache();
      clearHomeBootstrapCache();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("amilus:page-copy-updated", { detail: saved }));
      }
      setStatusMsg({
        type: "success",
        text: t(
          "সব পেইজের টেক্সট ও বাটন সফলভাবে সংরক্ষিত ও লাইভ হয়েছে ✓",
          "All page texts & buttons saved and published live ✓"
        ),
      });
    } catch (err) {
      setStatusMsg({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : t("পরিবর্তন সংরক্ষণ করা যায়নি।", "Failed to save page copy changes."),
      });
    } finally {
      setSaving(false);
    }
  }

  const pageModifiedCount = Object.keys(draft[activeSection.id] ?? {}).length;

  return (
    <div className="min-w-0 space-y-6 overflow-x-hidden" data-testid="admin-page-copy-editor">
      {/* Top Info & Global Actions Banner */}
      <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-bengali text-lg sm:text-xl font-bold flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-emerald-700 dark:text-[#E0CEBA]" />
              <span>
                {t(
                  "পেইজ টেক্সট ও বাটন এডিটর (সব পেইজ)",
                  "Live Page Texts & Buttons Editor (All Pages)"
                )}
              </span>
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {t(
                "প্রতিটি পেইজের শিরোনাম, বিবরণ, বাটন ও ইনপুট লেবেল বাংলা ও ইংরেজিতে ম্যানুয়ালি এডিট করে সেভ করুন। সেভ করার সাথে সাথে ওয়েবসাইটে লাইভ আপডেট হবে।",
                "Manually customize headings, descriptions, button labels, and form placeholders in both Bengali & English for any page. Saved edits go live immediately."
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadFromServer()}
              disabled={loading || saving}
              className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>{t("রিফ্রেশ", "Reload")}</span>
            </button>
            <button
              type="button"
              data-testid="save-page-copy-btn"
              onClick={() => void handleSaveAll()}
              disabled={saving || loading}
              className="btn-cta inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              <span>
                {saving
                  ? t("সংরক্ষণ হচ্ছে...", "Saving...")
                  : t("সব পরিবর্তন সেভ করুন", "Save Page Copy")}
              </span>
              {totalModifiedCount > 0 && (
                <span className="rounded-full bg-black/15 px-1.5 py-0.5 text-[10px] font-bold">
                  {totalModifiedCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {(statusMsg || hasUnsavedChanges) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-soft)] pt-3">
            {statusMsg ? (
              <p
                data-testid="page-copy-status"
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  statusMsg.type === "error"
                    ? "text-rose-600 dark:text-[#E0CEBA]"
                    : "text-emerald-700 dark:text-[#E0CEBA]"
                }`}
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{statusMsg.text}</span>
              </p>
            ) : (
              <span />
            )}
            {hasUnsavedChanges && (
              <span className="rounded-full bg-amber-500/15 px-3 py-1 text-[11px] font-semibold text-amber-800 dark:bg-[#E0CEBA]/15 dark:text-[#E0CEBA]">
                {t(
                  "আনসেভড পরিবর্তন রয়েছে — উপরে বা নিচে ‘সব পরিবর্তন সেভ করুন’ চাপুন",
                  "Unsaved changes — click 'Save Page Copy' to publish"
                )}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Main Layout: Page Sidebar + Active Page Items */}
      <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Page Selector */}
        <aside ref={selectorPanelRef} className="min-w-0 lg:col-span-3 space-y-2 scroll-mt-24">
          <div className="min-w-0 overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-2.5 sm:p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 px-1 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              <span>
                {t("পেইজ নির্বাচন করুন", "Select Page")} ({PAGE_COPY_CATALOG.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  editorPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
                }
                className="lg:hidden rounded-lg bg-emerald-700/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-white/10 dark:text-[#E0CEBA] cursor-pointer"
              >
                {t("এডিটে যান ↓", "Jump to Fields ↓")}
              </button>
            </div>
            <div className="grid min-w-0 grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-1.5">
              {PAGE_COPY_CATALOG.map((sec) => {
                const modCount = Object.keys(draft[sec.id] ?? {}).length;
                const active = sec.id === activeSection.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    data-testid={`page-copy-nav-${sec.id}`}
                    onClick={() => {
                      setSelectedPageId(sec.id);
                      setSearchQuery("");
                      if (typeof window !== "undefined" && window.innerWidth < 1024) {
                        requestAnimationFrame(() => {
                          editorPanelRef.current?.scrollIntoView({
                            behavior: "smooth",
                            block: "start",
                          });
                        });
                      }
                    }}
                    className={`flex w-full min-w-0 items-center justify-between gap-1.5 overflow-hidden rounded-xl px-2.5 py-2 sm:px-3 text-left text-[11px] sm:text-xs font-semibold transition-all cursor-pointer ${
                      active
                        ? "btn-logo shadow-xs"
                        : "hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-soft)]/50 lg:border-transparent"
                    }`}
                  >
                    <span className="min-w-0 flex-1 font-bengali truncate">
                      {lang === "en" ? sec.titleEn : sec.titleBn}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        modCount > 0
                          ? active
                            ? "bg-white/25 text-white"
                            : "bg-amber-500/20 text-amber-800 dark:bg-[#E0CEBA]/20 dark:text-[#E0CEBA]"
                          : active
                            ? "bg-white/15 text-white/90"
                            : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {modCount > 0 ? `${modCount}/${sec.entries.length}` : sec.entries.length}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Right: Editable Controls for Selected Page */}
        <div
          ref={editorPanelRef}
          id="page-copy-editor-panel"
          className="min-w-0 lg:col-span-9 space-y-4 scroll-mt-24"
        >
          {/* Active Page Filter + Search Header */}
          <div className="min-w-0 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-bengali text-lg font-bold text-[var(--text-primary)]">
                    {lang === "en" ? activeSection.titleEn : activeSection.titleBn}
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      selectorPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
                    }
                    className="lg:hidden inline-flex items-center gap-1 rounded-lg border border-[var(--border-soft)] px-2 py-1 text-[10px] font-semibold text-[var(--text-secondary)] cursor-pointer shrink-0"
                  >
                    <ArrowUp className="h-3 w-3" />
                    <span>{t("পেইজ বদল", "Change Page")}</span>
                  </button>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  {lang === "en" ? activeSection.descEn : activeSection.descBn}
                </p>
              </div>
              {pageModifiedCount > 0 && (
                <button
                  type="button"
                  onClick={() => resetWholePage(activeSection.id)}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/5 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-500/15 dark:border-[#E0CEBA]/30 dark:text-[#E0CEBA] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{t("এই পেইজ রিসেট", "Reset This Page")}</span>
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "all", bn: "সকল", en: "All" },
                    { id: "button", bn: "বাটন ও লিঙ্ক", en: "Buttons & Links" },
                    { id: "text", bn: "টেক্সট ও শিরোনাম", en: "Headings & Texts" },
                    { id: "input", bn: "লেবেল ও প্লেসহোল্ডার", en: "Inputs & Labels" },
                    { id: "modified", bn: "সংশোধিত", en: "Modified" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    data-testid={`page-copy-filter-${f.id}`}
                    onClick={() => setKindFilter(f.id)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                      kindFilter === f.id ? "btn-logo" : "btn-logo-outline"
                    }`}
                  >
                    {t(f.bn, f.en)}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t("বাটন বা টেক্সট খুঁজুন...", "Filter buttons or text...")}
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] py-1.5 pl-8 pr-7 text-xs"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear filter"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Entry Cards List */}
          {loading ? (
            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-10 text-center text-sm text-[var(--text-secondary)]">
              {t("সকল পেইজের তথ্য লোড হচ্ছে...", "Loading page copy settings...")}
            </div>
          ) : sortedAndFilteredEntries.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-10 text-center text-sm text-[var(--text-secondary)]">
              {t(
                "এই ফিল্টারে কোনো টেক্সট বা বাটন পাওয়া যায়নি।",
                "No matching page texts or buttons found for this filter."
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {sortedAndFilteredEntries.map((entry) => {
                const over = draft[activeSection.id]?.[entry.key];
                const effectiveBn = over?.bn ?? entry.bn;
                const effectiveEn = over?.en ?? entry.en;
                const modified = isEntryModified(activeSection.id, entry);
                const isLong = Math.max(entry.bn.length, entry.en.length) > 68;

                return (
                  <div
                    key={entry.key}
                    className={`rounded-2xl border p-4 space-y-3 transition-colors ${
                      modified
                        ? "border-amber-500/50 bg-amber-500/[0.04] dark:border-[#E0CEBA]/45 dark:bg-[#E0CEBA]/[0.05]"
                        : "border-[var(--border-soft)] bg-[var(--bg-surface)]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {entry.kind === "button" ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-700/12 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-white/10 dark:text-[#E0CEBA]">
                            <MousePointerClick className="h-3 w-3" />
                            {t("বাটন / লিঙ্ক", "Button / Link")}
                          </span>
                        ) : entry.kind === "input" ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-sky-600/12 px-2.5 py-0.5 text-[10px] font-bold text-sky-800 dark:bg-white/10 dark:text-[#E0CEBA]">
                            <Type className="h-3 w-3" />
                            {t("লেবেল / ইনপুট", "Label / Input")}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-900 dark:bg-white/10 dark:text-[#E0CEBA]">
                            <Type className="h-3 w-3" />
                            {t("টেক্সট / শিরোনাম", "Text / Heading")}
                          </span>
                        )}

                        {modified && (
                          <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-bold text-white dark:bg-[#E0CEBA] dark:text-[#23262B]">
                            {t("সংশোধিত", "Edited")}
                          </span>
                        )}

                        {entry.key !== entry.bn && entry.key !== entry.en && (
                          <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                            #{entry.key}
                          </span>
                        )}
                      </div>

                      {modified && (
                        <button
                          type="button"
                          onClick={() => resetSingleEntry(activeSection.id, entry.key)}
                          title={t("ডিফল্টে ফিরিয়ে আনুন", "Revert to default")}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>{t("রিসেট", "Reset")}</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                          বাংলা (Bengali)
                        </label>
                        {isLong ? (
                          <textarea
                            rows={2}
                            value={effectiveBn}
                            onChange={(e) =>
                              updateEntryField(activeSection.id, entry, "bn", e.target.value)
                            }
                            className="font-bengali w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-emerald-600 focus:outline-none"
                          />
                        ) : (
                          <input
                            type="text"
                            value={effectiveBn}
                            onChange={(e) =>
                              updateEntryField(activeSection.id, entry, "bn", e.target.value)
                            }
                            className="font-bengali w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-emerald-600 focus:outline-none"
                          />
                        )}
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                          English
                        </label>
                        {isLong ? (
                          <textarea
                            rows={2}
                            value={effectiveEn}
                            onChange={(e) =>
                              updateEntryField(activeSection.id, entry, "en", e.target.value)
                            }
                            className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-emerald-600 focus:outline-none"
                          />
                        ) : (
                          <input
                            type="text"
                            value={effectiveEn}
                            onChange={(e) =>
                              updateEntryField(activeSection.id, entry, "en", e.target.value)
                            }
                            className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-emerald-600 focus:outline-none"
                          />
                        )}
                      </div>
                    </div>

                    {modified && (
                      <div className="text-[11px] text-[var(--text-secondary)] border-t border-[var(--border-soft)]/60 pt-2">
                        <span className="font-semibold">{t("ডিফল্ট:", "Default:")}</span>{" "}
                        {entry.bn} {entry.en && entry.en !== entry.bn ? `• ${entry.en}` : ""}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Bottom Save Bar for Convenience */}
          {!loading && sortedAndFilteredEntries.length > 6 && (
            <div className="sticky bottom-16 lg:bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-700/25 bg-[var(--bg-surface)]/95 backdrop-blur-md px-4 py-3 shadow-lg dark:border-[#E0CEBA]/30">
              <div className="text-xs text-[var(--text-secondary)]">
                {t("দেখানো হচ্ছে:", "Showing:")}{" "}
                <strong>{sortedAndFilteredEntries.length}</strong> /{" "}
                {activeSection.entries.length}
                {hasUnsavedChanges && (
                  <span className="ml-2 font-semibold text-amber-700 dark:text-[#E0CEBA]">
                    • {t("আনসেভড পরিবর্তন", "Unsaved edits")}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => void handleSaveAll()}
                disabled={saving}
                className="btn-cta inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                <span>
                  {saving
                    ? t("সংরক্ষণ হচ্ছে...", "Saving...")
                    : t("সব পরিবর্তন সেভ করুন", "Save Page Copy")}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
