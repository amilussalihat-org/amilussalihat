import { useEffect, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import {
  BookOpen,
  Compass,
  FileText,
  HeartHandshake,
  Home,
  LogOut,
  Menu,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import type { QuranSearchResult } from "../../shared/types";
import { toBengaliDigits } from "../../shared/transliteration";
import { useApp } from "../context/AppContext";
import { apiFetch } from "../lib/api";

export function Header() {
  const { theme, toggleTheme, user, logout } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResult, setSearchResult] = useState<QuranSearchResult | null>(null);
  const [searching, setSearching] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!searchOpen) return;
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResult(null);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await apiFetch<QuranSearchResult>(
          `/api/search?q=${encodeURIComponent(trimmed)}`
        );
        setSearchResult(res);
      } catch {
        setSearchResult(null);
      } finally {
        setSearching(false);
      }
    }, 260);
    return () => clearTimeout(timer);
  }, [searchQuery, searchOpen]);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
      isActive
        ? "bg-emerald-700/10 text-emerald-800 dark:bg-white/10 dark:text-[#E0CEBA] dark:border dark:border-white/25"
        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/5"
    }`;

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[var(--border-soft)] bg-[var(--bg-surface)]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          {/* Brand */}
          <Link
            to="/"
            className="flex items-center gap-3 group"
            onClick={() => setMobileOpen(false)}
          >
            <img
              src="/logo.jpg"
              alt="আমিলুস সালিহাত (Amilus Salihat) লোগো"
              width={44}
              height={44}
              className="h-10 w-10 sm:h-11 sm:w-11 shrink-0 rounded-xl object-cover shadow-sm ring-1 ring-amber-500/40 dark:ring-white/30 transition-transform duration-200 group-hover:scale-105"
            />
            <div className="leading-tight">
              <div className="font-bengali text-lg font-bold tracking-tight text-[var(--text-primary)] group-hover:text-emerald-700 dark:group-hover:text-[#E0CEBA] transition-colors">
                আমিলুস সালিহাত
              </div>
              <div className="text-[11px] font-semibold uppercase tracking-widest text-amber-700 dark:text-[#E0CEBA]">
                Amilus Salihat
              </div>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-0.5" aria-label="Main navigation">
            <NavLink to="/" end className={navLinkClass}>
              <Home className="h-3.5 w-3.5" />
              <span>হোম</span>
            </NavLink>
            <NavLink to="/quran" className={navLinkClass}>
              <BookOpen className="h-3.5 w-3.5" />
              <span>কুরআন</span>
            </NavLink>
            <NavLink to="/activities" className={navLinkClass}>
              <Compass className="h-3.5 w-3.5" />
              <span>কার্যক্রম</span>
            </NavLink>
            <NavLink to="/donate" className={navLinkClass}>
              <HeartHandshake className="h-3.5 w-3.5" />
              <span>তহবিল</span>
            </NavLink>
            <NavLink to="/get-involved" className={navLinkClass}>
              <Users className="h-3.5 w-3.5" />
              <span>যুক্ত হোন</span>
            </NavLink>
            <NavLink to="/articles" className={navLinkClass}>
              <FileText className="h-3.5 w-3.5" />
              <span>প্রবন্ধ</span>
            </NavLink>
            <NavLink to="/admin" className={navLinkClass}>
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>অ্যাডমিন</span>
            </NavLink>
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="btn-logo-outline inline-flex items-center gap-2 rounded-xl px-2.5 sm:px-3 py-1.5 text-sm cursor-pointer"
              aria-label="Search Quran and articles"
            >
              <Search className="h-4 w-4" />
              <span className="hidden xl:inline font-bengali">খুঁজুন...</span>
              <kbd className="hidden xl:inline-block rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-mono border border-[var(--border-soft)]">
                Ctrl K
              </kbd>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="btn-logo-outline inline-flex h-9 w-9 items-center justify-center rounded-xl cursor-pointer"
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
              className="btn-cta hidden sm:inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
            >
              <HeartHandshake className="h-3.5 w-3.5" />
              <span>দান করুন</span>
            </Link>

            {user && (
              <div className="hidden xl:flex items-center gap-1.5 rounded-xl border border-emerald-600/25 bg-emerald-700/10 px-2.5 py-1 text-xs font-medium text-emerald-800 dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]">
                <UserCheck className="h-3.5 w-3.5" />
                <span className="max-w-[96px] truncate">{user.full_name}</span>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="ml-1 rounded p-0.5 hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="h-3 w-3" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-soft)] text-[var(--text-primary)] cursor-pointer"
              aria-label="Toggle navigation menu"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="lg:hidden border-t border-[var(--border-soft)] bg-[var(--bg-surface)] px-4 py-3 space-y-1">
            <NavLink to="/" end onClick={() => setMobileOpen(false)} className={navLinkClass}>
              <Home className="h-4 w-4" />
              <span>হোম (Home)</span>
            </NavLink>
            <NavLink to="/quran" onClick={() => setMobileOpen(false)} className={navLinkClass}>
              <BookOpen className="h-4 w-4" />
              <span>কুরআন অধ্যয়ন (১১৪ সূরা)</span>
            </NavLink>
            <NavLink to="/activities" onClick={() => setMobileOpen(false)} className={navLinkClass}>
              <Compass className="h-4 w-4" />
              <span>সামাজিক কার্যক্রম (Activities)</span>
            </NavLink>
            <NavLink to="/donate" onClick={() => setMobileOpen(false)} className={navLinkClass}>
              <HeartHandshake className="h-4 w-4" />
              <span>অনুদান ও তহবিল (Donate)</span>
            </NavLink>
            <NavLink to="/get-involved" onClick={() => setMobileOpen(false)} className={navLinkClass}>
              <Users className="h-4 w-4" />
              <span>যুক্ত হোন ও সদস্যপদ (Get Involved)</span>
            </NavLink>
            <NavLink to="/articles" onClick={() => setMobileOpen(false)} className={navLinkClass}>
              <FileText className="h-4 w-4" />
              <span>প্রবন্ধ ও দাওয়াহ (Articles)</span>
            </NavLink>
            <NavLink to="/admin" onClick={() => setMobileOpen(false)} className={navLinkClass}>
              <ShieldCheck className="h-4 w-4" />
              <span>অ্যাডমিন প্যানেল (Admin)</span>
            </NavLink>
            <div className="pt-2">
              <Link
                to="/donate"
                onClick={() => setMobileOpen(false)}
                className="btn-cta w-full inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold"
              >
                <HeartHandshake className="h-4 w-4" />
                <span>এখনই দান করুন</span>
              </Link>
            </div>
            {user && (
              <div className="flex items-center justify-between pt-2 border-t border-[var(--border-soft)] text-xs text-[var(--text-secondary)]">
                <span>Signed in: {user.email}</span>
                <button
                  type="button"
                  onClick={() => {
                    void logout();
                    setMobileOpen(false);
                  }}
                  className="text-rose-600 dark:text-[#E0CEBA] dark:underline font-medium"
                >
                  Sign Out
                </button>
              </div>
            )}
          </div>
        )}
      </header>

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
                placeholder="সূরা, আয়াত (যেমন 2:255 বা 1:1), বাংলা/ইংরেজি অর্থ বা প্রবন্ধ খুঁজুন..."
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
              {!searchQuery.trim() && (
                <div className="text-xs text-[var(--text-secondary)] space-y-2">
                  <p className="font-medium text-[var(--text-primary)]">
                    দ্রুত অনুসন্ধান টিপস / Quick Search Tips:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {["1:1", "2:255", "Al-Mulk", "আলো", "mercy", "সালিহাত"].map((chip) => (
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
                <p className="text-sm text-[var(--text-secondary)]">অনুসন্ধান চলছে...</p>
              )}

              {searchResult && !searching && (
                <>
                  {searchResult.surahs.length > 0 && (
                    <div>
                      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                        সূরা সমূহ (Surahs)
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
                                {toBengaliDigits(s.surah_number)}. {s.name_bengali}
                              </div>
                              <div className="text-xs text-[var(--text-secondary)]">
                                {s.name_simple} • {s.name_english}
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
                        আয়াত সমূহ (Ayahs)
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
                                {a.surah_name_bengali} ({a.surah_name_simple}) — {a.verse_key}
                              </span>
                            </div>
                            <div className="font-arabic text-lg leading-loose text-right text-[var(--text-primary)]">
                              {a.arabic_text}
                            </div>
                            <p className="font-bengali text-xs text-[var(--text-secondary)] mt-1 line-clamp-2">
                              {a.translation_bn}
                            </p>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {searchResult.articles.length > 0 && (
                    <div>
                      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                        প্রবন্ধ (Articles)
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
                              {art.title_bn || art.title}
                            </div>
                            <div className="text-xs text-[var(--text-secondary)]">
                              {art.category} — {art.title}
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
                        কোনো ফলাফল পাওয়া যায়নি। অন্য শব্দ বা আয়াত নম্বর (যেমন 1:1) দিয়ে চেষ্টা করুন।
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
