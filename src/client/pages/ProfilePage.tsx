import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  Bookmark,
  BookOpen,
  Check,
  Cloud,
  Globe,
  KeyRound,
  LogIn,
  LogOut,
  Minus,
  Moon,
  PenTool,
  Plus,
  RotateCcw,
  Save,
  Shield,
  SlidersHorizontal,
  Sun,
  Trash2,
  UserCircle2,
  UserPlus,
  Volume2,
} from "lucide-react";
import type {
  MemberBookmark,
  MemberProfile,
  MembershipTier,
  TafsirSourceKey,
} from "../../shared/types";
import { DEFAULT_READING_PREFS, clampFontScale } from "../../shared/personal-settings";
import { useApp, usePageCopy } from "../context/AppContext";
import { apiFetch } from "../lib/api";
import { localizeDigits } from "../lib/translate-runtime";
import { QURAN_RECITERS } from "../lib/quran-audio";

const TAFSIR_OPTIONS: readonly { key: TafsirSourceKey; bn: string; en: string }[] = [
  { key: "amilus_tafsir", bn: "তাফসীর আমিলুস সালিহাত", en: "Tafsir Amilus Salihat" },
  { key: "ibn_kathir", bn: "তাফসীর ইবনে কাসীর", en: "Tafsir Ibn Kathir" },
  { key: "jalalayn", bn: "তাফসীর আল-জালালাইন", en: "Tafsir Al-Jalalayn" },
];

const BN_TRANSLATION_OPTIONS: readonly { slug: string; bn: string; en: string }[] = [
  { slug: "amilus_bn", bn: "আমিলুস সালিহাত", en: "Amilus Salihat (BN)" },
  { slug: "taisirul", bn: "তায়সীরুল কুরআন", en: "Taisirul Quran" },
  { slug: "mujibur", bn: "শায়খ মুজিবুর রহমান", en: "Sheikh Mujibur Rahman" },
  { slug: "rawai", bn: "রাওয়াই আল-বায়ান", en: "Rawai Al-bayan" },
  { slug: "zakaria", bn: "ড. আবু বকর যাকারিয়া", en: "Dr. Abu Bakr Zakaria" },
];

const EN_TRANSLATION_OPTIONS: readonly { slug: string; bn: string; en: string }[] = [
  { slug: "amilus_en", bn: "আমিলুস সালিহাত (EN)", en: "Amilus Salihat (EN)" },
  { slug: "saheeh", bn: "সহীহ ইন্টারন্যাশনাল", en: "Saheeh International" },
  { slug: "haleem", bn: "আবদেল হালিম", en: "M.A.S. Abdel Haleem" },
  { slug: "usmani", bn: "মুফতী তাকী উসমানী", en: "Mufti Taqi Usmani" },
  { slug: "yusufali", bn: "আবদুল্লাহ ইউসুফ আলী", en: "A. Yusuf Ali" },
];

const FONT_CONTROLS = [
  { key: "arabicFontScale" as const, bn: "আরবি আয়াত", en: "Arabic Ayah" },
  { key: "transliterationFontScale" as const, bn: "উচ্চারণ", en: "Transliteration" },
  { key: "translationFontScale" as const, bn: "অনুবাদ", en: "Translation" },
  { key: "tafsirFontScale" as const, bn: "তাফসীর", en: "Tafsir" },
];

export function ProfilePage() {
  const {
    user,
    setUser,
    authLoading,
    refreshAuth,
    logout,
    theme,
    setTheme,
    lang,
    setLang,
    reciterId,
    setReciterId,
    readingPrefs,
    updateReadingPrefs,
    savePersonalSettings,
    resetPersonalSettings,
    settingsSyncStatus,
  } = useApp();
  const t = usePageCopy("profile");

  const [bookmarks, setBookmarks] = useState<MemberBookmark[]>([]);
  const [bookmarksLoading, setBookmarksLoading] = useState(false);

  const [profileName, setProfileName] = useState("");
  const [profileBio, setProfileBio] = useState("");
  const [profileTier, setProfileTier] = useState<MembershipTier>("free");
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [explicitSettingsSaved, setExplicitSettingsSaved] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setBookmarks([]);
      return;
    }
    setProfileName(user.full_name);
    setProfileBio(user.bio ?? "");
    setProfileTier(user.membership_tier);
    setBookmarksLoading(true);
    apiFetch<{ bookmarks: MemberBookmark[] }>("/api/member/bookmarks")
      .then((res) => setBookmarks(res.bookmarks))
      .catch(() => setBookmarks([]))
      .finally(() => setBookmarksLoading(false));
  }, [user]);

  async function handleSaveAllSettings() {
    setExplicitSettingsSaved(false);
    await savePersonalSettings({
      theme,
      lang,
      reciterId,
      readingPrefs,
    });
    setExplicitSettingsSaved(true);
    setTimeout(() => setExplicitSettingsSaved(false), 3000);
  }

  async function handleResetPersonalSettings() {
    setExplicitSettingsSaved(false);
    await resetPersonalSettings();
    setExplicitSettingsSaved(true);
    setTimeout(() => setExplicitSettingsSaved(false), 3000);
  }

  async function handleProfileSave(e: FormEvent) {
    e.preventDefault();
    setProfileSaved(false);
    setProfileError(null);
    setProfileSaving(true);
    try {
      await apiFetch<{ user: MemberProfile }>("/api/member/profile", {
        method: "PATCH",
        body: JSON.stringify({
          full_name: profileName,
          bio: profileBio,
          membership_tier: profileTier,
        }),
      });
      await refreshAuth();
      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 3000);
    } catch (err) {
      setProfileError(
        err instanceof Error
          ? err.message
          : t("প্রোফাইল আপডেট করা যায়নি।", "Could not update profile.")
      );
    } finally {
      setProfileSaving(false);
    }
  }

  async function handlePasswordUpdate(e: FormEvent) {
    e.preventDefault();
    setPasswordError(null);
    setPasswordMessage(null);
    if (newPassword !== confirmNewPassword) {
      setPasswordError(
        t("নতুন পাসওয়ার্ড দু'টি মেলেনি।", "New password fields do not match.")
      );
      return;
    }
    setPasswordSaving(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string; user: MemberProfile }>(
        "/api/auth/change-password",
        {
          method: "POST",
          body: JSON.stringify({
            current_password: currentPassword,
            new_password: newPassword,
          }),
        }
      );
      setUser(res.user);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setPasswordMessage(res.message);
      setTimeout(() => setPasswordMessage(null), 4000);
    } catch (err) {
      setPasswordError(
        err instanceof Error
          ? err.message
          : t("পাসওয়ার্ড আপডেট করা যায়নি।", "Could not update password.")
      );
    } finally {
      setPasswordSaving(false);
    }
  }

  async function removeBookmark(verseKey: string) {
    await apiFetch(`/api/member/bookmarks/${encodeURIComponent(verseKey)}`, {
      method: "DELETE",
    });
    setBookmarks((prev) => prev.filter((b) => b.verse_key !== verseKey));
  }

  function toggleSlugInList(
    key: "selectedBnTranslations" | "selectedEnTranslations",
    slug: string
  ) {
    const current = readingPrefs[key];
    const exists = current.includes(slug);
    if (exists && current.length === 1) return; // keep at least one translation active
    const next = exists ? current.filter((item) => item !== slug) : [...current, slug];
    updateReadingPrefs({ [key]: next });
  }

  function toggleTafsirSource(sourceKey: TafsirSourceKey) {
    const current = readingPrefs.selectedTafsirSources;
    const exists = current.includes(sourceKey);
    const next = exists ? current.filter((k) => k !== sourceKey) : [...current, sourceKey];
    updateReadingPrefs({ selectedTafsirSources: next });
  }

  function adjustFontScale(
    key: "arabicFontScale" | "transliterationFontScale" | "translationFontScale" | "tafsirFontScale",
    delta: number
  ) {
    const next = clampFontScale((readingPrefs[key] ?? 1) + delta);
    updateReadingPrefs({ [key]: next });
  }

  if (authLoading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-secondary)]">
          {t("আপনার প্রোফাইল ও পার্সোনাল সেটিংস লোড হচ্ছে...", "Loading your profile & personal settings...")}
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-8 text-center space-y-5 shadow-sm">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-700/10 text-emerald-800 dark:bg-white/10 dark:text-[#E0CEBA]">
            <UserCircle2 className="h-9 w-9" />
          </div>
          <div className="space-y-2">
            <h1 className="font-bengali text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
              {t("ব্যক্তিগত প্রোফাইল ও পার্সোনাল সেটিংস", "Member Profile & Personal Settings")}
            </h1>
            <p className="font-bengali text-sm text-[var(--text-secondary)] max-w-xl mx-auto">
              {t(
                "আপনার নিজস্ব থিম, ভাষা, কুরআনের ফন্ট সাইজ, তাফসীর সেটিংস এবং সংরক্ষিত বুকমার্কগুলো কেবল আপনার অ্যাকাউন্টের জন্য সংরক্ষণ করতে অনুগ্রহ করে সাইন-ইন করুন।",
                "Sign in to save and sync your personal theme, language, Quran typography sizes, tafsir choices, and bookmarks exclusively under your account."
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              to="/get-involved?auth=login&next=%2Fprofile"
              data-testid="profile-signin-cta"
              className="btn-logo inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
            >
              <LogIn className="h-4 w-4" />
              <span>{t("সাইন ইন করুন", "Sign In")}</span>
            </Link>
            <Link
              to="/get-involved?auth=register&next=%2Fprofile"
              className="btn-logo-outline inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
            >
              <UserPlus className="h-4 w-4" />
              <span>{t("নতুন অ্যাকাউন্ট খুলুন", "Create Account")}</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      {/* Header Banner */}
      <section className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-emerald-700/12 text-emerald-800 dark:bg-white/10 dark:text-[#E0CEBA]">
              {user.avatar_url ? (
                <img
                  src={user.avatar_url}
                  alt={user.full_name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <UserCircle2 className="h-8 w-8" />
              )}
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-bengali text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
                  {user.full_name}
                </h1>
                <span className="rounded-full bg-emerald-700/10 px-2.5 py-0.5 text-[11px] font-bold uppercase text-emerald-800 dark:border dark:border-white/20 dark:bg-white/10 dark:text-[#E0CEBA]">
                  {user.membership_tier} ({user.membership_status})
                </span>
                {user.role === "author" && (
                  <span className="rounded-full bg-emerald-700/15 px-2.5 py-0.5 text-[11px] font-bold uppercase text-emerald-800 dark:bg-white/15 dark:text-[#E0CEBA]">
                    AUTHOR
                  </span>
                )}
                {user.role === "admin" && (
                  <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase text-amber-800 dark:bg-white/15 dark:text-[#E0CEBA]">
                    ADMIN
                  </span>
                )}
                <span className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                  {user.auth_provider === "google" ? "Google" : t("ইমেইল", "Email")}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)]">{user.email}</p>
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2.5 py-0.5">
                  <Cloud className="h-3 w-3 text-emerald-700 dark:text-[#E0CEBA]" />
                  {settingsSyncStatus === "saving"
                    ? t("আপনার অ্যাকাউন্টে সেভ হচ্ছে...", "Saving to your account...")
                    : settingsSyncStatus === "error"
                      ? t("সিঙ্ক করতে সমস্যা হয়েছে", "Sync error — retry Save")
                      : t("সেটিংস শুধুমাত্র আপনার অ্যাকাউন্টের জন্য সংরক্ষিত", "Personal settings scoped strictly to your account")}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {(user.role === "author" || user.role === "admin") && (
              <Link
                to="/author"
                className="btn-logo inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
              >
                <PenTool className="h-3.5 w-3.5" />
                <span>{t("লেখক স্টুডিও (পোস্ট লিখুন)", "Author Studio")}</span>
              </Link>
            )}
            {user.role === "admin" && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-800 dark:border dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]"
              >
                <Shield className="h-3.5 w-3.5" />
                <span>{t("অ্যাডমিন প্যানেল", "Admin Panel")}</span>
              </Link>
            )}
            <Link
              to="/quran"
              className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>{t("কুরআন পড়ুন", "Read Quran")}</span>
            </Link>
            <button
              type="button"
              onClick={() => void logout()}
              data-testid="profile-signout-btn"
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-50/70 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-400/30 dark:bg-rose-950/30 dark:text-rose-200 dark:hover:bg-rose-950/50 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{t("সাইন আউট", "Sign Out")}</span>
            </button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left/Main Column: Personal Settings */}
        <div className="lg:col-span-7 space-y-6">
          {/* 1. Theme, Language, Reciter & Mode Defaults */}
          <section className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 sm:p-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-soft)] pb-4">
              <div>
                <h2 className="font-bengali text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <SlidersHorizontal className="h-5 w-5 text-emerald-700 dark:text-[#E0CEBA]" />
                  <span>{t("পার্সোনাল থিম, ভাষা ও অডিও সেটিংস", "Personal Theme, Language & Audio")}</span>
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  {t(
                    "এখান থেকে নির্বাচন করলে লগইন করা অবস্থায় প্রতিবার আপনার নিজস্ব ডিফল্ট চালু হবে।",
                    "Every time you sign in, these defaults apply automatically for your account alone."
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleResetPersonalSettings()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-soft)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t("ডিফল্ট রিসেট", "Reset All")}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Default Theme */}
              <div className="space-y-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/70 p-4">
                <div className="text-xs font-semibold text-[var(--text-secondary)]">
                  {t("ডিফল্ট থিম (Default Theme)", "Default Theme")}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="profile-theme-light"
                    onClick={() => setTheme("light")}
                    aria-pressed={theme === "light"}
                    className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold cursor-pointer border transition-colors ${
                      theme === "light"
                        ? "btn-logo border-transparent"
                        : "border-[var(--border-soft)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                    }`}
                  >
                    <Sun className="h-3.5 w-3.5" />
                    <span>{t("লাইট মোড", "Light")}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="profile-theme-dark"
                    onClick={() => setTheme("dark")}
                    aria-pressed={theme === "dark"}
                    className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold cursor-pointer border transition-colors ${
                      theme === "dark"
                        ? "btn-logo border-transparent"
                        : "border-[var(--border-soft)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                    }`}
                  >
                    <Moon className="h-3.5 w-3.5" />
                    <span>{t("ডার্ক মোড", "Dark")}</span>
                  </button>
                </div>
              </div>

              {/* Default Language */}
              <div className="space-y-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/70 p-4">
                <div className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                  <Globe className="h-3.5 w-3.5" />
                  <span>{t("ডিফল্ট ভাষা (Default Language)", "Default Language")}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="profile-lang-bn"
                    onClick={() => setLang("bn")}
                    aria-pressed={lang === "bn"}
                    className={`rounded-xl py-2 text-xs font-semibold cursor-pointer border transition-colors ${
                      lang === "bn"
                        ? "btn-logo border-transparent"
                        : "border-[var(--border-soft)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                    }`}
                  >
                    বাংলা (BN)
                  </button>
                  <button
                    type="button"
                    data-testid="profile-lang-en"
                    onClick={() => setLang("en")}
                    aria-pressed={lang === "en"}
                    className={`rounded-xl py-2 text-xs font-semibold cursor-pointer border transition-colors ${
                      lang === "en"
                        ? "btn-logo border-transparent"
                        : "border-[var(--border-soft)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                    }`}
                  >
                    English (EN)
                  </button>
                </div>
              </div>

              {/* Default Reciter */}
              <div className="space-y-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/70 p-4">
                <label
                  htmlFor="profile-reciter-select"
                  className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>{t("পছন্দের কারী (Default Reciter)", "Default Reciter")}</span>
                </label>
                <select
                  id="profile-reciter-select"
                  data-testid="profile-reciter-select"
                  value={reciterId}
                  onChange={(e) => setReciterId(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)]"
                >
                  {QURAN_RECITERS.map((r) => (
                    <option key={r.id} value={r.id}>
                      {lang === "en" ? r.nameEn : r.nameBn}
                    </option>
                  ))}
                </select>
              </div>

              {/* Default Reading Layout */}
              <div className="space-y-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/70 p-4">
                <div className="text-xs font-semibold text-[var(--text-secondary)]">
                  {t("কুরআন ভিউ মোড (Reading Layout)", "Quran Reading Mode")}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => updateReadingPrefs({ readingMode: "verse-by-verse" })}
                    className={`rounded-xl py-2 text-xs font-semibold cursor-pointer border transition-colors ${
                      readingPrefs.readingMode === "verse-by-verse"
                        ? "btn-logo border-transparent"
                        : "border-[var(--border-soft)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                    }`}
                  >
                    {t("আয়াত ভিউ", "Verse-by-Verse")}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateReadingPrefs({ readingMode: "mushaf-clean" })}
                    className={`rounded-xl py-2 text-xs font-semibold cursor-pointer border transition-colors ${
                      readingPrefs.readingMode === "mushaf-clean"
                        ? "btn-logo border-transparent"
                        : "border-[var(--border-soft)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                    }`}
                  >
                    {t("মুসহাফ ভিউ", "Mushaf Flow")}
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* 2. Personal Typography / Font Size Controls */}
          <section className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 sm:p-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-soft)] pb-3">
              <div>
                <h2 className="font-bengali text-xl font-bold text-[var(--text-primary)]">
                  {t("ফন্ট সাইজ সেটিংস (ব্যক্তিগত)", "Personal Font Size Settings")}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {t(
                    "আরবি আয়াত, উচ্চারণ, অনুবাদ এবং তাফসীরের ফন্ট আপনার চোখের আরাম অনুযায়ী ছোট বা বড় করুন।",
                    "Adjust Arabic Ayah, Transliteration, Translation, and Tafsir font sizes individually."
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  updateReadingPrefs({
                    arabicFontScale: DEFAULT_READING_PREFS.arabicFontScale,
                    transliterationFontScale: DEFAULT_READING_PREFS.transliterationFontScale,
                    translationFontScale: DEFAULT_READING_PREFS.translationFontScale,
                    tafsirFontScale: DEFAULT_READING_PREFS.tafsirFontScale,
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-soft)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{t("১০০% ডিফল্ট", "Reset 100%")}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {FONT_CONTROLS.map((fc) => {
                const scaleVal = readingPrefs[fc.key] || 1;
                const pct = Math.round(scaleVal * 100);
                return (
                  <div
                    key={fc.key}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/70 px-4 py-3"
                  >
                    <span className="font-bengali text-sm font-semibold text-[var(--text-primary)]">
                      {t(fc.bn, fc.en)}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        data-testid={`profile-font-dec-${fc.key}`}
                        onClick={() => adjustFontScale(fc.key, -0.1)}
                        disabled={scaleVal <= 0.75}
                        className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] p-1.5 hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
                        aria-label={`Decrease ${fc.en} font size`}
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span
                        data-testid={`profile-font-val-${fc.key}`}
                        className="w-12 text-center text-xs font-bold tabular-nums text-[var(--text-primary)]"
                      >
                        {localizeDigits(pct, lang)}%
                      </span>
                      <button
                        type="button"
                        data-testid={`profile-font-inc-${fc.key}`}
                        onClick={() => adjustFontScale(fc.key, 0.1)}
                        disabled={scaleVal >= 1.6}
                        className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] p-1.5 hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
                        aria-label={`Increase ${fc.en} font size`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Live Font Scale Preview */}
            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-4 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                {t("লাইভ ফন্ট প্রিভিউ (১:১)", "Live Font Preview (1:1)")}
              </div>
              <p
                dir="rtl"
                style={{ fontSize: `${1.55 * readingPrefs.arabicFontScale}rem`, lineHeight: 1.9 }}
                className="font-arabic text-right text-[var(--text-primary)]"
              >
                بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ
              </p>
              <p
                style={{ fontSize: `${0.85 * readingPrefs.transliterationFontScale}rem` }}
                className="font-bengali text-[var(--text-secondary)]"
              >
                {lang === "en" ? "Bismillaahir Rahmaanir Raheem" : "বিসমিল্লা-হির রাহমা-নির রাহীম"}
              </p>
              <p
                style={{ fontSize: `${0.9 * readingPrefs.translationFontScale}rem` }}
                className="font-bengali text-[var(--text-primary)]"
              >
                {lang === "en"
                  ? "In the name of Allah, the Entirely Merciful, the Especially Merciful."
                  : "পরম করুণাময় অসীম দয়ালু আল্লাহর নামে (শুরু করছি)।"}
              </p>
              <p
                style={{ fontSize: `${0.82 * readingPrefs.tafsirFontScale}rem` }}
                className="font-bengali text-amber-900 dark:text-[#E0CEBA] border-l-2 border-amber-500/40 pl-3"
              >
                {lang === "en"
                  ? "Tafsir preview: Every good deed begins by remembering Allah's mercy."
                  : "তাফসীর প্রিভিউ: প্রতিটি কল্যাণকর কাজ আল্লাহর করুণা স্মরণের মাধ্যমে সূচিত হয়।"}
              </p>
            </div>
          </section>

          {/* 3. Quran Display & Tafsir / Translation Source Preferences */}
          <section className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 sm:p-7 space-y-5">
            <h2 className="font-bengali text-xl font-bold text-[var(--text-primary)] border-b border-[var(--border-soft)] pb-3">
              {t("কুরআন প্রদর্শন, অনুবাদ ও তাফসীর সেটিংস", "Quran Display, Translations & Tafsir")}
            </h2>

            {/* Display Toggles */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {(
                [
                  { key: "showArabicText" as const, bn: "পূর্ণ আরবি আয়াত", en: "Full Arabic Ayah" },
                  { key: "showWordByWord" as const, bn: "শব্দে শব্দে (WBW)", en: "Word-by-Word" },
                  { key: "showWordMeaningBn" as const, bn: "শব্দার্থ (বাংলা)", en: "Word Meaning BN" },
                  { key: "showWordMeaningEn" as const, bn: "শব্দার্থ (English)", en: "Word Meaning EN" },
                  { key: "showTransliterationBn" as const, bn: "বাংলা উচ্চারণ", en: "BN Pronunciation" },
                  { key: "showTransliteration" as const, bn: "English উচ্চারণ", en: "Latin Translit." },
                  { key: "showBengaliTranslation" as const, bn: "বাংলা অনুবাদ", en: "Bengali Meaning" },
                  { key: "showEnglishTranslation" as const, bn: "English অনুবাদ", en: "English Meaning" },
                  { key: "showTafsir" as const, bn: "তাফসীর দেখান", en: "Show Tafsir" },
                ] as const
              ).map((item) => {
                const active =
                  item.key === "showArabicText"
                    ? readingPrefs.showArabicText !== false
                    : Boolean(readingPrefs[item.key]);
                return (
                  <button
                    key={item.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateReadingPrefs({ [item.key]: !active })}
                    className={`flex items-center justify-between gap-1.5 rounded-xl border px-3 py-2 text-left font-medium cursor-pointer transition-colors ${
                      active
                        ? "btn-logo border-transparent"
                        : "border-[var(--border-soft)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                    }`}
                  >
                    <span className="font-bengali truncate">{t(item.bn, item.en)}</span>
                    {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>

            {/* Tafsir Sources */}
            <div className="space-y-2 pt-2 border-t border-[var(--border-soft)]/70">
              <div className="text-xs font-semibold text-amber-800 dark:text-[#E0CEBA]">
                {t("তাফসীর উৎসসমূহ (Tafsir Rows):", "Preferred Tafsir Sources:")}
              </div>
              <div className="flex flex-wrap gap-2">
                {TAFSIR_OPTIONS.map((opt) => {
                  const active = readingPrefs.selectedTafsirSources.includes(opt.key);
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => toggleTafsirSource(opt.key)}
                      aria-pressed={active}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                        active
                          ? "border-amber-700/40 bg-amber-600/12 text-amber-900 font-semibold dark:border-white/40 dark:bg-white/15 dark:text-[#E0CEBA]"
                          : "border-[var(--border-soft)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                      }`}
                    >
                      {active && <Check className="h-3.5 w-3.5" />}
                      <span className="font-bengali">{lang === "en" ? opt.en : opt.bn}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bengali Translations */}
            <div className="space-y-2 pt-2 border-t border-[var(--border-soft)]/70">
              <div className="text-xs font-semibold text-emerald-800 dark:text-[#E0CEBA]">
                {t("বাংলা অনুবাদ উৎস:", "Bengali Translation Sources:")}
              </div>
              <div className="flex flex-wrap gap-2">
                {BN_TRANSLATION_OPTIONS.map((opt) => {
                  const active = readingPrefs.selectedBnTranslations.includes(opt.slug);
                  return (
                    <button
                      key={opt.slug}
                      type="button"
                      onClick={() => toggleSlugInList("selectedBnTranslations", opt.slug)}
                      aria-pressed={active}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                        active
                          ? "border-emerald-700/40 bg-emerald-700/12 text-emerald-900 font-semibold dark:border-white/40 dark:bg-white/15 dark:text-[#E0CEBA]"
                          : "border-[var(--border-soft)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                      }`}
                    >
                      {active && <Check className="h-3.5 w-3.5" />}
                      <span className="font-bengali">{lang === "en" ? opt.en : opt.bn}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* English Translations */}
            <div className="space-y-2 pt-2 border-t border-[var(--border-soft)]/70">
              <div className="text-xs font-semibold text-emerald-800 dark:text-[#E0CEBA]">
                {t("ইংরেজি অনুবাদ উৎস:", "English Translation Sources:")}
              </div>
              <div className="flex flex-wrap gap-2">
                {EN_TRANSLATION_OPTIONS.map((opt) => {
                  const active = readingPrefs.selectedEnTranslations.includes(opt.slug);
                  return (
                    <button
                      key={opt.slug}
                      type="button"
                      onClick={() => toggleSlugInList("selectedEnTranslations", opt.slug)}
                      aria-pressed={active}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                        active
                          ? "border-emerald-700/40 bg-emerald-700/12 text-emerald-900 font-semibold dark:border-white/40 dark:bg-white/15 dark:text-[#E0CEBA]"
                          : "border-[var(--border-soft)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                      }`}
                    >
                      {active && <Check className="h-3.5 w-3.5" />}
                      <span className="font-bengali">{lang === "en" ? opt.en : opt.bn}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-[var(--border-soft)]">
              <button
                type="button"
                data-testid="profile-save-settings-btn"
                onClick={() => void handleSaveAllSettings()}
                className="btn-logo inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold cursor-pointer"
              >
                <Save className="h-4 w-4" />
                <span>{t("পার্সোনাল সেটিংস সংরক্ষণ করুন", "Save Personal Settings")}</span>
              </button>
              {explicitSettingsSaved && (
                <span
                  data-testid="profile-settings-saved-msg"
                  className="text-xs font-semibold text-emerald-700 dark:text-[#E0CEBA]"
                >
                  ✓ {t("আপনার ব্যক্তিগত সেটিংস D1-এ সংরক্ষিত হয়েছে", "Personal settings saved to your account")}
                </span>
              )}
            </div>
          </section>
        </div>

        {/* Right Column: Bookmarks + Account Details */}
        <div className="lg:col-span-5 space-y-6">
          {/* Saved Bookmarks */}
          <section
            data-testid="profile-bookmarks-section"
            className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 sm:p-7 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-3">
              <h2 className="font-bengali text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Bookmark className="h-5 w-5 text-amber-600 dark:text-[#E0CEBA]" />
                <span>{t("সংরক্ষিত আয়াত বুকমার্ক", "Saved Quran Bookmarks")}</span>
              </h2>
              <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:bg-white/10 dark:text-[#E0CEBA]">
                {localizeDigits(bookmarks.length, lang)}
              </span>
            </div>

            {bookmarksLoading ? (
              <p className="text-xs text-[var(--text-secondary)]">
                {t("বুকমার্ক লোড হচ্ছে...", "Loading bookmarks...")}
              </p>
            ) : bookmarks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-soft)] p-5 text-center space-y-2">
                <p className="font-bengali text-xs text-[var(--text-secondary)]">
                  {t(
                    "এখনো কোনো আয়াত বুকমার্ক করেননি। যেকোনো সূরা পড়ার সময় বুকমার্ক আইকনে ক্লিক করলে এখানে স্থায়িভাবে যুক্ত হবে।",
                    "No bookmarked Ayahs yet. Click Bookmark on any verse while reading to save it to your account."
                  )}
                </p>
                <Link
                  to="/surah/1"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline dark:text-[#E0CEBA]"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>{t("কুরআন পাঠ শুরু করুন", "Start Reading Quran")}</span>
                </Link>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {bookmarks.map((bm) => (
                  <div
                    key={bm.verse_key}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-4 py-3"
                  >
                    <Link
                      to={`/surah/${bm.surah_number}?ayah=${bm.ayah_number}`}
                      className="min-w-0 flex-1 space-y-0.5 group"
                    >
                      <div className="font-bengali text-sm font-semibold text-emerald-800 group-hover:underline dark:text-[#E0CEBA] truncate">
                        {bm.note || `${t("সূরা", "Surah")} ${localizeDigits(bm.surah_number, lang)}`}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {t("আয়াত:", "Ayah:")} {localizeDigits(bm.verse_key, lang)}
                      </div>
                    </Link>
                    <button
                      type="button"
                      onClick={() => void removeBookmark(bm.verse_key)}
                      className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-white/10 dark:hover:text-[#E0CEBA] cursor-pointer"
                      aria-label={`Remove bookmark ${bm.verse_key}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Account Info Edit */}
          <section className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 sm:p-7 space-y-4">
            <h2 className="font-bengali text-lg font-bold text-[var(--text-primary)] border-b border-[var(--border-soft)] pb-3">
              {t("অ্যাকাউন্ট তথ্য (Profile Details)", "Account Profile Details")}
            </h2>

            <form
              onSubmit={handleProfileSave}
              toolname="update_member_profile"
              tooldescription="Update the authenticated member's display name, membership tier, and study bio."
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="profile-full-name"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  {t("পূর্ণ নাম (Full Name)", "Full Name")}
                </label>
                <input
                  id="profile-full-name"
                  name="full_name"
                  type="text"
                  required
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  toolparamdescription="Updated full name of the signed-in member."
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="profile-membership-tier"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  {t("সদস্য স্তর (Membership Tier)", "Membership Tier")}
                </label>
                <select
                  id="profile-membership-tier"
                  name="membership_tier"
                  value={profileTier}
                  onChange={(e) => setProfileTier(e.target.value as MembershipTier)}
                  toolparamdescription="Membership tier: free, supporter, or patron."
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                >
                  <option value="free">Free Reader (Active)</option>
                  <option value="supporter">Supporter (Pending Billing Hook)</option>
                  <option value="patron">Patron (Pending Billing Hook)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="profile-bio"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  {t("সংক্ষিপ্ত পরিচিতি / লক্ষ্য (Study Note / Bio)", "Study Note / Bio")}
                </label>
                <textarea
                  id="profile-bio"
                  name="bio"
                  rows={3}
                  value={profileBio}
                  onChange={(e) => setProfileBio(e.target.value)}
                  toolparamdescription="Optional personal study goal or bio text."
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                />
              </div>

              {profileError && (
                <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/30 dark:text-rose-200">
                  {profileError}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={profileSaving}
                  className="btn-logo rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {profileSaving
                    ? t("আপডেট হচ্ছে...", "Updating...")
                    : t("প্রোফাইল সংরক্ষণ করুন", "Update Profile")}
                </button>
                {profileSaved && (
                  <span className="text-xs font-medium text-emerald-700 dark:text-[#E0CEBA]">
                    ✓ {t("প্রোফাইল D1-এ আপডেট হয়েছে", "Profile updated successfully")}
                  </span>
                )}
              </div>
            </form>
          </section>

          {/* Password & Account Security */}
          <section className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 sm:p-7 space-y-4">
            <div className="flex items-center gap-2 border-b border-[var(--border-soft)] pb-3">
              <KeyRound className="h-4 w-4 text-emerald-700 dark:text-[#E0CEBA]" />
              <h2 className="font-bengali text-lg font-bold text-[var(--text-primary)]">
                {user.has_password === false
                  ? t("ইমেইল লগইনের পাসওয়ার্ড সেট করুন", "Set a Password for Email Login")
                  : t("পাসওয়ার্ড পরিবর্তন করুন", "Change Password")}
              </h2>
            </div>

            {user.has_password === false && (
              <p className="font-bengali text-xs text-[var(--text-secondary)]">
                {t(
                  "আপনার অ্যাকাউন্টটি Google দিয়ে তৈরি। চাইলে এখানে একটি পাসওয়ার্ড সেট করে পরবর্তীতে ইমেইল ও পাসওয়ার্ড দিয়েও লগইন করতে পারবেন।",
                  "Your account uses Google Sign-In. Set a password below if you also want to sign in with email and password."
                )}
              </p>
            )}

            <form onSubmit={handlePasswordUpdate} className="space-y-3.5">
              {user.has_password !== false && (
                <div>
                  <label
                    htmlFor="profile-current-password"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    {t("বর্তমান পাসওয়ার্ড (Current Password)", "Current Password")}
                  </label>
                  <input
                    id="profile-current-password"
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="profile-new-password"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  {t("নতুন পাসওয়ার্ড (New Password)", "New Password")}
                </label>
                <input
                  id="profile-new-password"
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={t("কমপক্ষে ৮ অক্ষর", "Minimum 8 characters")}
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="profile-confirm-new-password"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  {t("নতুন পাসওয়ার্ড নিশ্চিত করুন", "Confirm New Password")}
                </label>
                <input
                  id="profile-confirm-new-password"
                  type="password"
                  required
                  minLength={8}
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder={t("একই পাসওয়ার্ড লিখুন", "Re-enter new password")}
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                />
              </div>

              {passwordError && (
                <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/30 dark:text-rose-200">
                  {passwordError}
                </div>
              )}

              {passwordMessage && (
                <div className="rounded-xl bg-emerald-700/10 px-3 py-2 text-xs font-medium text-emerald-800 dark:bg-white/10 dark:text-[#E0CEBA]">
                  ✓ {passwordMessage}
                </div>
              )}

              <button
                type="submit"
                disabled={passwordSaving}
                className="btn-logo-outline rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                {passwordSaving
                  ? t("সংরক্ষণ হচ্ছে...", "Saving...")
                  : user.has_password === false
                    ? t("পাসওয়ার্ড সেট করুন", "Set Password")
                    : t("পাসওয়ার্ড আপডেট করুন", "Update Password")}
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
