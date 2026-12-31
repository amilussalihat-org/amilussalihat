export interface SocialLinksSettings {
  facebook_url: string;
  youtube_url: string;
  whatsapp_url: string;
  telegram_url: string;
  email: string;
}

export const SOCIAL_LINKS_SETTING_KEY = "social_links";

export const DEFAULT_SOCIAL_LINKS: SocialLinksSettings = {
  facebook_url: "https://www.facebook.com",
  youtube_url: "https://www.youtube.com",
  whatsapp_url: "https://wa.me",
  telegram_url: "https://t.me",
  email: "mailto:contact@amilussalihat.org",
};

export const ADMIN_OFFICIAL_CATEGORY = "আমিলুস সালিহাত/Amilus Salihat";

export function normalizeCategoryName(raw: unknown): string {
  return String(raw ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

/**
 * Checks whether a category string matches the Admin-only official category
 * ("আমিলুস সালিহাত/Amilus Salihat"), regardless of spacing around '/'.
 */
export function isReservedAdminCategory(raw: unknown): boolean {
  const normalized = normalizeCategoryName(raw)
    .replace(/\s*\/\s*/g, "/")
    .toLowerCase();
  return (
    normalized === "আমিলুস সালিহাত/amilus salihat" ||
    normalized === "amilus salihat/আমিলুস সালিহাত"
  );
}

/**
 * Normalizes article categories from JSON string, array, or primary category fallback into deduplicated names.
 */
export function parseArticleCategories(rawCategories: unknown, primaryCategory?: unknown): string[] {
  let candidates: string[] = [];
  if (Array.isArray(rawCategories)) {
    candidates = rawCategories.map((item) => String(item ?? ""));
  } else if (typeof rawCategories === "string") {
    const trimmed = rawCategories.trim();
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          candidates = parsed.map((item) => String(item ?? ""));
        } else if (trimmed) {
          candidates = [trimmed];
        }
      } catch {
        candidates = trimmed ? [trimmed] : [];
      }
    } else if (trimmed) {
      candidates = [trimmed];
    }
  }

  const cleanPrimary = normalizeCategoryName(primaryCategory);
  if (cleanPrimary) {
    candidates = [...candidates, cleanPrimary];
  }

  const seen = new Set<string>();
  const result: string[] = [];
  for (const rawCat of candidates) {
    const clean = normalizeCategoryName(rawCat);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
    if (result.length >= 12) break;
  }
  return result;
}

export function serializeArticleCategories(rawCategories: unknown, primaryCategory?: unknown): string {
  return JSON.stringify(parseArticleCategories(rawCategories, primaryCategory));
}

export type SocialChannelKind = "facebook" | "youtube" | "whatsapp" | "telegram" | "email";

function isDangerousScheme(val: string): boolean {
  return /^(?:javascript|data|vbscript|file):/i.test(val.trim());
}

/**
 * Normalizes a social media link or email entered in Admin Dashboard into a safe clickable href.
 * Returns "" when blank so Admins can intentionally hide individual channels.
 */
export function normalizeSocialInput(raw: string | undefined | null, kind: SocialChannelKind): string {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed || isDangerousScheme(trimmed)) return "";

  if (kind === "email") {
    const cleaned = trimmed.replace(/^mailto:/i, "").trim();
    if (!cleaned || !cleaned.includes("@")) return "";
    return `mailto:${cleaned}`;
  }

  if (kind === "whatsapp") {
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    if (/^wa\.me\//i.test(trimmed)) return `https://${trimmed}`;
    const digits = trimmed.replace(/[^\d]/g, "");
    if (digits.length >= 6) {
      const normalizedPhone = digits.startsWith("0") ? `88${digits}` : digits;
      return `https://wa.me/${normalizedPhone}`;
    }
    return `https://${trimmed.replace(/^\/+/, "")}`;
  }

  if (kind === "telegram") {
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    if (/^t\.me\//i.test(trimmed)) return `https://${trimmed}`;
    if (trimmed.startsWith("@")) return `https://t.me/${trimmed.slice(1)}`;
    if (!trimmed.includes(".") && !trimmed.includes("/")) return `https://t.me/${trimmed}`;
    return `https://${trimmed.replace(/^\/+/, "")}`;
  }

  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed.replace(/^\/+/, "")}`;
}

export function sanitizeSocialLinks(input: Partial<SocialLinksSettings> | null | undefined): SocialLinksSettings {
  if (!input || typeof input !== "object") {
    return { ...DEFAULT_SOCIAL_LINKS };
  }
  return {
    facebook_url:
      input.facebook_url === undefined
        ? DEFAULT_SOCIAL_LINKS.facebook_url
        : normalizeSocialInput(input.facebook_url, "facebook"),
    youtube_url:
      input.youtube_url === undefined
        ? DEFAULT_SOCIAL_LINKS.youtube_url
        : normalizeSocialInput(input.youtube_url, "youtube"),
    whatsapp_url:
      input.whatsapp_url === undefined
        ? DEFAULT_SOCIAL_LINKS.whatsapp_url
        : normalizeSocialInput(input.whatsapp_url, "whatsapp"),
    telegram_url:
      input.telegram_url === undefined
        ? DEFAULT_SOCIAL_LINKS.telegram_url
        : normalizeSocialInput(input.telegram_url, "telegram"),
    email:
      input.email === undefined
        ? DEFAULT_SOCIAL_LINKS.email
        : normalizeSocialInput(input.email, "email"),
  };
}

export function parseSocialLinksJson(raw: string | null | undefined): SocialLinksSettings {
  if (!raw) return { ...DEFAULT_SOCIAL_LINKS };
  try {
    const parsed = JSON.parse(raw) as Partial<SocialLinksSettings>;
    return sanitizeSocialLinks(parsed);
  } catch {
    return { ...DEFAULT_SOCIAL_LINKS };
  }
}

export function displayEmailAddress(emailHref: string): string {
  return emailHref.replace(/^mailto:/i, "").trim();
}

/**
 * Normalizes article tags from JSON string, comma-separated input, or array into deduplicated strings.
 */
export function parseArticleTags(raw: unknown): string[] {
  let candidates: string[] = [];
  if (Array.isArray(raw)) {
    candidates = raw.map((item) => String(item ?? ""));
  } else if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          candidates = parsed.map((item) => String(item ?? ""));
        } else {
          candidates = trimmed.split(",");
        }
      } catch {
        candidates = trimmed.split(",");
      }
    } else {
      candidates = trimmed.split(",");
    }
  } else {
    return [];
  }

  const seen = new Set<string>();
  const result: string[] = [];
  for (const rawTag of candidates) {
    const clean = rawTag.replace(/\s+/g, " ").trim().slice(0, 50);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
    if (result.length >= 20) break;
  }
  return result;
}

export function serializeArticleTags(raw: unknown): string {
  return JSON.stringify(parseArticleTags(raw));
}

export function normalizeArticleRecord<
  T extends { tags?: unknown; category?: unknown; categories?: unknown },
>(
  article: T
): Omit<T, "tags" | "categories"> & { categories: string[]; tags: string[] } {
  const categories = parseArticleCategories(article.categories, article.category);
  const primaryCategory =
    normalizeCategoryName(article.category) || categories[0] || "Quranic Reflections";
  return {
    ...article,
    category: primaryCategory,
    categories,
    tags: parseArticleTags(article.tags),
  };
}
