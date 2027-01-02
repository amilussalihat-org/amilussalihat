import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import {
  Bell,
  BookOpen,
  ChevronDown,
  Compass,
  FileText,
  HeartHandshake,
  Home,
  Languages,
  LogIn,
  LogOut,
  Menu,
  Moon,
  PenTool,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  UserCheck,
  UserCircle2,
  Users,
  X,
} from "lucide-react";
import type { NotificationsFeedResponse } from "../../shared/types";
import { useApp, usePageCopy } from "../context/AppContext";
import { apiFetch, clearClientApiCache } from "../lib/api";
import { preloadAutoTranslator } from "../lib/translate-runtime";
import { bengaliDigitsToAscii, toBengaliDigits } from "../../shared/transliteration";

function localizeBadgeDigits(value: string | number, lang: "bn" | "en"): string {
  const raw = String(value);
  return lang === "en" ? bengaliDigitsToAscii(raw) : toBengaliDigits(raw);
}

const READ_NOTIFICATIONS_STORAGE_KEY = "amilus_read_notifications_v1";

function loadReadNotificationIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(READ_NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((v): v is string => typeof v === "string"))
      : new Set();
  } catch {
    return new Set();
  }
}

function persistReadNotificationIds(ids: Set<string>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      READ_NOTIFICATIONS_STORAGE_KEY,
      JSON.stringify(Array.from(ids).slice(-200))
    );
  } catch {
    // Ignore storage quota errors
  }
}

const GlobalSearchModal = lazy(() =>
  import("./GlobalSearchModal").then((m) => ({ default: m.GlobalSearchModal }))
);

const MobileHeaderSheets = lazy(() =>
  import("./MobileHeaderSheets").then((m) => ({ default: m.MobileHeaderSheets }))
);

const NotificationsModal = lazy(() =>
  import("./NotificationsModal").then((m) => ({ default: m.NotificationsModal }))
);

function prefetchSearchModal() {
  void import("./GlobalSearchModal");
}

function prefetchMobileSheets() {
  void import("./MobileHeaderSheets");
}

function prefetchNotificationsModal() {
  void import("./NotificationsModal");
}

export function Header() {
  const {
    theme,
    toggleTheme,
    lang,
    toggleLang,
    user,
    refreshAuth,
    logout,
    navPages,
  } = useApp();
  const t = usePageCopy("header");
  const prefetchTranslator = () => {
    void preloadAutoTranslator();
  };
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncToast, setSyncToast] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationsData, setNotificationsData] = useState<NotificationsFeedResponse | null>(null);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsSyncing, setNotificationsSyncing] = useState(false);
  const [notificationsError, setNotificationsError] = useState<string | null>(null);
  const [readNotificationIds, setReadNotificationIds] = useState<Set<string>>(() =>
    loadReadNotificationIds()
  );
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);
  const [pagesMenuOpen, setPagesMenuOpen] = useState(false);
  const pagesMenuRef = useRef<HTMLDivElement | null>(null);
  const headerPages = useMemo(
    () => navPages.filter((p) => Number(p.show_in_header) === 1),
    [navPages]
  );
  const location = useLocation();

  const fetchNotifications = useCallback(
    async (options?: { fresh?: boolean }) => {
      const fresh = options?.fresh ?? false;
      if (fresh) {
        setNotificationsSyncing(true);
        clearClientApiCache();
      } else {
        setNotificationsLoading((prev) => prev || !notificationsData);
      }
      setNotificationsError(null);
      try {
        const res = await apiFetch<NotificationsFeedResponse>(
          fresh ? "/api/notifications?fresh=1" : "/api/notifications"
        );
        setNotificationsData(res);
      } catch {
        setNotificationsError(
          t(
            "নোটিফিকেশন লোড করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।",
            "Could not load notifications. Please try again."
          )
        );
      } finally {
        setNotificationsLoading(false);
        setNotificationsSyncing(false);
      }
    },
    [notificationsData, t]
  );

  useEffect(() => {
    let cancelled = false;
    const run = () => {
      if (!cancelled) {
        void fetchNotifications();
      }
    };
    if ("requestIdleCallback" in window) {
      const idleId = window.requestIdleCallback(run, { timeout: 1500 });
      return () => {
        cancelled = true;
        window.cancelIdleCallback(idleId);
      };
    }
    const timerId = globalThis.setTimeout(run, 300);
    return () => {
      cancelled = true;
      globalThis.clearTimeout(timerId);
    };
  }, []); // initial non-blocking unread check

  useEffect(() => {
    const onGlobalSync = () => {
      void fetchNotifications({ fresh: true });
    };
    window.addEventListener("amilus:sync", onGlobalSync);
    return () => window.removeEventListener("amilus:sync", onGlobalSync);
  }, [fetchNotifications]);

  const unreadNotificationCount = useMemo(() => {
    const items = notificationsData?.items ?? [];
    return items.filter((item) => !readNotificationIds.has(item.id)).length;
  }, [notificationsData, readNotificationIds]);

  const unreadBadgeText = useMemo(() => {
    if (unreadNotificationCount <= 0) return "";
    return unreadNotificationCount > 99
      ? `${localizeBadgeDigits(99, lang)}+`
      : localizeBadgeDigits(unreadNotificationCount, lang);
  }, [unreadNotificationCount, lang]);

  function openNotifications() {
    setMobileOpen(false);
    setMobileSettingsOpen(false);
    setUserMenuOpen(false);
    setNotificationsOpen(true);
    if (!notificationsData) {
      void fetchNotifications();
    }
  }

  function markNotificationRead(id: string) {
    setReadNotificationIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      persistReadNotificationIds(next);
      return next;
    });
  }

  function markAllNotificationsRead() {
    const items = notificationsData?.items ?? [];
    if (items.length === 0) return;
    setReadNotificationIds((prev) => {
      const next = new Set(prev);
      for (const item of items) next.add(item.id);
      persistReadNotificationIds(next);
      return next;
    });
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
        setNotificationsOpen(false);
        setUserMenuOpen(false);
        setPagesMenuOpen(false);
        setMobileOpen(false);
        setMobileSettingsOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    setMobileSettingsOpen(false);
    setPagesMenuOpen(false);
  }, [location.pathname, location.search]);

  async function handleMobileSync() {
    if (syncing) return;
    setSyncing(true);
    clearClientApiCache();
    window.dispatchEvent(new CustomEvent("amilus:sync"));
    try {
      await refreshAuth();
      setSyncToast(t("সব তথ্য হালনাগাদ হয়েছে ✓", "All data synced ✓"));
    } catch {
      setSyncToast(t("সিঙ্ক সম্পন্ন হয়েছে ✓", "Sync completed ✓"));
    } finally {
      window.setTimeout(() => setSyncing(false), 450);
      window.setTimeout(() => setSyncToast(null), 2400);
    }
  }

  useEffect(() => {
    if (!userMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [userMenuOpen]);

  useEffect(() => {
    if (!pagesMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (pagesMenuRef.current && !pagesMenuRef.current.contains(e.target as Node)) {
        setPagesMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [pagesMenuOpen]);

  useEffect(() => {
    if (!user) setUserMenuOpen(false);
  }, [user]);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-1 xl:gap-1.5 px-1.5 xl:px-2.5 py-1.5 rounded-xl text-[12.5px] xl:text-[13px] font-medium whitespace-nowrap shrink-0 transition-all ${
      isActive
        ? "bg-emerald-700 text-white shadow-xs dark:bg-[#E0CEBA] dark:text-[#23262B] font-semibold"
        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]/80 dark:hover:bg-white/10"
    }`;

  const authLoginTarget = getAuthLoginTarget(location.pathname, location.search);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[var(--border-soft)] bg-[#C4AE92]/95 backdrop-blur-md shadow-[0_2px_12px_rgba(23,32,28,0.08)] dark:bg-[#23262B]/95 dark:shadow-[0_2px_14px_rgba(0,0,0,0.35)]">
        <div className="mx-auto flex h-14 lg:h-16 max-w-7xl items-center justify-between gap-2 xl:gap-3 px-3 sm:px-6 lg:px-8">
          {/* Brand */}
          <Link
            to="/"
            className="flex items-center gap-2.5 sm:gap-3 shrink-0 group"
            onClick={() => {
              setMobileOpen(false);
              setMobileSettingsOpen(false);
            }}
          >
            <img
              src="/logo-96.webp?v=3"
              alt="আমিলুস সালিহাত — Amilus Salihat"
              width={44}
              height={44}
              fetchPriority="high"
              decoding="async"
              className="h-9 w-9 lg:h-11 lg:w-11 shrink-0 object-contain drop-shadow-sm transition-transform duration-200 group-hover:scale-105"
            />
            <div className="leading-tight whitespace-nowrap shrink-0 notranslate" translate="no">
              <div
                lang="bn"
                className="font-bengali text-[15px] xl:text-lg font-bold tracking-tight text-[var(--text-primary)] group-hover:text-emerald-700 dark:group-hover:text-[#E0CEBA] transition-colors whitespace-nowrap"
              >
                আমিলুস সালিহাত
              </div>
              <div
                lang="en"
                className="text-[9px] lg:text-[10px] xl:text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-[#E0CEBA] whitespace-nowrap"
              >
                Amilus Salihat
              </div>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav
            className="hidden lg:flex items-center gap-0.5 rounded-2xl border border-[var(--border-soft)]/80 bg-[var(--bg-canvas)]/75 p-1 shrink-0"
            aria-label="Main navigation"
          >
            <NavLink to="/" end className={navLinkClass}>
              <Home className="h-3.5 w-3.5" />
              <span>{t("হোম", "Home")}</span>
            </NavLink>
            <NavLink
              to="/quran"
              className={({ isActive }) =>
                navLinkClass({ isActive: isActive || location.pathname.startsWith("/surah/") })
              }
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>{t("কুরআন", "Quran")}</span>
            </NavLink>
            <NavLink to="/activities" className={navLinkClass}>
              <Compass className="h-3.5 w-3.5" />
              <span>{t("কার্যক্রম", "Activities")}</span>
            </NavLink>
            <NavLink to="/donate" className={navLinkClass}>
              <HeartHandshake className="h-3.5 w-3.5" />
              <span>{t("তহবিল", "Funds")}</span>
            </NavLink>
            <NavLink
              to="/get-involved"
              className={({ isActive }) =>
                navLinkClass({
                  isActive: isActive || location.pathname.startsWith("/membership"),
                })
              }
            >
              <Users className="h-3.5 w-3.5" />
              <span>{t("যুক্ত হোন", "Join Us")}</span>
            </NavLink>
            <NavLink to="/articles" className={navLinkClass}>
              <FileText className="h-3.5 w-3.5" />
              <span>{t("প্রবন্ধ", "Articles")}</span>
            </NavLink>
            {headerPages.length > 0 && (
              <div ref={pagesMenuRef} className="relative shrink-0">
                <button
                  type="button"
                  data-testid="desktop-nav-pages"
                  onClick={() => setPagesMenuOpen((v) => !v)}
                  aria-expanded={pagesMenuOpen}
                  aria-haspopup="menu"
                  className={navLinkClass({
                    isActive: location.pathname.startsWith("/p/"),
                  })}
                >
                  <span>{t("পেইজ", "Pages")}</span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-80" />
                </button>
                {pagesMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-60 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-1.5 shadow-xl z-50 space-y-0.5"
                  >
                    {headerPages.map((page) => (
                      <NavLink
                        key={page.slug}
                        to={`/p/${page.slug}`}
                        role="menuitem"
                        onClick={() => setPagesMenuOpen(false)}
                        className={({ isActive }) =>
                          `flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                            isActive
                              ? "bg-emerald-700 text-white font-semibold dark:bg-[#E0CEBA] dark:text-[#23262B]"
                              : "text-[var(--text-secondary)] hover:bg-black/5 hover:text-[var(--text-primary)] dark:hover:bg-white/10"
                          }`
                        }
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate font-bengali">
                          {lang === "en" ? page.title_en || page.title_bn : page.title_bn || page.title_en}
                        </span>
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            )}
            {user?.role === "author" && (
              <NavLink to="/author" className={navLinkClass} data-testid="desktop-nav-author">
                <PenTool className="h-3.5 w-3.5" />
                <span>{t("লেখক", "Author")}</span>
              </NavLink>
            )}
            {user?.role === "admin" && (
              <NavLink to="/admin" className={navLinkClass}>
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>{t("অ্যাডমিন", "Admin")}</span>
              </NavLink>
            )}
          </nav>

          {/* Desktop Right Controls */}
          <div className="hidden lg:flex items-center gap-1.5 xl:gap-2 shrink-0">
            <button
              type="button"
              onMouseEnter={prefetchSearchModal}
              onFocus={prefetchSearchModal}
              onClick={() => setSearchOpen(true)}
              className="btn-logo-outline inline-flex h-9 w-9 2xl:w-auto 2xl:px-2.5 items-center justify-center gap-1.5 rounded-xl text-sm whitespace-nowrap shrink-0 cursor-pointer"
              aria-label={t("কুরআন ও প্রবন্ধ খুঁজুন", "Search Quran and articles")}
              title={t("অনুসন্ধান (Ctrl+K)", "Search (Ctrl+K)")}
            >
              <Search className="h-4 w-4 shrink-0" />
              <span className={`hidden 2xl:inline ${lang === "bn" ? "font-bengali" : ""}`}>
                {t("খুঁজুন...", "Search...")}
              </span>
            </button>

            <button
              type="button"
              onMouseEnter={prefetchTranslator}
              onFocus={prefetchTranslator}
              onTouchStart={prefetchTranslator}
              onClick={toggleLang}
              className="btn-logo-outline inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              aria-label={
                lang === "bn"
                  ? "Switch website language to English"
                  : "Switch website language to Bengali"
              }
              title={
                lang === "bn"
                  ? "Switch to English (ইংরেজিতে দেখুন)"
                  : "Switch to Bengali (বাংলা ভাষায় দেখুন)"
              }
              data-testid="lang-toggle"
            >
              <Languages className="h-4 w-4 shrink-0 text-emerald-700 dark:text-[#E0CEBA]" />
              <span>{lang === "bn" ? "বাংলা" : "EN"}</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="btn-logo-outline inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl cursor-pointer"
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              title={theme === "dark" ? "Light Mode" : "Dark Mode"}
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4 text-[#E0CEBA]" />
              ) : (
                <Moon className="h-4 w-4 text-emerald-800" />
              )}
            </button>

            <div className="relative shrink-0">
              <button
                type="button"
                onMouseEnter={prefetchNotificationsModal}
                onFocus={prefetchNotificationsModal}
                onClick={openNotifications}
                data-testid="desktop-notifications-btn"
                className="btn-logo-outline inline-flex h-9 w-9 items-center justify-center rounded-xl cursor-pointer"
                aria-label={t("নোটিফিকেশন ও আপডেট", "Notifications & Updates")}
                title={t("নোটিফিকেশন ও আপডেট", "Notifications & Updates")}
              >
                <Bell className="h-4 w-4 text-emerald-800 dark:text-[#E0CEBA]" />
              </button>
              {unreadNotificationCount > 0 && (
                <span
                  data-testid="desktop-notifications-badge"
                  className="pointer-events-none absolute -top-1.5 -right-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border border-[#faecc1]/80 bg-gradient-to-br from-[#edd596] via-[#dab567] to-[#be8d3b] px-1 text-[10px] font-bold leading-none text-[#090a0d] shadow-xs ring-2 ring-[#C4AE92] dark:border-transparent dark:bg-none dark:bg-[#E0CEBA] dark:text-[#23262B] dark:ring-[#23262B]"
                >
                  {unreadBadgeText}
                </span>
              )}
            </div>

            <Link
              to="/donate"
              className="btn-cta inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold whitespace-nowrap shrink-0"
            >
              <HeartHandshake className="h-3.5 w-3.5 shrink-0" />
              <span>{t("দান করুন", "Donate")}</span>
            </Link>

            {user ? (
              <div ref={userMenuRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setUserMenuOpen((v) => !v)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-600/30 bg-emerald-700/10 text-emerald-800 hover:bg-emerald-700/20 dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA] dark:hover:bg-white/20 transition-colors cursor-pointer"
                  aria-label="Account menu"
                  aria-expanded={userMenuOpen}
                  aria-haspopup="menu"
                  title={`${user.full_name} (${user.role})`}
                >
                  <UserCheck className="h-4 w-4 shrink-0" />
                </button>

                {userMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-64 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-2 shadow-xl z-50"
                  >
                    <div className="px-3 py-2 border-b border-[var(--border-soft)]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                          {user.full_name}
                        </span>
                        <span className="shrink-0 rounded-full bg-emerald-700/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-800 dark:bg-white/10 dark:text-[#E0CEBA]">
                          {user.role}
                        </span>
                      </div>
                      <div className="truncate text-xs text-[var(--text-secondary)]">
                        {user.email}
                      </div>
                    </div>

                    <div className="mt-1 space-y-1">
                      <Link
                        to="/profile"
                        role="menuitem"
                        onClick={() => setUserMenuOpen(false)}
                        className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-700/10 dark:text-[#E0CEBA] dark:hover:bg-white/10 transition-colors"
                      >
                        <UserCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="font-bengali">
                          {t("প্রোফাইল ও পার্সোনাল সেটিংস", "My Profile & Settings")}
                        </span>
                      </Link>
                      <Link
                        to="/get-involved"
                        role="menuitem"
                        onClick={() => setUserMenuOpen(false)}
                        className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-black/5 hover:text-[var(--text-primary)] dark:hover:bg-white/10 transition-colors"
                      >
                        <Users className="h-3.5 w-3.5 shrink-0" />
                        <span className="font-bengali">
                          {t("যুক্ত হোন ও স্বেচ্ছাসেবা", "Get Involved & Volunteer")}
                        </span>
                      </Link>

                      {(user.role === "author" || user.role === "admin") && (
                        <Link
                          to="/author"
                          role="menuitem"
                          onClick={() => setUserMenuOpen(false)}
                          className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-emerald-800 hover:bg-emerald-700/10 dark:text-[#E0CEBA] dark:hover:bg-white/10 transition-colors"
                        >
                          <PenTool className="h-3.5 w-3.5 shrink-0" />
                          <span className="font-bengali">{t("লেখক প্যানেল (Author)", "Author Studio")}</span>
                        </Link>
                      )}

                      {user.role === "admin" && (
                        <Link
                          to="/admin"
                          role="menuitem"
                          onClick={() => setUserMenuOpen(false)}
                          className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-emerald-800 hover:bg-emerald-700/10 dark:text-[#E0CEBA] dark:hover:bg-white/10 transition-colors"
                        >
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                          <span className="font-bengali">{t("অ্যাডমিন প্যানেল", "Admin Panel")}</span>
                        </Link>
                      )}

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setUserMenuOpen(false);
                          void logout();
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                      >
                        <LogOut className="h-3.5 w-3.5 shrink-0" />
                        <span>{t("সাইন আউট", "Sign Out")}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <Link
                to={authLoginTarget}
                aria-label={t("লগইন করুন", "Sign In")}
                title={t("লগইন করুন", "Sign In")}
                data-testid="desktop-topbar-auth"
                className="btn-logo-outline inline-flex h-9 w-9 xl:w-auto xl:px-3 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                <LogIn className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden xl:inline">{t("লগইন", "Sign In")}</span>
              </Link>
            )}
          </div>

          {/* Mobile Topbar Right: Language Toggle + Login / Logout */}
          <div className="flex lg:hidden items-center gap-1.5 shrink-0">
            <button
              type="button"
              onTouchStart={prefetchTranslator}
              onClick={toggleLang}
              aria-label={lang === "bn" ? "Switch to English" : "Switch to Bengali"}
              title={
                lang === "bn"
                  ? "Switch to English (ইংরেজিতে দেখুন)"
                  : "Switch to Bengali (বাংলায় পরিবর্তন করুন)"
              }
              data-testid="mobile-lang-toggle"
              className="btn-logo-outline inline-flex h-9 items-center justify-center gap-1 rounded-xl px-2 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Languages className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-[#E0CEBA]" />
              <span>{lang === "bn" ? "BN" : "EN"}</span>
            </button>

            {user ? (
              <div className="flex items-center gap-1.5" data-testid="mobile-topbar-auth-group">
                <Link
                  to="/profile"
                  aria-label={t("প্রোফাইল ও পার্সোনাল সেটিংস", "My Profile & Personal Settings")}
                  title={`${user.full_name} (${user.role})`}
                  className="inline-flex h-9 items-center gap-1 rounded-xl border border-emerald-600/30 bg-emerald-700/10 px-2 text-xs font-semibold text-emerald-800 dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]"
                >
                  <UserCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="max-w-[60px] sm:max-w-[78px] truncate">
                    {user.full_name.split(" ")[0]}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => void logout()}
                  aria-label={t("সাইন আউট", "Sign Out")}
                  title={t("সাইন আউট", "Sign Out")}
                  data-testid="mobile-topbar-logout"
                  className="btn-logo-outline inline-flex h-9 w-9 items-center justify-center rounded-xl text-rose-600 dark:text-[#E0CEBA] cursor-pointer"
                >
                  <LogOut className="h-4 w-4 shrink-0" />
                </button>
              </div>
            ) : (
              <Link
                to={authLoginTarget}
                aria-label={t("লগইন করুন", "Sign In")}
                title={t("লগইন করুন", "Sign In")}
                data-testid="mobile-topbar-auth"
                className="btn-logo-outline inline-flex h-9 w-9 items-center justify-center rounded-xl transition-colors"
              >
                <LogIn className="h-4 w-4 shrink-0" />
              </Link>
            )}
          </div>
        </div>

        {/* Mobile Top Sub-Navigation */}
        <div
          className="flex lg:hidden h-10 w-full items-center justify-around border-t border-[var(--border-soft)]/80 bg-[var(--bg-canvas)]/70 px-1.5"
          aria-label="Mobile Top Sub-Navigation"
          data-testid="mobile-top-subnav"
        >
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? t("লাইট থিমে ফিরুন", "Switch to Light Theme") : t("ডার্ক থিমে যান", "Switch to Dark Theme")}
            title={theme === "dark" ? t("লাইট মোড", "Light Mode") : t("ডার্ক মোড", "Dark Mode")}
            data-testid="mobile-theme-toggle"
            className="inline-flex h-8 items-center justify-center gap-1 rounded-xl px-2 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            {theme === "dark" ? (
              <Moon className="h-3.5 w-3.5 text-[#E0CEBA]" />
            ) : (
              <Sun className="h-3.5 w-3.5 text-emerald-800" />
            )}
            <span className="font-bengali">{theme === "dark" ? t("ডার্ক", "Dark") : t("লাইট", "Light")}</span>
          </button>

          <Link
            to="/quran"
            onClick={() => {
              setMobileOpen(false);
              setMobileSettingsOpen(false);
            }}
            aria-label={t("কুরআন", "Quran")}
            title={t("কুরআন ও সুরা তালিকা", "Al-Quran & Surahs")}
            aria-current={
              location.pathname === "/quran" || location.pathname.startsWith("/surah/")
                ? "page"
                : undefined
            }
            data-testid="mobile-quran-link"
            className={`inline-flex h-8 items-center justify-center gap-1 rounded-xl px-2 text-[11px] font-semibold transition-colors ${
              location.pathname === "/quran" || location.pathname.startsWith("/surah/")
                ? "bg-emerald-700/15 text-emerald-800 dark:bg-white/15 dark:text-[#E0CEBA]"
                : "text-emerald-800 dark:text-[#E0CEBA] hover:bg-black/5 dark:hover:bg-white/10"
            }`}
          >
            <BookOpen className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-[#E0CEBA]" />
            <span className="font-bengali">{t("কুরআন", "Quran")}</span>
          </Link>

          <Link
            to="/articles"
            onClick={() => {
              setMobileOpen(false);
              setMobileSettingsOpen(false);
            }}
            aria-label={t("প্রবন্ধ", "Articles")}
            title={t("প্রবন্ধ", "Articles")}
            aria-current={location.pathname.startsWith("/articles") ? "page" : undefined}
            data-testid="mobile-articles-link"
            className={`inline-flex h-8 items-center justify-center gap-1 rounded-xl px-2 text-[11px] font-semibold transition-colors ${
              location.pathname.startsWith("/articles")
                ? "bg-emerald-700/15 text-emerald-800 dark:bg-white/15 dark:text-[#E0CEBA]"
                : "text-emerald-800 dark:text-[#E0CEBA] hover:bg-black/5 dark:hover:bg-white/10"
            }`}
          >
            <FileText className="h-3.5 w-3.5 shrink-0" />
            <span className="font-bengali">{t("প্রবন্ধ", "Articles")}</span>
          </Link>

          <Link
            to="/donate"
            onClick={() => {
              setMobileOpen(false);
              setMobileSettingsOpen(false);
            }}
            aria-label={t("দান করুন", "Donate")}
            title={t("দান করুন ও তহবিল", "Donate & Funds")}
            aria-current={location.pathname.startsWith("/donate") ? "page" : undefined}
            data-testid="mobile-donate-link"
            className={`inline-flex h-8 items-center justify-center gap-1 rounded-xl px-2 text-[11px] font-semibold transition-colors ${
              location.pathname.startsWith("/donate")
                ? "bg-emerald-700/15 text-emerald-800 dark:bg-white/15 dark:text-[#E0CEBA]"
                : "text-emerald-800 dark:text-[#E0CEBA] hover:bg-black/5 dark:hover:bg-white/10"
            }`}
          >
            <HeartHandshake className="h-3.5 w-3.5 shrink-0" />
            <span className="font-bengali">{t("দান", "Donate")}</span>
          </Link>

          <button
            type="button"
            onClick={() => void handleMobileSync()}
            aria-label={t("তথ্য রিফ্রেশ করুন", "Refresh & Sync")}
            title={t("সার্ভারের সাথে সিঙ্ক করুন", "Sync latest updates")}
            data-testid="mobile-sync-btn"
            className="inline-flex h-8 items-center justify-center gap-1 rounded-xl px-2 text-[11px] font-semibold text-amber-700 dark:text-[#E0CEBA] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${syncing ? "animate-spin" : ""}`} />
            <span className="font-bengali">{t("সিঙ্ক", "Sync")}</span>
          </button>
        </div>
      </header>

      {/* Mobile Universal Bottom Menubar */}
      <nav
        aria-label="Universal Mobile Bottom Navigation"
        data-testid="mobile-bottom-nav"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-[60px] border-t border-[var(--border-soft)] bg-[#C4AE92]/95 backdrop-blur-md shadow-[0_-4px_20px_rgba(0,0,0,0.1)] dark:bg-[#23262B]/95 dark:shadow-[0_-6px_24px_rgba(0,0,0,0.45)] px-1.5 select-none"
      >
        <div className="mx-auto flex h-full w-full max-w-md items-center justify-around gap-1">
          <button
            type="button"
            onTouchStart={prefetchNotificationsModal}
            onClick={openNotifications}
            aria-label={t("নোটিফিকেশন ও আপডেট", "Notifications & Updates")}
            title={t("নোটিফিকেশন ও আপডেট", "Notifications & Updates")}
            data-testid="bottom-bar-notifications-btn"
            className={`relative flex h-12 min-w-[58px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 transition-all active:scale-95 cursor-pointer ${
              notificationsOpen
                ? "btn-logo shadow-sm"
                : "text-emerald-800 dark:text-[#E0CEBA] hover:bg-black/5 dark:hover:bg-white/10"
            }`}
          >
            <Bell className="h-[18px] w-[18px]" />
            <span className="font-bengali text-[10px] font-semibold leading-none">
              {t("আপডেট", "Alerts")}
            </span>
            {unreadNotificationCount > 0 && (
              <span
                data-testid="mobile-notifications-badge"
                className="absolute top-0.5 right-2 flex h-4 min-w-4 items-center justify-center rounded-full border border-[#faecc1]/80 bg-gradient-to-br from-[#edd596] via-[#dab567] to-[#be8d3b] px-1 text-[9.5px] font-bold leading-none text-[#090a0d] shadow-xs ring-2 ring-[#C4AE92] dark:border-transparent dark:bg-none dark:bg-[#E0CEBA] dark:text-[#23262B] dark:ring-[#23262B]"
              >
                {unreadBadgeText}
              </span>
            )}
          </button>

          <button
            type="button"
            onTouchStart={prefetchMobileSheets}
            onClick={() => {
              setMobileOpen(false);
              setMobileSettingsOpen((v) => !v);
            }}
            aria-label={t("সেটিংস", "Settings")}
            title={t("পঠন ও ডিসপ্লে সেটিংস", "Display & Reader Settings")}
            data-testid="mobile-bottom-settings"
            className={`flex h-12 min-w-[58px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 transition-all active:scale-95 cursor-pointer ${
              mobileSettingsOpen
                ? "btn-logo shadow-sm"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10"
            }`}
          >
            <Settings className="h-[18px] w-[18px]" />
            <span className="font-bengali text-[10px] font-semibold leading-none">
              {t("সেটিংস", "Settings")}
            </span>
          </button>

          <Link
            to="/"
            onClick={() => {
              setMobileOpen(false);
              setMobileSettingsOpen(false);
            }}
            aria-label={t("হোম", "Home")}
            title={t("হোম", "Home")}
            aria-current={location.pathname === "/" ? "page" : undefined}
            data-testid="mobile-bottom-home"
            className={`flex h-12 min-w-[58px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 transition-all active:scale-95 ${
              location.pathname === "/" && !mobileOpen && !mobileSettingsOpen
                ? "btn-logo shadow-md"
                : "btn-logo-outline"
            }`}
          >
            <Home className="h-[18px] w-[18px]" />
            <span className="font-bengali text-[10px] font-semibold leading-none">
              {t("হোম", "Home")}
            </span>
          </Link>

          <button
            type="button"
            onTouchStart={prefetchSearchModal}
            onClick={() => {
              setMobileOpen(false);
              setMobileSettingsOpen(false);
              setSearchOpen(true);
            }}
            aria-label={t("অনুসন্ধান", "Search")}
            title={t("অনুসন্ধান (কুরআন ও প্রবন্ধ)", "Search Quran and Articles")}
            data-testid="mobile-bottom-search"
            className={`flex h-12 min-w-[58px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 transition-all active:scale-95 cursor-pointer ${
              searchOpen && !mobileOpen && !mobileSettingsOpen
                ? "btn-logo shadow-sm"
                : "text-emerald-800 dark:text-[#E0CEBA] hover:bg-black/5 dark:hover:bg-white/10"
            }`}
          >
            <Search className="h-[18px] w-[18px]" />
            <span className="font-bengali text-[10px] font-semibold leading-none">
              {t("খুঁজুন", "Search")}
            </span>
          </button>

          <button
            type="button"
            onTouchStart={prefetchMobileSheets}
            onClick={() => {
              setMobileSettingsOpen(false);
              setMobileOpen((v) => !v);
            }}
            aria-label={t("মেনু", "Menu")}
            title={t("মেনু (☰)", "Menu (☰)")}
            data-testid="mobile-bottom-menu"
            className={`flex h-12 min-w-[58px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 transition-all active:scale-95 cursor-pointer ${
              mobileOpen
                ? "btn-logo shadow-sm"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10"
            }`}
          >
            {mobileOpen ? <X className="h-[18px] w-[18px]" /> : <Menu className="h-[18px] w-[18px]" />}
            <span className="font-bengali text-[10px] font-semibold leading-none">
              {mobileOpen ? t("বন্ধ", "Close") : t("মেনু", "Menu")}
            </span>
          </button>
        </div>
      </nav>

      {/* Mobile Sync Feedback Toast */}
      {syncToast && (
        <div className="lg:hidden fixed bottom-18 left-1/2 z-50 -translate-x-1/2 rounded-full border border-emerald-700/30 bg-[var(--bg-surface)] px-4 py-1.5 text-xs font-semibold text-emerald-800 shadow-lg dark:border-[#E0CEBA]/35 dark:text-[#E0CEBA]">
          {syncToast}
        </div>
      )}

      {(mobileOpen || mobileSettingsOpen) && (
        <Suspense fallback={null}>
          <MobileHeaderSheets
            mobileOpen={mobileOpen}
            setMobileOpen={setMobileOpen}
            mobileSettingsOpen={mobileSettingsOpen}
            setMobileSettingsOpen={setMobileSettingsOpen}
            authLoginTarget={authLoginTarget}
          />
        </Suspense>
      )}

      {searchOpen && (
        <Suspense fallback={null}>
          <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
        </Suspense>
      )}

      {notificationsOpen && (
        <Suspense fallback={null}>
          <NotificationsModal
            open={notificationsOpen}
            onClose={() => setNotificationsOpen(false)}
            data={notificationsData}
            loading={notificationsLoading}
            syncing={notificationsSyncing}
            error={notificationsError}
            readIds={readNotificationIds}
            onSync={() => void fetchNotifications({ fresh: true })}
            onMarkRead={markNotificationRead}
            onMarkAllRead={markAllNotificationsRead}
          />
        </Suspense>
      )}
    </>
  );
}

function getAuthLoginTarget(pathname: string, search: string): string {
  if (pathname === "/get-involved" || pathname === "/membership") {
    return "/get-involved?auth=login";
  }
  const currentPath = `${pathname}${search}`;
  return `/get-involved?auth=login&next=${encodeURIComponent(currentPath)}`;
}
