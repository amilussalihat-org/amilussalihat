import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { MemberProfile, ReadingPreferences, SiteLanguage } from "../../shared/types";
import { apiFetch } from "../lib/api";

type Theme = "light" | "dark";

const DEFAULT_READING_PREFS: ReadingPreferences = {
  showWordByWord: true,
  showTransliteration: true,
  showTransliterationBn: true,
  showBengaliTranslation: true,
  showEnglishTranslation: true,
  showWordMeaningBn: true,
  showWordMeaningEn: true,
  showTafsir: true,
  selectedTafsirSources: ["amilus_tafsir", "ibn_kathir", "jalalayn"],
  selectedBnTranslations: ["amilus_bn", "taisirul", "mujibur"],
  selectedEnTranslations: ["amilus_en", "saheeh", "haleem"],
  arabicFontScale: 1,
  transliterationFontScale: 1,
  translationFontScale: 1,
  tafsirFontScale: 1,
  readingMode: "verse-by-verse",
};

interface AppContextValue {
  theme: Theme;
  toggleTheme: () => void;
  lang: SiteLanguage;
  setLang: (next: SiteLanguage) => void;
  toggleLang: () => void;
  t: (bn: string, en: string) => string;
  user: MemberProfile | null;
  setUser: (user: MemberProfile | null) => void;
  authLoading: boolean;
  refreshAuth: () => Promise<void>;
  logout: () => Promise<void>;
  readingPrefs: ReadingPreferences;
  updateReadingPrefs: (patch: Partial<ReadingPreferences>) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => {
    if (typeof document !== "undefined") {
      return document.documentElement.classList.contains("dark") ? "dark" : "light";
    }
    return "light";
  });

  const [lang, setLangState] = useState<SiteLanguage>(() => {
    try {
      const saved = localStorage.getItem("amilus_lang");
      if (saved === "en" || saved === "bn") return saved;
    } catch {
      // Ignore storage errors
    }
    if (typeof document !== "undefined" && document.documentElement.lang === "en") {
      return "en";
    }
    return "bn";
  });

  const [user, setUser] = useState<MemberProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [readingPrefs, setReadingPrefs] = useState<ReadingPreferences>(() => {
    try {
      const raw = localStorage.getItem("amilus_reading_prefs");
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ReadingPreferences>;
        let selectedBn =
          Array.isArray(parsed.selectedBnTranslations) && parsed.selectedBnTranslations.length > 0
            ? parsed.selectedBnTranslations
            : DEFAULT_READING_PREFS.selectedBnTranslations;
        let selectedEn =
          Array.isArray(parsed.selectedEnTranslations) && parsed.selectedEnTranslations.length > 0
            ? parsed.selectedEnTranslations
            : DEFAULT_READING_PREFS.selectedEnTranslations;

        const selectedTafsirSources = Array.isArray(parsed.selectedTafsirSources)
          ? parsed.selectedTafsirSources
          : DEFAULT_READING_PREFS.selectedTafsirSources;
        const clampScale = (v: unknown) =>
          typeof v === "number" && Number.isFinite(v)
            ? Math.min(1.6, Math.max(0.75, Math.round(v * 100) / 100))
            : 1;

        const migrated = localStorage.getItem("amilus_editorial_sources_v2") === "1";
        if (!migrated) {
          if (!selectedBn.includes("amilus_bn")) selectedBn = ["amilus_bn", ...selectedBn];
          if (!selectedEn.includes("amilus_en")) selectedEn = ["amilus_en", ...selectedEn];
          const upgraded: ReadingPreferences = {
            ...DEFAULT_READING_PREFS,
            ...parsed,
            selectedTafsirSources,
            selectedBnTranslations: selectedBn,
            selectedEnTranslations: selectedEn,
            arabicFontScale: clampScale(parsed.arabicFontScale),
            transliterationFontScale: clampScale(parsed.transliterationFontScale),
            translationFontScale: clampScale(parsed.translationFontScale),
            tafsirFontScale: clampScale(parsed.tafsirFontScale),
          };
          localStorage.setItem("amilus_reading_prefs", JSON.stringify(upgraded));
          localStorage.setItem("amilus_editorial_sources_v2", "1");
          return upgraded;
        }

        return {
          ...DEFAULT_READING_PREFS,
          ...parsed,
          selectedTafsirSources,
          selectedBnTranslations: selectedBn,
          selectedEnTranslations: selectedEn,
          arabicFontScale: clampScale(parsed.arabicFontScale),
          transliterationFontScale: clampScale(parsed.transliterationFontScale),
          translationFontScale: clampScale(parsed.translationFontScale),
          tafsirFontScale: clampScale(parsed.tafsirFontScale),
        };
      }
      localStorage.setItem("amilus_editorial_sources_v2", "1");
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_READING_PREFS;
  });

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: Theme = prev === "dark" ? "light" : "dark";
      document.documentElement.classList.toggle("dark", next === "dark");
      try {
        localStorage.setItem("amilus_theme_v3", next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const setLang = useCallback((next: SiteLanguage) => {
    setLangState(next);
    if (typeof document !== "undefined") {
      document.documentElement.lang = next;
    }
    try {
      localStorage.setItem("amilus_lang", next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => {
      const next: SiteLanguage = prev === "bn" ? "en" : "bn";
      if (typeof document !== "undefined") {
        document.documentElement.lang = next;
      }
      try {
        localStorage.setItem("amilus_lang", next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const t = useCallback((bn: string, en: string) => (lang === "en" ? en : bn), [lang]);

  const updateReadingPrefs = useCallback((patch: Partial<ReadingPreferences>) => {
    setReadingPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem("amilus_reading_prefs", JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const refreshAuth = useCallback(async () => {
    try {
      const res = await apiFetch<{ user: MemberProfile | null }>("/api/auth/me");
      setUser(res.user);
    } catch {
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } finally {
      setUser(null);
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = lang;
      document.title =
        lang === "en"
          ? "Amilus Salihat — Al-Quran, Word-by-Word & Social Welfare"
          : "আমিলুস সালিহাত | Amilus Salihat — Al-Quran, Word-by-Word & Reflections";
    }
  }, [lang]);

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", theme === "dark" ? "#26292E" : "#FFF3E3");
    }
  }, [theme]);

  return (
    <AppContext.Provider
      value={{
        theme,
        toggleTheme,
        lang,
        setLang,
        toggleLang,
        t,
        user,
        setUser,
        authLoading,
        refreshAuth,
        logout,
        readingPrefs,
        updateReadingPrefs,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp must be used inside AppProvider");
  }
  return ctx;
}
