import { Link, NavLink } from "react-router-dom";
import {
  BookOpen,
  Compass,
  FileText,
  HeartHandshake,
  Home,
  Languages,
  LogIn,
  Minus,
  Moon,
  PenTool,
  Plus,
  ShieldCheck,
  Sun,
  UserCircle2,
  Users,
  X,
} from "lucide-react";
import { useApp, usePageCopy } from "../context/AppContext";

export function MobileHeaderSheets({
  mobileOpen,
  setMobileOpen,
  mobileSettingsOpen,
  setMobileSettingsOpen,
  authLoginTarget,
}: {
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
  mobileSettingsOpen: boolean;
  setMobileSettingsOpen: (open: boolean) => void;
  authLoginTarget: string;
}) {
  const {
    theme,
    toggleTheme,
    lang,
    toggleLang,
    user,
    logout,
    readingPrefs,
    updateReadingPrefs,
    navPages,
  } = useApp();
  const t = usePageCopy("header");

  return (
    <>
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
                  {
                    to: "/author",
                    icon: PenTool,
                    bn:
                      user?.role === "author" || user?.role === "admin"
                        ? "লেখক প্যানেল (পোস্ট লিখুন)"
                        : "লেখক ও লেখকবৃন্দ",
                    en:
                      user?.role === "author" || user?.role === "admin"
                        ? "Author Studio (Write Post)"
                        : "Authors & Writers",
                  },
                  ...(user?.role === "admin"
                    ? [{ to: "/admin", icon: ShieldCheck, bn: "অ্যাডমিন প্যানেল", en: "Admin Panel" }]
                    : []),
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
                {navPages
                  .filter((p) => Number(p.show_in_header) === 1)
                  .map((page) => (
                    <NavLink
                      key={page.slug}
                      to={`/p/${page.slug}`}
                      onClick={() => setMobileOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                          isActive
                            ? "bg-emerald-700/12 text-emerald-900 font-semibold dark:bg-white/15 dark:text-[#E0CEBA]"
                            : "text-[var(--text-secondary)] hover:bg-black/5 hover:text-[var(--text-primary)] dark:hover:bg-white/10"
                        }`
                      }
                    >
                      <FileText className="h-4 w-4 shrink-0" />
                      <span className="font-bengali">
                        {lang === "en" ? page.title_en || page.title_bn : page.title_bn || page.title_en}
                      </span>
                    </NavLink>
                  ))}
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
                  to={authLoginTarget}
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
    </>
  );
}
