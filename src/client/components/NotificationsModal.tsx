import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  Bell,
  BookOpen,
  CheckCheck,
  Clock,
  Compass,
  FileText,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import type { NotificationsFeedResponse, SiteNotificationItem } from "../../shared/types";
import { bengaliDigitsToAscii, toBengaliDigits } from "../../shared/transliteration";
import { useApp, usePageCopy } from "../context/AppContext";
import {
  instantTranslateBnToEnCached,
  instantTranslateDelimitedBnToEnCached,
  useTranslationVersion,
} from "../lib/translate-runtime";

function localizeDigits(value: string | number, lang: "bn" | "en"): string {
  const raw = String(value);
  return lang === "en" ? bengaliDigitsToAscii(raw) : toBengaliDigits(raw);
}

type NotificationFilter = "all" | "posts" | "ayahs";

const BN_MONTHS_SHORT = [
  "জানু",
  "ফেব",
  "মার্চ",
  "এপ্রি",
  "মে",
  "জুন",
  "জুলা",
  "আগ",
  "সেপ্টে",
  "অক্টো",
  "নভে",
  "ডিসে",
] as const;

const EN_MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function formatRelativeOrDate(iso: string, lang: "bn" | "en"): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts) || ts <= 0) {
    return lang === "bn" ? "সম্প্রতি" : "Recently";
  }

  const diffMs = Math.max(0, Date.now() - ts);
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) {
    return lang === "bn" ? "এইমাত্র" : "Just now";
  }
  if (diffMin < 60) {
    return lang === "bn" ? `${localizeDigits(diffMin, "bn")} মিনিট আগে` : `${diffMin}m ago`;
  }
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    return lang === "bn" ? `${localizeDigits(diffHours, "bn")} ঘণ্টা আগে` : `${diffHours}h ago`;
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays <= 14) {
    return lang === "bn" ? `${localizeDigits(diffDays, "bn")} দিন আগে` : `${diffDays}d ago`;
  }

  const d = new Date(ts);
  const day = d.getDate();
  const monthIdx = d.getMonth();
  const year = d.getFullYear();
  if (lang === "bn") {
    return `${localizeDigits(day, "bn")} ${BN_MONTHS_SHORT[monthIdx] ?? ""} ${localizeDigits(year, "bn")}`;
  }
  return `${EN_MONTHS_SHORT[monthIdx] ?? ""} ${day}, ${year}`;
}

function formatSyncTime(iso: string | undefined, lang: "bn" | "en"): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) {
    return lang === "bn" ? "এখনই" : "Now";
  }
  try {
    const formatted = new Intl.DateTimeFormat("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(date);
    return localizeDigits(formatted, lang);
  } catch {
    return lang === "bn" ? "এখনই" : "Now";
  }
}

export function NotificationsModal({
  open,
  onClose,
  data,
  loading,
  syncing,
  error,
  readIds,
  onSync,
  onMarkRead,
  onMarkAllRead,
}: {
  open: boolean;
  onClose: () => void;
  data: NotificationsFeedResponse | null;
  loading: boolean;
  syncing: boolean;
  error: string | null;
  readIds: Set<string>;
  onSync: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
}) {
  useTranslationVersion();
  const { lang } = useApp();
  const t = usePageCopy("modals");
  const [filter, setFilter] = useState<NotificationFilter>("all");

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const items = data?.items ?? [];
  const unreadCount = useMemo(
    () => items.filter((item) => !readIds.has(item.id)).length,
    [items, readIds]
  );

  const filteredItems = useMemo(() => {
    if (filter === "posts") return items.filter((i) => i.kind === "post");
    if (filter === "ayahs") return items.filter((i) => i.kind === "ayah");
    return items;
  }, [items, filter]);

  if (!open) return null;

  const counts = data?.counts ?? {
    all: items.length,
    posts: items.filter((i) => i.kind === "post").length,
    ayahs: items.filter((i) => i.kind === "ayah").length,
  };

  function renderActionLabel(item: SiteNotificationItem): { label: string; isWarm: boolean } {
    if (item.kind === "ayah") {
      if (item.action === "edit") {
        return { label: t("অনুবাদ এডিট", "Translation Edited"), isWarm: true };
      }
      return { label: t("নতুন অনুবাদ", "New Translation"), isWarm: false };
    }
    if (item.action === "activity") {
      return { label: t("কার্যক্রম আপডেট", "Welfare Update"), isWarm: false };
    }
    if (item.action === "edit") {
      return { label: t("পোস্ট আপডেট", "Post Updated"), isWarm: true };
    }
    return { label: t("নতুন পোস্ট", "New Post"), isWarm: false };
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-2 sm:p-4"
      onClick={onClose}
      data-testid="notifications-modal-backdrop"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="notifications-modal-title"
        data-testid="notifications-modal"
        className="relative flex max-h-[84dvh] w-[calc(100vw-1rem)] max-w-lg flex-col overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-soft)] px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-700/20 bg-emerald-700/10 text-emerald-800 dark:border-white/15 dark:bg-white/10 dark:text-[#E0CEBA]">
              <Bell className="h-[18px] w-[18px]" />
            </div>
            <div className="min-w-0">
              <h2
                id="notifications-modal-title"
                className={`text-base font-bold text-[var(--text-primary)] truncate ${
                  lang === "bn" ? "font-bengali" : ""
                }`}
              >
                {t("নোটিফিকেশন ও আপডেট", "Notifications & Updates")}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)] truncate">
                {t("পোস্ট, কার্যক্রম ও আয়াত অনুবাদ", "Posts, Activities & Ayah Translations")} •{" "}
                {t("সিঙ্ক", "Synced")}: {formatSyncTime(data?.syncedAt, lang)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                data-testid="notifications-mark-all-read"
                title={t("সব পড়া হয়েছে চিহ্নিত করুন", "Mark all as read")}
                aria-label={t("সব পড়া হয়েছে চিহ্নিত করুন", "Mark all as read")}
                className="inline-flex h-9 items-center gap-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/70 px-2.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-700/10 dark:text-[#E0CEBA] dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <CheckCheck className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">{t("সব পড়া", "Mark Read")}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onSync}
              disabled={syncing}
              data-testid="notifications-sync-button"
              aria-label={t("আপডেট সিঙ্ক করুন", "Sync latest updates")}
              title={t("সার্ভার থেকে লাইভ সিঙ্ক করুন", "Sync live updates")}
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/60 text-amber-700 hover:bg-amber-500/10 dark:text-[#E0CEBA] dark:hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
              <span
                data-testid="notifications-sync-status-dot"
                className={`absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full ${
                  syncing ? "bg-emerald-500" : "bg-amber-500"
                }`}
              />
            </button>

            <button
              type="button"
              onClick={onClose}
              data-testid="notifications-close-button"
              aria-label={t("বন্ধ করুন", "Close notifications")}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10 hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <X className="h-[18px] w-[18px]" />
            </button>
          </div>
        </div>

        {/* Filter Pills */}
        <div
          role="tablist"
          aria-label={t("নোটিফিকেশন ফিল্টার", "Notification filters")}
          className="flex items-center gap-2 border-b border-[var(--border-soft)] px-4 py-2.5 sm:px-5 overflow-x-auto"
        >
          {(
            [
              { key: "all", labelBn: "সবগুলো", labelEn: "All", count: counts.all },
              { key: "posts", labelBn: "পোস্ট", labelEn: "Posts", count: counts.posts },
              { key: "ayahs", labelBn: "আয়াত অনুবাদ", labelEn: "Ayah Translations", count: counts.ayahs },
            ] as const
          ).map((tab) => {
            const active = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`notifications-tab-${tab.key}`}
                onClick={() => setFilter(tab.key)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? "border-emerald-600/40 bg-emerald-700/12 text-emerald-900 shadow-xs dark:border-[#E0CEBA]/35 dark:bg-white/12 dark:text-[#E0CEBA]"
                    : "border-[var(--border-soft)] bg-transparent text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/5"
                }`}
              >
                <span className={lang === "bn" ? "font-bengali" : ""}>
                  {t(tab.labelBn, tab.labelEn)}
                </span>
                <span
                  className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    active
                      ? "bg-emerald-700/15 text-emerald-900 dark:bg-white/15 dark:text-[#E0CEBA]"
                      : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                  }`}
                >
                  {localizeDigits(tab.count, lang)}
                </span>
              </button>
            );
          })}
        </div>

        {/* Feed Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5">
          {loading && items.length === 0 ? (
            <div className="space-y-2.5" data-testid="notifications-loading">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="h-28 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/50 animate-pulse"
                />
              ))}
            </div>
          ) : error && items.length === 0 ? (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-6 text-center space-y-3">
              <p className="text-sm text-rose-700 dark:text-rose-300">{error}</p>
              <button
                type="button"
                onClick={onSync}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {t("আবার চেষ্টা করুন", "Try Again")}
              </button>
            </div>
          ) : filteredItems.length === 0 ? (
            <div
              data-testid="notifications-empty"
              className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/40 p-8 text-center text-sm text-[var(--text-secondary)]"
            >
              {filter === "ayahs"
                ? t("এখনো কোনো আয়াত অনুবাদ আপডেট নেই।", "No recent Ayah translation updates yet.")
                : filter === "posts"
                  ? t("এখনো কোনো পোস্ট বা কার্যক্রম আপডেট নেই।", "No recent posts or activities yet.")
                  : t("কোনো নতুন নোটিফিকেশন পাওয়া যায়নি।", "No notifications available yet.")}
            </div>
          ) : (
            filteredItems.map((item) => {
              const isRead = readIds.has(item.id);
              const badge = renderActionLabel(item);
              const rawExcerpt = lang === "en" ? item.excerpt_en || item.excerpt_bn : item.excerpt_bn || item.excerpt_en;
              const rawTitle = lang === "en" ? item.title_en || item.title_bn : item.title_bn || item.title_en;
              const rawSubtitle = lang === "en" ? item.subtitle_en || item.subtitle_bn : item.subtitle_bn || item.subtitle_en;
              const excerpt = lang === "en" ? instantTranslateBnToEnCached(rawExcerpt) : rawExcerpt;
              const title = lang === "en" ? instantTranslateBnToEnCached(rawTitle) : rawTitle;
              const subtitle =
                lang === "en" ? instantTranslateDelimitedBnToEnCached(rawSubtitle) : rawSubtitle;

              return (
                <Link
                  key={item.id}
                  to={item.url}
                  data-testid="notification-item-card"
                  data-notification-kind={item.kind}
                  data-read={isRead ? "true" : "false"}
                  onClick={() => {
                    onMarkRead(item.id);
                    onClose();
                  }}
                  className={`group block rounded-2xl border p-3.5 transition-all hover:border-emerald-600/45 dark:hover:border-[#E0CEBA]/40 ${
                    isRead
                      ? "border-[var(--border-soft)] bg-[var(--bg-primary)]/45 opacity-90"
                      : "border-emerald-600/30 bg-[var(--bg-primary)]/85 shadow-xs dark:border-[#E0CEBA]/25"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                        badge.isWarm
                          ? "border-amber-500/25 bg-amber-500/12 text-amber-800 dark:border-[#E0CEBA]/25 dark:bg-[#E0CEBA]/12 dark:text-[#E0CEBA]"
                          : "border-emerald-600/25 bg-emerald-700/12 text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-500/12 dark:text-emerald-300"
                      }`}
                    >
                      {item.kind === "ayah" ? (
                        <BookOpen className="h-4 w-4" />
                      ) : item.action === "activity" ? (
                        <Compass className="h-4 w-4" />
                      ) : (
                        <FileText className="h-4 w-4" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-bold ${
                            badge.isWarm
                              ? "border-amber-500/30 bg-amber-500/12 text-amber-800 dark:border-[#E0CEBA]/30 dark:bg-[#E0CEBA]/12 dark:text-[#E0CEBA]"
                              : "border-emerald-600/30 bg-emerald-700/12 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/12 dark:text-emerald-300"
                          }`}
                        >
                          <Sparkles className="h-2.5 w-2.5 shrink-0" />
                          <span>{badge.label}</span>
                        </span>

                        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-[var(--text-secondary)]">
                          {!isRead && (
                            <span
                              aria-label={t("অপঠিত", "Unread")}
                              className="h-1.5 w-1.5 rounded-full bg-amber-500 dark:bg-[#E0CEBA]"
                            />
                          )}
                          <Clock className="h-3 w-3 shrink-0" />
                          <span>{formatRelativeOrDate(item.timestamp, lang)}</span>
                        </span>
                      </div>

                      <div className="mt-1.5 flex items-start justify-between gap-2">
                        <h3
                          className={`text-sm font-bold text-[var(--text-primary)] leading-snug ${
                            lang === "bn" ? "font-bengali" : ""
                          }`}
                        >
                          {title}
                        </h3>
                        <ArrowUpRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)] opacity-70 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
                      </div>

                      {subtitle && (
                        <p className="mt-0.5 text-[11px] text-[var(--text-secondary)] truncate">
                          {subtitle}
                        </p>
                      )}

                      {excerpt && (
                        <div className="mt-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/80 px-2.5 py-2 text-xs leading-relaxed text-[var(--text-secondary)] line-clamp-2">
                          {excerpt}
                        </div>
                      )}
                    </div>
                  </div>
                </Link>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
