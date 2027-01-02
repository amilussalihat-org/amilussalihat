import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type {
  CustomPageNavItem,
  MemberProfile,
  ReadingPreferences,
  SiteLanguage,
  SiteTheme,
  UserPersonalSettings,
} from "../../shared/types";
import {
  DEFAULT_READING_PREFS,
  mergeUserPersonalSettings,
  normalizeReadingPrefs,
  sanitizeUserPersonalSettings,
} from "../../shared/personal-settings";
import { DEFAULT_RECITER_ID, QURAN_RECITERS } from "../../shared/reciters";
import {
  type PageCopySettings,
  type PageId,
  resolvePageText,
  sanitizePageCopySettings,
} from "../../shared/page-copy";
import { apiFetch } from "../lib/api";
import { getPublicSiteSettings } from "../lib/home-bootstrap";
import {
  isAutoTranslatorLoaded,
  preloadAutoTranslator,
  subscribeAutoTranslator,
} from "../lib/translate-runtime";

const THEME_STORAGE_KEY = "amilus_theme_v3";
const LANG_STORAGE_KEY = "amilus_lang";
const READING_PREFS_STORAGE_KEY = "amilus_reading_prefs";
const RECITER_STORAGE_KEY = "amilus_reciter";
const ACTIVE_USER_EMAIL_KEY = "amilus_active_user_email";
const GUEST_SNAPSHOT_KEY = "amilus_guest_snapshot_v1";
const EDITORIAL_MIGRATED_KEY = "amilus_editorial_sources_v2";

interface StoredSettingsBundle {
  theme: SiteTheme;
  lang: SiteLanguage;
  reciterId: string;
  readingPrefs: ReadingPreferences;
}

function validReciterOrDefault(id: unknown): string {
  if (typeof id === "string" && QURAN_RECITERS.some((r) => r.id === id)) {
    return id;
  }
  return DEFAULT_RECITER_ID;
}

function readGuestOrActiveStorage(): StoredSettingsBundle {
  let theme: SiteTheme = "light";
  let lang: SiteLanguage = "bn";
  let reciterId = DEFAULT_RECITER_ID;
  let readingPrefs = DEFAULT_READING_PREFS;

  try {
    const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
    if (savedTheme === "dark" || savedTheme === "light") {
      theme = savedTheme;
    } else if (typeof document !== "undefined") {
      theme = document.documentElement.classList.contains("dark") ? "dark" : "light";
    }

    const savedLang = localStorage.getItem(LANG_STORAGE_KEY);
    if (savedLang === "en" || savedLang === "bn") {
      lang = savedLang;
    } else if (typeof document !== "undefined" && document.documentElement.lang === "en") {
      lang = "en";
    }

    reciterId = validReciterOrDefault(localStorage.getItem(RECITER_STORAGE_KEY));

    const rawPrefs = localStorage.getItem(READING_PREFS_STORAGE_KEY);
    if (rawPrefs) {
      const parsed = JSON.parse(rawPrefs) as unknown;
      const migrated = localStorage.getItem(EDITORIAL_MIGRATED_KEY) === "1";
      readingPrefs = normalizeReadingPrefs(parsed, !migrated);
      if (!migrated) {
        localStorage.setItem(READING_PREFS_STORAGE_KEY, JSON.stringify(readingPrefs));
        localStorage.setItem(EDITORIAL_MIGRATED_KEY, "1");
      }
    } else {
      localStorage.setItem(EDITORIAL_MIGRATED_KEY, "1");
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }

  return { theme, lang, reciterId, readingPrefs };
}

function writeActiveStorage(bundle: StoredSettingsBundle): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, bundle.theme);
    localStorage.setItem(LANG_STORAGE_KEY, bundle.lang);
    localStorage.setItem(RECITER_STORAGE_KEY, bundle.reciterId);
    localStorage.setItem(READING_PREFS_STORAGE_KEY, JSON.stringify(bundle.readingPrefs));
  } catch {
    // Ignore storage errors
  }
}

function applyBundleToDom(bundle: Pick<StoredSettingsBundle, "theme" | "lang">): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", bundle.theme === "dark");
  document.documentElement.lang = bundle.lang;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", bundle.theme === "dark" ? "#26292E" : "#CFB89E");
  }
}

function snapshotGuestIfNeeded(currentBundle: StoredSettingsBundle): void {
  try {
    if (!localStorage.getItem(ACTIVE_USER_EMAIL_KEY) && !localStorage.getItem(GUEST_SNAPSHOT_KEY)) {
      localStorage.setItem(GUEST_SNAPSHOT_KEY, JSON.stringify(currentBundle));
    }
  } catch {
    // Ignore storage errors
  }
}

function takeGuestSnapshotOrDefaults(): StoredSettingsBundle {
  const defaults: StoredSettingsBundle = {
    theme: "light",
    lang: "bn",
    reciterId: DEFAULT_RECITER_ID,
    readingPrefs: DEFAULT_READING_PREFS,
  };
  try {
    const raw = localStorage.getItem(GUEST_SNAPSHOT_KEY);
    localStorage.removeItem(ACTIVE_USER_EMAIL_KEY);
    localStorage.removeItem(GUEST_SNAPSHOT_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<StoredSettingsBundle>;
    return {
      theme: parsed.theme === "dark" ? "dark" : "light",
      lang: parsed.lang === "en" ? "en" : "bn",
      reciterId: validReciterOrDefault(parsed.reciterId),
      readingPrefs: normalizeReadingPrefs(parsed.readingPrefs, false),
    };
  } catch {
    return defaults;
  }
}

function userCacheKey(email: string): string {
  return `amilus_user_prefs:${email.trim().toLowerCase()}`;
}

function resolveUserBundle(profile: MemberProfile): StoredSettingsBundle {
  const emailLower = profile.email.trim().toLowerCase();
  const dbSettings = sanitizeUserPersonalSettings(profile.personal_settings ?? {});
  const hasDbSettings =
    Boolean(dbSettings.theme) ||
    Boolean(dbSettings.lang) ||
    Boolean(dbSettings.reciterId) ||
    Boolean(dbSettings.readingPrefs && Object.keys(dbSettings.readingPrefs).length > 0);

  let effective = dbSettings;
  if (!hasDbSettings) {
    try {
      const cached = localStorage.getItem(userCacheKey(emailLower));
      if (cached) {
        effective = sanitizeUserPersonalSettings(JSON.parse(cached));
      }
    } catch {
      // Ignore storage errors
    }
  }

  return {
    theme: effective.theme === "dark" ? "dark" : "light",
    lang: effective.lang === "en" ? "en" : "bn",
    reciterId: validReciterOrDefault(effective.reciterId),
    readingPrefs: normalizeReadingPrefs(effective.readingPrefs ?? {}, false),
  };
}

export type SettingsSyncStatus = "idle" | "saving" | "saved" | "error";

interface AppContextValue {
  theme: SiteTheme;
  setTheme: (next: SiteTheme) => void;
  toggleTheme: () => void;
  lang: SiteLanguage;
  setLang: (next: SiteLanguage) => void;
  toggleLang: () => void;
  t: (bn: string, en: string) => string;
  reciterId: string;
  setReciterId: (next: string) => void;
  user: MemberProfile | null;
  setUser: (user: MemberProfile | null) => void;
  authLoading: boolean;
  refreshAuth: () => Promise<void>;
  logout: () => Promise<void>;
  readingPrefs: ReadingPreferences;
  updateReadingPrefs: (patch: Partial<ReadingPreferences>) => void;
  savePersonalSettings: (patch: UserPersonalSettings) => Promise<UserPersonalSettings | null>;
  resetPersonalSettings: () => Promise<void>;
  settingsSyncStatus: SettingsSyncStatus;
  pageCopy: PageCopySettings;
  setPageCopy: (next: PageCopySettings) => void;
  navPages: CustomPageNavItem[];
  setNavPages: (next: CustomPageNavItem[]) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const initialBundleRef = useRef<StoredSettingsBundle | null>(null);
  if (initialBundleRef.current === null) {
    initialBundleRef.current = readGuestOrActiveStorage();
  }

  const [theme, setThemeState] = useState<SiteTheme>(initialBundleRef.current.theme);
  const [lang, setLangState] = useState<SiteLanguage>(initialBundleRef.current.lang);
  const [reciterId, setReciterIdState] = useState<string>(initialBundleRef.current.reciterId);
  const [readingPrefs, setReadingPrefs] = useState<ReadingPreferences>(
    initialBundleRef.current.readingPrefs
  );
  const [user, setUserState] = useState<MemberProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [settingsSyncStatus, setSettingsSyncStatus] = useState<SettingsSyncStatus>("idle");
  const [pageCopy, setPageCopyState] = useState<PageCopySettings>({});
  const [navPages, setNavPagesState] = useState<CustomPageNavItem[]>([]);
  const [, setTranslatorTick] = useState(0);

  const setPageCopy = useCallback((next: PageCopySettings) => {
    setPageCopyState(sanitizePageCopySettings(next));
  }, []);

  const setNavPages = useCallback((next: CustomPageNavItem[]) => {
    setNavPagesState(Array.isArray(next) ? next : []);
  }, []);

  const userRef = useRef<MemberProfile | null>(null);
  const appliedUserEmailRef = useRef<string | null>(null);
  const pendingPatchRef = useRef<UserPersonalSettings>({});
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentBundleRef = useRef<StoredSettingsBundle>(initialBundleRef.current);

  currentBundleRef.current = { theme, lang, reciterId, readingPrefs };

  const applyBundle = useCallback((bundle: StoredSettingsBundle) => {
    setThemeState(bundle.theme);
    setLangState(bundle.lang);
    setReciterIdState(bundle.reciterId);
    setReadingPrefs(bundle.readingPrefs);
    applyBundleToDom(bundle);
    writeActiveStorage(bundle);
    currentBundleRef.current = bundle;
  }, []);

  const persistUserCache = useCallback((email: string, bundle: StoredSettingsBundle) => {
    try {
      const payload: UserPersonalSettings = {
        theme: bundle.theme,
        lang: bundle.lang,
        reciterId: bundle.reciterId,
        readingPrefs: bundle.readingPrefs,
      };
      localStorage.setItem(userCacheKey(email), JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const flushPendingSync = useCallback(async (): Promise<UserPersonalSettings | null> => {
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    const activeUser = userRef.current;
    const patch = pendingPatchRef.current;
    if (!activeUser || Object.keys(patch).length === 0) {
      return null;
    }
    pendingPatchRef.current = {};
    setSettingsSyncStatus("saving");
    try {
      const res = await apiFetch<{
        personal_settings: UserPersonalSettings;
        user: MemberProfile;
      }>("/api/member/settings", {
        method: "PUT",
        body: JSON.stringify(patch),
      });
      userRef.current = res.user;
      setUserState(res.user);
      setSettingsSyncStatus("saved");
      return res.personal_settings;
    } catch {
      setSettingsSyncStatus("error");
      return null;
    }
  }, []);

  const scheduleUserSync = useCallback(
    (patch: UserPersonalSettings) => {
      const activeUser = userRef.current;
      if (!activeUser) return;
      pendingPatchRef.current = mergeUserPersonalSettings(pendingPatchRef.current, patch);
      persistUserCache(activeUser.email, currentBundleRef.current);
      setSettingsSyncStatus("saving");
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
      }
      syncTimerRef.current = setTimeout(() => {
        void flushPendingSync();
      }, 400);
    },
    [flushPendingSync, persistUserCache]
  );

  const setUser = useCallback(
    (nextUser: MemberProfile | null) => {
      if (nextUser) {
        const nextEmail = nextUser.email.trim().toLowerCase();
        const switchingAccount = appliedUserEmailRef.current !== nextEmail;

        if (switchingAccount) {
          if (syncTimerRef.current) {
            clearTimeout(syncTimerRef.current);
            syncTimerRef.current = null;
          }
          pendingPatchRef.current = {};
          snapshotGuestIfNeeded(currentBundleRef.current);
          try {
            localStorage.setItem(ACTIVE_USER_EMAIL_KEY, nextEmail);
          } catch {
            // Ignore storage errors
          }
          const resolved = resolveUserBundle(nextUser);
          applyBundle(resolved);
          persistUserCache(nextEmail, resolved);
          appliedUserEmailRef.current = nextEmail;
        }
        userRef.current = nextUser;
        setUserState(nextUser);
      } else {
        const hadSignedInMarker =
          appliedUserEmailRef.current !== null ||
          Boolean(typeof localStorage !== "undefined" && localStorage.getItem(ACTIVE_USER_EMAIL_KEY));
        if (syncTimerRef.current) {
          clearTimeout(syncTimerRef.current);
          syncTimerRef.current = null;
        }
        pendingPatchRef.current = {};
        appliedUserEmailRef.current = null;
        userRef.current = null;
        setUserState(null);
        setSettingsSyncStatus("idle");
        if (hadSignedInMarker) {
          applyBundle(takeGuestSnapshotOrDefaults());
        }
      }
    },
    [applyBundle, persistUserCache]
  );

  const setTheme = useCallback(
    (next: SiteTheme) => {
      const nextBundle: StoredSettingsBundle = { ...currentBundleRef.current, theme: next };
      currentBundleRef.current = nextBundle;
      setThemeState(next);
      applyBundleToDom({ theme: next, lang: nextBundle.lang });
      writeActiveStorage(nextBundle);
      scheduleUserSync({ theme: next });
    },
    [scheduleUserSync]
  );

  const toggleTheme = useCallback(() => {
    const next: SiteTheme = currentBundleRef.current.theme === "dark" ? "light" : "dark";
    setTheme(next);
  }, [setTheme]);

  const setLang = useCallback(
    (next: SiteLanguage) => {
      if (next === "en" && !isAutoTranslatorLoaded()) {
        void preloadAutoTranslator().then(() => setTranslatorTick((n) => n + 1));
      }
      let nextPrefs = currentBundleRef.current.readingPrefs;
      let prefsPatch: Partial<ReadingPreferences> | undefined;
      if (
        next === "en" &&
        (!nextPrefs.showEnglishTranslation || !nextPrefs.showWordMeaningEn)
      ) {
        prefsPatch = {
          showEnglishTranslation: true,
          showWordMeaningEn: true,
        };
        nextPrefs = normalizeReadingPrefs({ ...nextPrefs, ...prefsPatch }, false);
      }
      const nextBundle: StoredSettingsBundle = {
        ...currentBundleRef.current,
        lang: next,
        readingPrefs: nextPrefs,
      };
      currentBundleRef.current = nextBundle;
      if (prefsPatch) {
        setReadingPrefs(nextPrefs);
      }
      setLangState(next);
      applyBundleToDom({ theme: nextBundle.theme, lang: next });
      writeActiveStorage(nextBundle);
      scheduleUserSync(prefsPatch ? { lang: next, readingPrefs: prefsPatch } : { lang: next });
    },
    [scheduleUserSync]
  );

  const toggleLang = useCallback(() => {
    const next: SiteLanguage = currentBundleRef.current.lang === "bn" ? "en" : "bn";
    setLang(next);
  }, [setLang]);

  const setReciterId = useCallback(
    (next: string) => {
      const clean = validReciterOrDefault(next);
      const nextBundle: StoredSettingsBundle = { ...currentBundleRef.current, reciterId: clean };
      currentBundleRef.current = nextBundle;
      setReciterIdState(clean);
      writeActiveStorage(nextBundle);
      scheduleUserSync({ reciterId: clean });
    },
    [scheduleUserSync]
  );

  const updateReadingPrefs = useCallback(
    (patch: Partial<ReadingPreferences>) => {
      const mergedPrefs = normalizeReadingPrefs(
        { ...currentBundleRef.current.readingPrefs, ...patch },
        false
      );
      const nextBundle: StoredSettingsBundle = {
        ...currentBundleRef.current,
        readingPrefs: mergedPrefs,
      };
      currentBundleRef.current = nextBundle;
      setReadingPrefs(mergedPrefs);
      writeActiveStorage(nextBundle);
      scheduleUserSync({ readingPrefs: patch });
    },
    [scheduleUserSync]
  );

  const savePersonalSettings = useCallback(
    async (patch: UserPersonalSettings): Promise<UserPersonalSettings | null> => {
      const nextReading = patch.readingPrefs
        ? normalizeReadingPrefs(
            { ...currentBundleRef.current.readingPrefs, ...patch.readingPrefs },
            false
          )
        : currentBundleRef.current.readingPrefs;
      const nextBundle: StoredSettingsBundle = {
        theme: patch.theme ?? currentBundleRef.current.theme,
        lang: patch.lang ?? currentBundleRef.current.lang,
        reciterId: patch.reciterId
          ? validReciterOrDefault(patch.reciterId)
          : currentBundleRef.current.reciterId,
        readingPrefs: nextReading,
      };
      applyBundle(nextBundle);
      const activeUser = userRef.current;
      if (!activeUser) return null;

      persistUserCache(activeUser.email, nextBundle);
      pendingPatchRef.current = mergeUserPersonalSettings(pendingPatchRef.current, patch);
      return await flushPendingSync();
    },
    [applyBundle, flushPendingSync, persistUserCache]
  );

  const resetPersonalSettings = useCallback(async () => {
    await savePersonalSettings({
      theme: "light",
      lang: "bn",
      reciterId: DEFAULT_RECITER_ID,
      readingPrefs: DEFAULT_READING_PREFS,
    });
  }, [savePersonalSettings]);

  const t = useCallback((bn: string, en: string) => (lang === "en" ? en : bn), [lang]);

  const refreshAuth = useCallback(async () => {
    try {
      const res = await apiFetch<{ user: MemberProfile | null }>("/api/auth/me");
      setUser(res.user);
    } catch {
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, [setUser]);

  const logout = useCallback(async () => {
    await flushPendingSync();
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } finally {
      setUser(null);
      setAuthLoading(false);
    }
  }, [flushPendingSync, setUser]);

  useEffect(() => {
    let cancelled = false;
    getPublicSiteSettings()
      .then((res) => {
        if (!cancelled && res?.pageCopy) {
          setPageCopyState(sanitizePageCopySettings(res.pageCopy));
        }
        if (!cancelled && Array.isArray(res?.navPages)) {
          setNavPagesState(res.navPages);
        }
      })
      .catch(() => {});

    const onPageCopyUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<PageCopySettings>).detail;
      if (detail) {
        setPageCopyState(sanitizePageCopySettings(detail));
      }
    };
    const onNavPagesUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<CustomPageNavItem[]>).detail;
      if (Array.isArray(detail)) {
        setNavPagesState(detail);
      }
    };
    window.addEventListener("amilus:page-copy-updated", onPageCopyUpdated);
    window.addEventListener("amilus:nav-pages-updated", onNavPagesUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener("amilus:page-copy-updated", onPageCopyUpdated);
      window.removeEventListener("amilus:nav-pages-updated", onNavPagesUpdated);
    };
  }, []);

  useEffect(() => {
    return subscribeAutoTranslator(() => {
      setTranslatorTick((n) => n + 1);
    });
  }, []);

  useEffect(() => {
    if (lang === "en" && !isAutoTranslatorLoaded()) {
      void preloadAutoTranslator().then(() => setTranslatorTick((n) => n + 1));
    }
  }, [lang]);

  useEffect(() => {
    let hasSessionHint = false;
    try {
      hasSessionHint = Boolean(localStorage.getItem(ACTIVE_USER_EMAIL_KEY));
    } catch {
      // Ignore storage error
    }
    const isHome =
      typeof window !== "undefined" && window.location && window.location.pathname === "/";
    if (hasSessionHint || !isHome) {
      void refreshAuth();
      return;
    }

    // Defer anonymous session probe until after homepage initial render & LCP
    let cancelled = false;
    const runDeferred = () => {
      if (!cancelled) void refreshAuth();
    };
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === "function") {
      const idleId = w.requestIdleCallback(runDeferred, { timeout: 1400 });
      return () => {
        cancelled = true;
        w.cancelIdleCallback?.(idleId);
      };
    }
    const timerId = window.setTimeout(runDeferred, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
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
    applyBundleToDom({ theme, lang });
  }, [theme, lang]);

  return (
    <AppContext.Provider
      value={{
        theme,
        setTheme,
        toggleTheme,
        lang,
        setLang,
        toggleLang,
        t,
        reciterId,
        setReciterId,
        user,
        setUser,
        authLoading,
        refreshAuth,
        logout,
        readingPrefs,
        updateReadingPrefs,
        savePersonalSettings,
        resetPersonalSettings,
        settingsSyncStatus,
        pageCopy,
        setPageCopy,
        navPages,
        setNavPages,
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

/**
 * Returns a page-scoped `t(bn, en, explicitKey?)` resolver that applies saved
 * Admin Page Copy overrides while preserving exact default fallback strings.
 */
export function usePageCopy(
  pageId: PageId
): (bn: string, en: string, explicitKey?: string) => string {
  const { lang, pageCopy } = useApp();
  return useCallback(
    (bn: string, en: string, explicitKey?: string) =>
      resolvePageText(pageCopy, pageId, lang, bn, en, explicitKey),
    [pageCopy, pageId, lang]
  );
}
