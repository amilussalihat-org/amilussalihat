import { useEffect, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import {
  BookOpen,
  FileText,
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
        ? "bg-emerald-700/10 text-emerald-800 dark:bg-teal-400/15 dark:text-teal-300"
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
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-700 to-teal-800 text-amber-200 shadow-sm ring-1 ring-amber-400/30 dark:from-teal-500 dark:to-emerald-700 dark:text-slate-950">
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5 fill-current"
                aria-hidden="true"
              >
                <path d="M12 2l2.4 4.8 5.3.8-3.8 3.7.9 5.3L12 14l-4.8 2.6.9-5.3L4.3 7.6l5.3-.8L12 2z" />
              </svg>
            </div>
            <div className="leading-tight">
              <div className="font-bengali text-lg font-bold tracking-tight text-[var(--text-primary)] group-hover:text-emerald-700 dark:group-hover:text-teal-300 transition-colors">
                আমিলুস সালিহাত
              </div>
              <div className="text-[11px] font-semibold uppercase tracking-widest text-amber-700 dark:text-amber-400">
                Amilus Salihat
              </div>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1" aria-label="Main navigation">
            <NavLink to="/" end className={navLinkClass}>
              <BookOpen className="h-4 w-4" />
              <span>কুরআন</span>
              <span className="text-xs opacity-70">Quran</span>
            </NavLink>
            <NavLink to="/articles" className={navLinkClass}>
              <FileText className="h-4 w-4" />
              <span>প্রবন্ধ</span>
              <span className="text-xs opacity-70">Articles</span>
            </NavLink>
            <NavLink to="/membership" className={navLinkClass}>
              <Users className="h-4 w-4" />
              <span>সদস্যপদ</span>
              <span className="text-xs opacity-70">Membership</span>
            </NavLink>
            <NavLink to="/admin" className={navLinkClass}>
              <ShieldCheck className="h-4 w-4" />
              <span>অ্যাডমিন</span>
              <span className="text-xs opacity-70">Admin</span>
            </NavLink>
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/70 px-3 py-1.5 text-sm text-[var(--text-secondary)] hover:border-emerald-600/40 hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              aria-label="Search Quran and articles"
            >
              <Search className="h-4 w-4" />
              <span className="hidden sm:inline font-bengali">খুঁজুন...</span>
              <kbd className="hidden lg:inline-block rounded bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-mono border border-[var(--border-soft)]">
                Ctrl K
              </kbd>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/70 text-[var(--text-primary)] hover:border-emerald-600/40 transition-colors cursor-pointer"
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              title={theme === "dark" ? "Light Mode" : "Dark Mode"}
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-emerald-800" />
              )}
            </button>

            {user && (
              <div className="hidden sm:flex items-center gap-1.5 rounded-xl border border-emerald-600/25 bg-emerald-700/10 px-2.5 py-1 text-xs font-medium text-emerald-800 dark:border-teal-400/30 dark:bg-teal-400/10 dark:text-teal-200">
                <UserCheck className="h-3.5 w-3.5" />
                <span className="max-w-[110px] truncate">{user.full_name}</span>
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
              className="md:hidden inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-soft)] text-[var(--text-primary)] cursor-pointer"
              aria-label="Toggle navigation menu"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="md:hidden border-t border-[var(--border-soft)] bg-[var(--bg-surface)] px-4 py-3 space-y-1">
            <NavLink
              to="/"
              end
              onClick={() => setMobileOpen(false)}
              className={navLinkClass}
            >
              <BookOpen className="h-4 w-4" />
              <span>কুরআন (Quran)</span>
            </NavLink>
            <NavLink
              to="/articles"
              onClick={() => setMobileOpen(false)}
              className={navLinkClass}
            >
              <FileText className="h-4 w-4" />
              <span>প্রবন্ধ (Articles)</span>
            </NavLink>
            <NavLink
              to="/membership"
              onClick={() => setMobileOpen(false)}
              className={navLinkClass}
            >
              <Users className="h-4 w-4" />
              <span>সদস্যপদ (Membership & Subscribe)</span>
            </NavLink>
            <NavLink
              to="/admin"
              onClick={() => setMobileOpen(false)}
              className={navLinkClass}
            >
              <ShieldCheck className="h-4 w-4" />
              <span>অ্যাডমিন প্যানেল (Admin)</span>
            </NavLink>
            {user && (
              <div className="flex items-center justify-between pt-2 border-t border-[var(--border-soft)] text-xs text-[var(--text-secondary)]">
                <span>Signed in: {user.email}</span>
                <button
                  type="button"
                  onClick={() => {
                    void logout();
                    setMobileOpen(false);
                  }}
                  className="text-rose-600 dark:text-rose-400 font-medium"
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
              <Search className="h-5 w-5 text-emerald-700 dark:text-teal-300" />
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
                        className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-1 hover:border-emerald-600/40 cursor-pointer"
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
                            className="flex items-center justify-between rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/50 px-3 py-2 text-left hover:border-emerald-600/50 cursor-pointer"
                          >
                            <div>
                              <div className="text-sm font-semibold text-[var(--text-primary)]">
                                {toBengaliDigits(s.surah_number)}. {s.name_bengali}
                              </div>
                              <div className="text-xs text-[var(--text-secondary)]">
                                {s.name_simple} • {s.name_english}
                              </div>
                            </div>
                            <span className="font-arabic text-lg text-emerald-700 dark:text-teal-300">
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
                            className="w-full rounded-xl border border-[var(--border-soft)] p-3 text-left hover:border-emerald-600/50 cursor-pointer"
                          >
                            <div className="flex items-center justify-between text-xs text-emerald-700 dark:text-teal-300 font-semibold mb-1">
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
                            className="w-full rounded-xl border border-[var(--border-soft)] p-3 text-left hover:border-emerald-600/50 cursor-pointer"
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
