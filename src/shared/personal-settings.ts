import type {
  ReadingPreferences,
  SiteLanguage,
  SiteTheme,
  TafsirSourceKey,
  UserPersonalSettings,
} from "./types";

const VALID_TAFSIR_SOURCES: readonly TafsirSourceKey[] = [
  "amilus_tafsir",
  "ibn_kathir",
  "jalalayn",
];

const SLUG_REGEX = /^[a-z0-9_-]{1,40}$/;

export const DEFAULT_READING_PREFS: ReadingPreferences = {
  showArabicText: true,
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

export function clampFontScale(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 1;
  }
  return Math.min(1.6, Math.max(0.75, Math.round(value * 100) / 100));
}

function filterAllowedTafsir(raw: unknown): TafsirSourceKey[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<TafsirSourceKey>();
  const out: TafsirSourceKey[] = [];
  for (const item of raw) {
    if (
      typeof item === "string" &&
      (VALID_TAFSIR_SOURCES as readonly string[]).includes(item)
    ) {
      const typed = item as TafsirSourceKey;
      if (!seen.has(typed)) {
        seen.add(typed);
        out.push(typed);
      }
    }
  }
  return out;
}

function filterSlugArray(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === "string" && SLUG_REGEX.test(item) && !seen.has(item)) {
      seen.add(item);
      out.push(item);
      if (out.length >= 12) break;
    }
  }
  return out.length > 0 ? out : undefined;
}

export function sanitizePartialReadingPrefs(
  raw: unknown
): Partial<ReadingPreferences> {
  if (!raw || typeof raw !== "object") return {};
  const obj = raw as Record<string, unknown>;
  const out: Partial<ReadingPreferences> = {};

  const boolKeys = [
    "showArabicText",
    "showWordByWord",
    "showTransliteration",
    "showTransliterationBn",
    "showBengaliTranslation",
    "showEnglishTranslation",
    "showWordMeaningBn",
    "showWordMeaningEn",
    "showTafsir",
  ] as const;

  for (const key of boolKeys) {
    if (typeof obj[key] === "boolean") {
      out[key] = obj[key] as boolean;
    }
  }

  const tafsir = filterAllowedTafsir(obj.selectedTafsirSources);
  if (tafsir) out.selectedTafsirSources = tafsir;

  const bn = filterSlugArray(obj.selectedBnTranslations);
  if (bn) out.selectedBnTranslations = bn;

  const en = filterSlugArray(obj.selectedEnTranslations);
  if (en) out.selectedEnTranslations = en;

  if (obj.arabicFontScale !== undefined) {
    out.arabicFontScale = clampFontScale(obj.arabicFontScale);
  }
  if (obj.transliterationFontScale !== undefined) {
    out.transliterationFontScale = clampFontScale(obj.transliterationFontScale);
  }
  if (obj.translationFontScale !== undefined) {
    out.translationFontScale = clampFontScale(obj.translationFontScale);
  }
  if (obj.tafsirFontScale !== undefined) {
    out.tafsirFontScale = clampFontScale(obj.tafsirFontScale);
  }

  if (obj.readingMode === "verse-by-verse" || obj.readingMode === "mushaf-clean") {
    out.readingMode = obj.readingMode;
  }

  return out;
}

export function normalizeReadingPrefs(
  raw: unknown,
  ensureEditorialSources = false
): ReadingPreferences {
  const partial = sanitizePartialReadingPrefs(raw);
  let selectedBn = partial.selectedBnTranslations ?? DEFAULT_READING_PREFS.selectedBnTranslations;
  let selectedEn = partial.selectedEnTranslations ?? DEFAULT_READING_PREFS.selectedEnTranslations;

  if (ensureEditorialSources) {
    if (!selectedBn.includes("amilus_bn")) selectedBn = ["amilus_bn", ...selectedBn];
    if (!selectedEn.includes("amilus_en")) selectedEn = ["amilus_en", ...selectedEn];
  }

  return {
    ...DEFAULT_READING_PREFS,
    ...partial,
    selectedBnTranslations: selectedBn,
    selectedEnTranslations: selectedEn,
    selectedTafsirSources:
      partial.selectedTafsirSources ?? DEFAULT_READING_PREFS.selectedTafsirSources,
    arabicFontScale: partial.arabicFontScale ?? DEFAULT_READING_PREFS.arabicFontScale,
    transliterationFontScale:
      partial.transliterationFontScale ?? DEFAULT_READING_PREFS.transliterationFontScale,
    translationFontScale:
      partial.translationFontScale ?? DEFAULT_READING_PREFS.translationFontScale,
    tafsirFontScale: partial.tafsirFontScale ?? DEFAULT_READING_PREFS.tafsirFontScale,
  };
}

export function sanitizeUserPersonalSettings(raw: unknown): UserPersonalSettings {
  if (!raw || typeof raw !== "object") return {};
  const obj = raw as Record<string, unknown>;
  const out: UserPersonalSettings = {};

  if (obj.theme === "light" || obj.theme === "dark") {
    out.theme = obj.theme as SiteTheme;
  }
  if (obj.lang === "bn" || obj.lang === "en") {
    out.lang = obj.lang as SiteLanguage;
  }
  if (typeof obj.reciterId === "string" && obj.reciterId.trim().length > 0) {
    out.reciterId = obj.reciterId.trim().slice(0, 80);
  }
  if (obj.readingPrefs && typeof obj.readingPrefs === "object") {
    const cleanPrefs = sanitizePartialReadingPrefs(obj.readingPrefs);
    if (Object.keys(cleanPrefs).length > 0) {
      out.readingPrefs = cleanPrefs;
    }
  }
  if (typeof obj.updated_at === "string" && obj.updated_at.trim().length > 0) {
    out.updated_at = obj.updated_at.trim().slice(0, 64);
  }

  return out;
}

export function mergeUserPersonalSettings(
  existing: UserPersonalSettings,
  patch: UserPersonalSettings
): UserPersonalSettings {
  const mergedReading =
    existing.readingPrefs || patch.readingPrefs
      ? sanitizePartialReadingPrefs({
          ...(existing.readingPrefs ?? {}),
          ...(patch.readingPrefs ?? {}),
        })
      : undefined;

  return sanitizeUserPersonalSettings({
    ...existing,
    ...patch,
    ...(mergedReading ? { readingPrefs: mergedReading } : {}),
  });
}

export function parsePersonalSettingsJson(rawJson: string | null | undefined): UserPersonalSettings {
  if (!rawJson || typeof rawJson !== "string") return {};
  try {
    return sanitizeUserPersonalSettings(JSON.parse(rawJson));
  } catch {
    return {};
  }
}
