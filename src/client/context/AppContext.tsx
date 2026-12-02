import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { MemberProfile, ReadingPreferences } from "../../shared/types";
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
  selectedBnTranslations: ["taisirul", "mujibur"],
  selectedEnTranslations: ["saheeh", "haleem"],
  arabicFontScale: 1,
  readingMode: "verse-by-verse",
};

interface AppContextValue {
  theme: Theme;
  toggleTheme: () => void;
  user: MemberProfile | null;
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

  const [user, setUser] = useState<MemberProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [readingPrefs, setReadingPrefs] = useState<ReadingPreferences>(() => {
    try {
      const raw = localStorage.getItem("amilus_reading_prefs");
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ReadingPreferences>;
        return {
          ...DEFAULT_READING_PREFS,
          ...parsed,
          selectedBnTranslations:
            Array.isArray(parsed.selectedBnTranslations) && parsed.selectedBnTranslations.length > 0
              ? parsed.selectedBnTranslations
              : DEFAULT_READING_PREFS.selectedBnTranslations,
          selectedEnTranslations:
            Array.isArray(parsed.selectedEnTranslations) && parsed.selectedEnTranslations.length > 0
              ? parsed.selectedEnTranslations
              : DEFAULT_READING_PREFS.selectedEnTranslations,
        };
      }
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
    await apiFetch("/api/auth/logout", { method: "POST" });
    setUser(null);
  }, []);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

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
        user,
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
