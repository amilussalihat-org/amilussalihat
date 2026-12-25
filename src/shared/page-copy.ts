import type { SiteLanguage } from "./types";

export const PAGE_IDS = [
  "home",
  "header",
  "footer",
  "quran",
  "surah",
  "activities",
  "donate",
  "articles",
  "membership",
  "profile",
  "modals",
] as const;

export type PageId = (typeof PAGE_IDS)[number];

export interface PageTextOverride {
  bn?: string;
  en?: string;
}

export type PageCopySettings = Partial<Record<PageId, Record<string, PageTextOverride>>>;

export const PAGE_COPY_SETTING_KEY = "page_copy";

const VALID_PAGE_ID_SET = new Set<string>(PAGE_IDS);

function sanitizeSingleValue(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().slice(0, 1500);
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Normalizes and validates page text/button overrides stored under `site_settings`.
 * Empty overrides are omitted so unchanged UI copy keeps falling back to code defaults.
 */
export function sanitizePageCopySettings(input: unknown): PageCopySettings {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {};
  }

  const out: PageCopySettings = {};
  for (const [rawPageId, rawEntries] of Object.entries(input as Record<string, unknown>)) {
    if (!VALID_PAGE_ID_SET.has(rawPageId)) continue;
    if (!rawEntries || typeof rawEntries !== "object" || Array.isArray(rawEntries)) continue;

    const cleanPageMap: Record<string, PageTextOverride> = {};
    let entryCount = 0;

    for (const [rawKey, rawVal] of Object.entries(rawEntries as Record<string, unknown>)) {
      if (entryCount >= 350) break;
      const cleanKey = rawKey.slice(0, 400);
      if (!cleanKey || !rawVal || typeof rawVal !== "object" || Array.isArray(rawVal)) continue;

      const typedVal = rawVal as Record<string, unknown>;
      const bn = sanitizeSingleValue(typedVal.bn);
      const en = sanitizeSingleValue(typedVal.en);
      if (!bn && !en) continue;

      const cleanEntry: PageTextOverride = {};
      if (bn) cleanEntry.bn = bn;
      if (en) cleanEntry.en = en;
      cleanPageMap[cleanKey] = cleanEntry;
      entryCount++;
    }

    if (entryCount > 0) {
      out[rawPageId as PageId] = cleanPageMap;
    }
  }
  return out;
}

export function parsePageCopyJson(raw: string | null | undefined): PageCopySettings {
  if (!raw) return {};
  try {
    return sanitizePageCopySettings(JSON.parse(raw));
  } catch {
    return {};
  }
}

/**
 * Resolves edited page text/button copy with automatic fallback to original `bn`/`en` defaults.
 */
export function resolvePageText(
  settings: PageCopySettings | null | undefined,
  pageId: PageId,
  lang: SiteLanguage,
  bn: string,
  en: string,
  explicitKey?: string
): string {
  const scoped = settings?.[pageId];
  if (scoped) {
    const defaultKey = bn || en;
    const entry =
      (explicitKey ? scoped[explicitKey] : undefined) ??
      (defaultKey ? scoped[defaultKey] : undefined);
    if (entry) {
      const override = lang === "en" ? entry.en : entry.bn;
      if (typeof override === "string" && override.length > 0) {
        return override;
      }
    }
  }
  return lang === "en" ? en : bn;
}
