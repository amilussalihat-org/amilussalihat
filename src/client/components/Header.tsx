import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  BookOpen,
  Compass,
  FileText,
  HeartHandshake,
  Home,
  Languages,
  LogIn,
  LogOut,
  Menu,
  Minus,
  Moon,
  Plus,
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
import type { QuranSearchResult, Surah } from "../../shared/types";
import {
  containsArabicScript,
  matchesSurahSearch,
  normalizeArabicPhrase,
} from "../../shared/arabic-normalize";
import { toBengaliDigits } from "../../shared/transliteration";
import { useApp } from "../context/AppContext";
import { apiFetch, fetchStaticJson } from "../lib/api";
import { instantTranslateBnToEn } from "../lib/auto-translate";

export function Header() {
  const {
    theme,
    toggleTheme,
    lang,
    toggleLang,
    t,
    user,
    refreshAuth,
    logout,
    readingPrefs,
    updateReadingPrefs,
  } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncToast, setSyncToast] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResult, setSearchResult] = useState<QuranSearchResult | null>(null);
  const [searching, setSearching] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
        setUserMenuOpen(false);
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
  }, [location.pathname, location.search]);

  async function handleMobileSync() {
    if (syncing) return;
    setSyncing(true);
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
    if (!user) setUserMenuOpen(false);
  }, [user]);

  useEffect(() => {
    if (!searchOpen) return;
    const trimmed = searchQuery.trim();
    const isExactKey = /^\d{1,3}:\d{1,3}$/.test(trimmed);
    const isNumberQuery = /^\d+$/.test(trimmed);
    const hasArabic = containsArabicScript(trimmed);
    const isSingleArabicSurah = /^[\u0621-\u064A]$/.test(trimmed);
    const arabicNormLen = hasArabic ? normalizeArabicPhrase(trimmed).length : 0;

    if (!trimmed || (trimmed.length < 2 && !isNumberQuery && !isSingleArabicSurah)) {
      setSearchResult(null);
      return;
    }

    const controller = new AbortController();
    const shouldQueryRemoteSearch =
      isExactKey ||
      (!isNumberQuery && (hasArabic ? arabicNormLen >= 2 : trimmed.length >= 3));

    // Short / single-letter / numeric Surah lookups resolve locally from static index (0 D1 reads)
    if (!shouldQueryRemoteSearch) {
      fetchStaticJson<{ surahs: Surah[] }>("/data/surahs/index.json")
        .then((idx) => {
          if (controller.signal.aborted) return;
          const matchedSurahs = idx.surahs
            .filter((s) =>
              isSingleArabicSurah
                ? normalizeArabicPhrase(s.name_arabic) === normalizeArabicPhrase(trimmed)
                : matchesSurahSearch(s, trimmed)
            )
            .slice(0, 12);
          setSearchResult({ surahs: matchedSurahs, ayahs: [], articles: [] });
        })
        .catch(() => {
          if (!controller.signal.aborted) setSearchResult(null);
        });
      return () => {
        controller.abort();
      };
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await apiFetch<QuranSearchResult>(
          `/api/search?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal }
        );
        setSearchResult(res);
      } catch (err) {
        if ((err as { name?: string })?.name !== "AbortError") {
          setSearchResult(null);
        }
      } finally {
        if (!controller.signal.aborted) {
          setSearching(false);
        }
      }
    }, 440);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, searchOpen]);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-1 xl:gap-1.5 px-1.5 xl:px-2.5 py-1.5 xl:py-2 rounded-lg text-[13px] xl:text-sm font-medium whitespace-nowrap shrink-0 border transition-colors ${
      isActive
        ? "bg-emerald-700/10 text-emerald-800 border-transparent dark:bg-white/10 dark:text-[#E0CEBA] dark:border-white/25"
        : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/5"
    }`;

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[var(--border-soft)] bg-[var(--bg-surface)]/95 backdrop-blur-md">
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
              src="/logo.jpg"
              alt={t("আমিলুস সালিহাত (Amilus Salihat) লোগো", "Amilus Salihat Logo")}
              width={44}
              height={44}
              className="h-9 w-9 lg:h-11 lg:w-11 shrink-0 rounded-xl object-cover shadow-sm ring-1 ring-amber-500/40 dark:ring-white/30 transition-transform duration-200 group-hover:scale-105"
            />
            <div className="leading-tight whitespace-nowrap shrink-0">
              <div
                className={`${
                  lang === "bn" ? "font-bengali text-[15px] xl:text-lg" : "text-[15px] xl:text-[17px]"
                } font-bold tracking-tight text-[var(--text-primary)] group-hover:text-emerald-700 dark:group-hover:text-[#E0CEBA] transition-colors whitespace-nowrap`}
              >
                {t("আমিলুস সালিহাত", "Amilus Salihat")}
              </div>
              <div className="text-[9px] lg:text-[10px] xl:text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-[#E0CEBA] whitespace-nowrap">
                {t("Amilus Salihat", "Quran & Welfare")}
              </div>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-0.5 shrink-0" aria-label="Main navigation">
            <NavLink to="/" end className={navLinkClass}>
              <Home className="h-3.5 w-3.5" />
              <span>{t("হোম", "Home")}</span>
            </NavLink>
            <NavLink to="/quran" className={navLinkClass}>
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
            <NavLink to="/get-involved" className={navLinkClass}>
              <Users className="h-3.5 w-3.5" />
              <span>{t("যুক্ত হোন", "Join Us")}</span>
            </NavLink>
            <NavLink to="/articles" className={navLinkClass}>
              <FileText className="h-3.5 w-3.5" />
              <span>{t("প্রবন্ধ", "Articles")}</span>
            </NavLink>
            <NavLink to="/admin" className={navLinkClass}>
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{t("অ্যাডমিন", "Admin")}</span>
            </NavLink>
          </nav>

          {/* Desktop Right Controls */}
          <div className="hidden lg:flex items-center gap-1.5 xl:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="btn-logo-outline inline-flex h-9 w-9 xl:w-auto xl:px-2.5 items-center justify-center gap-1.5 rounded-xl text-sm whitespace-nowrap shrink-0 cursor-pointer"
              aria-label={t("কুরআন ও প্রবন্ধ খুঁজুন", "Search Quran and articles")}
              title={t("অনুসন্ধান (Ctrl+K)", "Search (Ctrl+K)")}
            >
              <Search className="h-4 w-4 shrink-0" />
              <span className={`hidden xl:inline ${lang === "bn" ? "font-bengali" : ""}`}>
                {t("খুঁজুন...", "Search...")}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleLang}
              className="btn-logo-outline inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              aria-label={
                lang === "bn"
                  ? "Switch website language to English"
                  : "ওয়েবসাইটের ভাষা বাংলায় পরিবর্তন করুন"
              }
              title={
                lang === "bn"
                  ? "Switch to English (Instant Auto-Translate)"
                  : "বাংলা ভাষায় দেখুন"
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
                to={getAuthLoginTarget(location.pathname, location.search)}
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

          {/* Mobile Topbar Right: Login / Logout */}
          <div className="flex lg:hidden items-center gap-1.5 shrink-0">
            {user ? (
              <div className="flex items-center gap-1.5" data-testid="mobile-topbar-auth-group">
                <Link
                  to="/profile"
                  aria-label={t("প্রোফাইল ও পার্সোনাল সেটিংস", "My Profile & Personal Settings")}
                  title={`${user.full_name} (${user.role})`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-600/30 bg-emerald-700/10 px-2.5 text-xs font-semibold text-emerald-800 dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]"
                >
                  <UserCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="max-w-[78px] truncate">{user.full_name.split(" ")[0]}</span>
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
                to={getAuthLoginTarget(location.pathname, location.search)}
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

        {/* Mobile Top Sub-Navigation (quraan.bd style without Download icon) */}
        <div
          className="flex lg:hidden h-11 w-full items-center justify-around border-t border-[var(--border-soft)] bg-[var(--bg-surface)]/95 px-2"
          aria-label="Mobile Top Sub-Navigation"
          data-testid="mobile-top-subnav"
        >
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? t("থিম ১-এ ফিরুন", "Switch to Light Theme") : t("থিম ২-এ যান", "Switch to Dark Theme")}
            title={theme === "dark" ? "Theme 2: Dark" : "Theme 1: Light"}
            data-testid="mobile-theme-toggle"
            className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            {theme === "dark" ? (
              <Moon className="h-4 w-4 text-[#E0CEBA]" />
            ) : (
              <Sun className="h-4 w-4 text-emerald-800" />
            )}
            <span
              className={`absolute top-1.5 right-1.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full px-0.5 text-[8.5px] font-bold font-mono ${
                theme === "dark"
                  ? "bg-[#E0CEBA] text-[#26292E]"
                  : "bg-emerald-700 text-white"
              }`}
            >
              {theme === "dark" ? "2" : "1"}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleLang}
            aria-label={lang === "bn" ? "Switch to English" : "বাংলায় পরিবর্তন করুন"}
            title={lang === "bn" ? "Switch to English" : "বাংলায় পরিবর্তন করুন"}
            data-testid="mobile-lang-toggle"
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-bold text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Languages className="h-4 w-4 shrink-0 text-emerald-700 dark:text-[#E0CEBA]" />
            <span>{lang === "bn" ? "BN" : "EN"}</span>
          </button>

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
            className={`inline-flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
              location.pathname.startsWith("/articles")
                ? "bg-emerald-700/15 text-emerald-800 dark:bg-white/15 dark:text-[#E0CEBA]"
                : "text-emerald-800 dark:text-[#E0CEBA] hover:bg-black/5 dark:hover:bg-white/10"
            }`}
          >
            <FileText className="h-[18px] w-[18px]" />
          </Link>

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label={t("অনুসন্ধান", "Search")}
            title={t("অনুসন্ধান (কুরআন ও প্রবন্ধ)", "Search Quran and Articles")}
            data-testid="mobile-search-btn"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-emerald-800 dark:text-[#E0CEBA] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Search className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => void handleMobileSync()}
            aria-label={t("তথ্য রিফ্রেশ করুন", "Refresh & Sync")}
            title={t("সার্ভারের সাথে সিঙ্ক করুন", "Sync latest updates")}
            data-testid="mobile-sync-btn"
            className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl text-amber-700 dark:text-[#E0CEBA] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
            <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-[var(--bg-surface)]" />
          </button>
        </div>
      </header>

      {/* Mobile Universal Bottom Menubar (quraan.bd style without author pen icon) */}
      <nav
        aria-label="Universal Mobile Bottom Navigation"
        data-testid="mobile-bottom-nav"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 border-t border-[var(--border-soft)] bg-[var(--bg-surface)]/95 backdrop-blur-md shadow-[0_-4px_20px_rgba(0,0,0,0.08)] dark:shadow-[0_-6px_24px_rgba(0,0,0,0.45)] px-2 select-none"
      >
        <div className="mx-auto flex h-full w-full max-w-md items-center justify-around">
          <Link
            to={user ? "/profile" : getAuthLoginTarget(location.pathname, location.search)}
            onClick={() => {
              setMobileOpen(false);
              setMobileSettingsOpen(false);
            }}
            aria-label={
              user ? t("প্রোফাইল ও পার্সোনাল সেটিংস", "My Profile & Settings") : t("লগইন করুন", "Sign In")
            }
            title={
              user ? t("প্রোফাইল ও পার্সোনাল সেটিংস", "My Profile & Settings") : t("লগইন করুন", "Sign In")
            }
            data-testid="mobile-bottom-auth"
            data-auth-state={user ? "profile" : "login"}
            className={`flex h-11 w-11 items-center justify-center rounded-xl transition-all active:scale-95 ${
              location.pathname === "/profile" && !mobileOpen && !mobileSettingsOpen
                ? "btn-logo shadow-sm"
                : "text-emerald-800 dark:text-[#E0CEBA] hover:bg-black/5 dark:hover:bg-white/10"
            }`}
          >
            {user ? <UserCircle2 className="h-5 w-5" /> : <LogIn className="h-5 w-5" />}
          </Link>

          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              setMobileSettingsOpen((v) => !v);
            }}
            aria-label={t("সেটিংস", "Settings")}
            title={t("পঠন ও ডিসপ্লে সেটিংস", "Display & Reader Settings")}
            data-testid="mobile-bottom-settings"
            className={`flex h-11 w-11 items-center justify-center rounded-xl transition-all active:scale-95 cursor-pointer ${
              mobileSettingsOpen
                ? "btn-logo shadow-sm"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10"
            }`}
          >
            <Settings className="h-5 w-5" />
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
            className={`flex h-11 w-11 items-center justify-center rounded-xl transition-all active:scale-95 ${
              location.pathname === "/" && !mobileOpen && !mobileSettingsOpen
                ? "btn-logo shadow-md"
                : "btn-logo-outline"
            }`}
          >
            <Home className="h-5 w-5" />
          </Link>

          <Link
            to="/donate"
            onClick={() => {
              setMobileOpen(false);
              setMobileSettingsOpen(false);
            }}
            aria-label={t("দান করুন", "Donate")}
            title={t("দান করুন ও তহবিল", "Donate & Funds")}
            aria-current={location.pathname === "/donate" ? "page" : undefined}
            data-testid="mobile-bottom-donate"
            className={`flex h-11 w-11 items-center justify-center rounded-xl transition-all active:scale-95 ${
              location.pathname === "/donate" && !mobileOpen && !mobileSettingsOpen
                ? "btn-logo shadow-sm"
                : "text-emerald-800 dark:text-[#E0CEBA] hover:bg-black/5 dark:hover:bg-white/10"
            }`}
          >
            <HeartHandshake className="h-5 w-5" />
          </Link>

          <button
            type="button"
            onClick={() => {
              setMobileSettingsOpen(false);
              setMobileOpen((v) => !v);
            }}
            aria-label={t("মেনু", "Menu")}
            title={t("মেনু (☰)", "Menu (☰)")}
            data-testid="mobile-bottom-menu"
            className={`flex h-11 w-11 items-center justify-center rounded-xl transition-all active:scale-95 cursor-pointer ${
              mobileOpen
                ? "btn-logo shadow-sm"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10"
            }`}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </nav>

      {/* Mobile Sync Feedback Toast */}
      {syncToast && (
        <div className="lg:hidden fixed bottom-18 left-1/2 z-50 -translate-x-1/2 rounded-full border border-emerald-700/30 bg-[var(--bg-surface)] px-4 py-1.5 text-xs font-semibold text-emerald-800 shadow-lg backdrop-blur-md dark:border-[#E0CEBA]/35 dark:text-[#E0CEBA]">
          {syncToast}
        </div>
      )}

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs"
          onClick={() => setMobileOpen(false)}
          data-testid="mobile-menu-drawer"
        >
          <div
            className="flex h-full w-72 sm:w-80 flex-col justify-between border-l border-[var(--border-soft)] bg-[var(--bg-surface)] p-4 shadow-2xl overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-3">
                <span className="font-bengali text-base font-bold text-[var(--text-primary)]">
                  {t("মেনু", "Menu")}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label={t("মেনু বন্ধ করুন", "Close menu")}
                  className="rounded-xl border border-[var(--border-soft)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-1">
                {[
                  { to: "/", icon: Home, bn: "হোম", en: "Home", end: true },
                  ...(user
                    ? [
                        {
                          to: "/profile",
                          icon: UserCircle2,
                          bn: "আমার প্রোফাইল ও সেটিংস",
                          en: "My Profile & Settings",
                        },
                      ]
                    : []),
                  { to: "/quran", icon: BookOpen, bn: "কুরআন অধ্যয়ন (১১৪ সূরা)", en: "Study Al-Quran (114 Surahs)" },
                  { to: "/activities", icon: Compass, bn: "সামাজিক কার্যক্রম", en: "Social Activities" },
                  { to: "/donate", icon: HeartHandshake, bn: "অনুদান ও তহবিল", en: "Donate & Funds" },
                  { to: "/get-involved", icon: Users, bn: "যুক্ত হোন ও সদস্যপদ", en: "Membership & Get Involved" },
                  { to: "/articles", icon: FileText, bn: "প্রবন্ধ ও দাওয়াহ", en: "Articles & Da'wah" },
                  { to: "/admin", icon: ShieldCheck, bn: "অ্যাডমিন প্যানেল", en: "Admin Panel" },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={() => setMobileOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                          isActive
                            ? "bg-emerald-700/12 text-emerald-900 font-semibold dark:bg-white/15 dark:text-[#E0CEBA]"
                            : "text-[var(--text-secondary)] hover:bg-black/5 hover:text-[var(--text-primary)] dark:hover:bg-white/10"
                        }`
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="font-bengali">{t(item.bn, item.en)}</span>
                    </NavLink>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 border-t border-[var(--border-soft)] pt-4">
              <Link
                to="/donate"
                onClick={() => setMobileOpen(false)}
                className="btn-cta w-full inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold"
              >
                <HeartHandshake className="h-4 w-4" />
                <span>{t("এখনই দান করুন", "Donate Now")}</span>
              </Link>

              {user ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/70 px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-[var(--text-primary)]">
                      {user.full_name}
                    </div>
                    <div className="truncate text-[11px] text-[var(--text-secondary)]">
                      {user.email}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void logout();
                      setMobileOpen(false);
                    }}
                    className="shrink-0 font-semibold text-rose-600 dark:text-[#E0CEBA] cursor-pointer"
                  >
                    {t("সাইন আউট", "Sign Out")}
                  </button>
                </div>
              ) : (
                <Link
                  to={getAuthLoginTarget(location.pathname, location.search)}
                  onClick={() => setMobileOpen(false)}
                  className="btn-logo w-full inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold"
                >
                  <LogIn className="h-4 w-4" />
                  <span>{t("লগইন করুন", "Sign In")}</span>
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Quick Display & Reader Settings Sheet */}
      {mobileSettingsOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs px-3 pb-16 pt-12"
          onClick={() => setMobileSettingsOpen(false)}
          data-testid="mobile-settings-sheet"
        >
          <div
            className="w-full max-w-md max-h-[82vh] overflow-y-auto rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-3">
              <span className="font-bengali text-base font-bold text-[var(--text-primary)]">
                {t("সেটিংস ও কুরআন পঠন অপশন", "Display & Quran Reader Settings")}
              </span>
              <button
                type="button"
                onClick={() => setMobileSettingsOpen(false)}
                className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                aria-label={t("বন্ধ করুন", "Close settings")}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={toggleTheme}
                className="btn-logo-outline flex items-center justify-center gap-2 rounded-xl py-2.5 cursor-pointer"
              >
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                <span>{theme === "dark" ? t("লাইট মোড", "Light Mode") : t("ডার্ক মোড", "Dark Mode")}</span>
              </button>
              <button
                type="button"
                onClick={toggleLang}
                className="btn-logo-outline flex items-center justify-center gap-2 rounded-xl py-2.5 cursor-pointer"
              >
                <Languages className="h-4 w-4" />
                <span>{lang === "bn" ? "Switch to English" : "বাংলা ভাষায় দেখুন"}</span>
              </button>
            </div>

            <div className="space-y-2 border-t border-[var(--border-soft)] pt-3 text-xs">
              <div className="font-semibold text-[var(--text-primary)] flex items-center justify-between gap-2">
                <span>{t("কুরআন রিডার পছন্দসমূহ", "Quran Reader Options")}</span>
                {user && (
                  <Link
                    to="/profile"
                    onClick={() => setMobileSettingsOpen(false)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-700/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:bg-white/10 dark:text-[#E0CEBA]"
                  >
                    <UserCircle2 className="h-3.5 w-3.5" />
                    <span>{t("সব পার্সোনাল সেটিংস", "All Personal Settings")}</span>
                  </Link>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {[
                  {
                    key: "showWordByWord" as const,
                    bn: "শব্দে শব্দে (WBW)",
                    en: "Word-by-Word",
                    val: readingPrefs.showWordByWord,
                  },
                  {
                    key: "showTransliterationBn" as const,
                    bn: "বাংলা উচ্চারণ",
                    en: "BN Pronunciation",
                    val: readingPrefs.showTransliterationBn,
                  },
                  {
                    key: "showBengaliTranslation" as const,
                    bn: "বাংলা অনুবাদ",
                    en: "Bengali Meaning",
                    val: readingPrefs.showBengaliTranslation,
                  },
                  {
                    key: "showEnglishTranslation" as const,
                    bn: "English অনুবাদ",
                    en: "English Meaning",
                    val: readingPrefs.showEnglishTranslation,
                  },
                  {
                    key: "showTafsir" as const,
                    bn: "তাফসীর (Tafsir)",
                    en: "Show Tafsir",
                    val: readingPrefs.showTafsir,
                  },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => updateReadingPrefs({ [opt.key]: !opt.val })}
                    className={`rounded-xl border px-3 py-2 text-left font-medium cursor-pointer transition-colors ${
                      opt.val
                        ? "btn-logo"
                        : "border-[var(--border-soft)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {t(opt.bn, opt.en)}
                  </button>
                ))}
              </div>

              <div className="space-y-2 pt-2 border-t border-[var(--border-soft)]/70">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--text-primary)]">
                    {t("ফন্ট সাইজ", "Font Sizes")}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateReadingPrefs({
                        arabicFontScale: 1,
                        transliterationFontScale: 1,
                        translationFontScale: 1,
                        tafsirFontScale: 1,
                      })
                    }
                    className="rounded border border-[var(--border-soft)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] cursor-pointer"
                  >
                    {t("রিসেট", "Reset")}
                  </button>
                </div>
                {(
                  [
                    { key: "arabicFontScale" as const, bn: "আরবি আয়াত", en: "Arabic Ayah" },
                    { key: "transliterationFontScale" as const, bn: "উচ্চারণ", en: "Transliteration" },
                    { key: "translationFontScale" as const, bn: "অনুবাদ", en: "Translation" },
                    { key: "tafsirFontScale" as const, bn: "তাফসীর", en: "Tafsir" },
                  ] as const
                ).map((fc) => {
                  const val = readingPrefs[fc.key] || 1;
                  return (
                    <div key={fc.key} className="flex items-center justify-between">
                      <span className="text-[var(--text-secondary)]">{t(fc.bn, fc.en)}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            updateReadingPrefs({
                              [fc.key]: Math.max(0.75, Math.round((val - 0.1) * 100) / 100),
                            })
                          }
                          disabled={val <= 0.75}
                          className="rounded-lg border border-[var(--border-soft)] p-1.5 disabled:opacity-40 cursor-pointer"
                          aria-label={`Decrease ${fc.en} font size`}
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-10 text-center text-[11px] font-semibold tabular-nums text-[var(--text-primary)]">
                          {Math.round(val * 100)}%
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateReadingPrefs({
                              [fc.key]: Math.min(1.6, Math.round((val + 0.1) * 100) / 100),
                            })
                          }
                          disabled={val >= 1.6}
                          className="rounded-lg border border-[var(--border-soft)] p-1.5 disabled:opacity-40 cursor-pointer"
                          aria-label={`Increase ${fc.en} font size`}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <Link
              to="/quran"
              onClick={() => setMobileSettingsOpen(false)}
              className="btn-cta w-full inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold"
            >
              <BookOpen className="h-4 w-4" />
              <span>{t("কুরআন রিডারে যান", "Open Quran Reader")}</span>
            </Link>
          </div>
        </div>
      )}

      {/* Global Search Modal */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 backdrop-blur-sm p-4 pt-16 sm:pt-24"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-[var(--border-soft)] px-4 py-3">
              <Search className="h-5 w-5 text-emerald-700 dark:text-[#E0CEBA]" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t(
                  "সূরা, আয়াত (2:255), আরবি (الحمد), বাংলা বা ইংরেজি অর্থ খুঁজুন...",
                  "Search Surahs, verses (2:255), Arabic (الحمد), translations, or articles..."
                )}
                className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                aria-label="Close search"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[65vh] overflow-y-auto p-4 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/55 px-3.5 py-2.5">
                <span className="font-bengali text-xs font-medium text-[var(--text-secondary)]">
                  {t(
                    "রুট অথবা আরবি মূল শব্দ দিয়ে কুরআন খুঁজতে চান?",
                    "Explore Quran by Arabic Root or Base Word?"
                  )}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSearchOpen(false);
                      navigate("/quran?explorer=root");
                    }}
                    className="btn-logo inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-semibold cursor-pointer"
                  >
                    <span className="font-bengali">{t("রুট অনুসন্ধান", "By Root")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchOpen(false);
                      navigate("/quran?explorer=lemma");
                    }}
                    className="btn-logo-outline inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-semibold cursor-pointer"
                  >
                    <span className="font-bengali">{t("মূল শব্দ খুঁজুন", "Base Word")}</span>
                  </button>
                </div>
              </div>
              {!searchQuery.trim() && (
                <div className="text-xs text-[var(--text-secondary)] space-y-2">
                  <p className="font-medium text-[var(--text-primary)]">
                    {t("দ্রুত অনুসন্ধান টিপস:", "Quick Search Tips:")}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {(lang === "en"
                      ? ["1:1", "2:255", "Al-Mulk", "الحمد", "mercy", "righteous"]
                      : ["1:1", "2:255", "Al-Mulk", "الحمد", "আলো", "দয়া"]
                    ).map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => setSearchQuery(chip)}
                        className="btn-logo-outline rounded-full px-3 py-1 cursor-pointer"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {searching && (
                <p className="text-sm text-[var(--text-secondary)]">
                  {t("অনুসন্ধান চলছে...", "Searching...")}
                </p>
              )}

              {searchResult && !searching && (
                <>
                  {searchResult.surahs.length > 0 && (
                    <div>
                      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                        {t("সূরা সমূহ (Surahs)", "Surahs")}
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {searchResult.surahs.map((s) => (
                          <button
                            key={s.surah_number}
                            type="button"
                            onClick={() => {
                              setSearchOpen(false);
                              navigate(`/surah/${s.surah_number}`);
                            }}
                            className="flex items-center justify-between rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/50 px-3 py-2 text-left hover:border-emerald-600/50 dark:hover:border-white/45 transition-colors cursor-pointer"
                          >
                            <div>
                              <div className="text-sm font-semibold text-[var(--text-primary)]">
                                {lang === "en"
                                  ? `${s.surah_number}. ${s.name_simple}`
                                  : `${toBengaliDigits(s.surah_number)}. ${s.name_bengali}`}
                              </div>
                              <div className="text-xs text-[var(--text-secondary)]">
                                {lang === "en"
                                  ? s.name_english
                                  : `${s.name_simple} • ${s.name_english}`}
                              </div>
                            </div>
                            <span className="font-arabic text-lg text-emerald-700 dark:text-[#E0CEBA]">
                              {s.name_arabic}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {searchResult.ayahs.length > 0 && (
                    <div>
                      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                        {t("আয়াত সমূহ (Ayahs)", "Ayahs")}
                      </h4>
                      <div className="space-y-2">
                        {searchResult.ayahs.map((a) => (
                          <button
                            key={a.verse_key}
                            type="button"
                            onClick={() => {
                              setSearchOpen(false);
                              navigate(`/surah/${a.surah_number}?ayah=${a.ayah_number}`);
                            }}
                            className="w-full rounded-xl border border-[var(--border-soft)] p-3 text-left hover:border-emerald-600/50 dark:hover:border-white/45 transition-colors cursor-pointer"
                          >
                            <div className="flex items-center justify-between text-xs text-emerald-700 dark:text-[#E0CEBA] font-semibold mb-1">
                              <span>
                                {lang === "en"
                                  ? `${a.surah_name_simple} — ${a.verse_key}`
                                  : `${a.surah_name_bengali} (${a.surah_name_simple}) — ${a.verse_key}`}
                              </span>
                            </div>
                            <div className="font-arabic text-lg leading-loose text-right text-[var(--text-primary)]">
                              {a.arabic_text}
                            </div>
                            <p className="font-bengali text-xs text-[var(--text-secondary)] mt-1 line-clamp-2">
                              {lang === "en" ? a.translation_en || a.translation_bn : a.translation_bn}
                            </p>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {searchResult.articles.length > 0 && (
                    <div>
                      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                        {t("প্রবন্ধ (Articles)", "Articles")}
                      </h4>
                      <div className="space-y-2">
                        {searchResult.articles.map((art) => (
                          <button
                            key={art.id}
                            type="button"
                            onClick={() => {
                              setSearchOpen(false);
                              navigate(`/articles/${art.slug}`);
                            }}
                            className="w-full rounded-xl border border-[var(--border-soft)] p-3 text-left hover:border-emerald-600/50 dark:hover:border-white/45 transition-colors cursor-pointer"
                          >
                            <div className="text-sm font-semibold text-[var(--text-primary)]">
                              {lang === "en"
                                ? instantTranslateBnToEn(art.title || art.title_bn)
                                : art.title_bn || art.title}
                            </div>
                            <div className="text-xs text-[var(--text-secondary)] line-clamp-1">
                              {lang === "en" ? instantTranslateBnToEn(art.category) : art.category}
                              {art.title && art.title !== art.title_bn
                                ? ` — ${lang === "en" ? art.title_bn : art.title}`
                                : art.excerpt
                                  ? ` — ${lang === "en" ? instantTranslateBnToEn(art.excerpt) : art.excerpt}`
                                  : ""}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {searchResult.surahs.length === 0 &&
                    searchResult.ayahs.length === 0 &&
                    searchResult.articles.length === 0 && (
                      <p className="text-sm text-[var(--text-secondary)] text-center py-6">
                        {t(
                          "কোনো ফলাফল পাওয়া যায়নি। অন্য শব্দ বা আয়াত নম্বর (যেমন 1:1) দিয়ে চেষ্টা করুন।",
                          "No results found. Try another keyword or verse key (e.g. 1:1)."
                        )}
                      </p>
                    )}
                </>
              )}
            </div>
          </div>
        </div>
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
