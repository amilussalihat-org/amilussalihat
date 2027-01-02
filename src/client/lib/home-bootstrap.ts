import type {
  Article,
  CustomPageNavItem,
  DonationFund,
  SocialActivity,
} from "../../shared/types";
import type { PageCopySettings } from "../../shared/page-copy";
import type { SocialLinksSettings } from "../../shared/site-settings";
import { apiFetch } from "./api";

export interface HomeBootstrapResponse {
  funds: DonationFund[];
  total_raised: number;
  activities: SocialActivity[];
  articles: Article[];
  socialLinks: SocialLinksSettings;
  pageCopy?: PageCopySettings;
  navPages?: CustomPageNavItem[];
}

export interface PublicSiteSettingsResponse {
  socialLinks: SocialLinksSettings;
  pageCopy: PageCopySettings;
  navPages?: CustomPageNavItem[];
}

declare global {
  interface Window {
    __AMILUS_HOME_PROMISE__?: Promise<HomeBootstrapResponse | null>;
  }
}

let cachedHomePromise: Promise<HomeBootstrapResponse | null> | null = null;
let cachedPublicSettingsPromise: Promise<PublicSiteSettingsResponse | null> | null = null;

/**
 * Reads the early T=0 preloaded `/api/home` response if started in index.html,
 * falling back to standard `apiFetch` (with 503 static resilience) cleanly.
 */
export function getHomeBootstrapData(): Promise<HomeBootstrapResponse | null> {
  if (typeof window !== "undefined" && window.__AMILUS_HOME_PROMISE__) {
    const early = window.__AMILUS_HOME_PROMISE__;
    window.__AMILUS_HOME_PROMISE__ = undefined;
    cachedHomePromise = early.then(async (res) => {
      if (res && Array.isArray(res.funds)) return res;
      return await fetchHomeFallback();
    });
    return cachedHomePromise;
  }

  if (!cachedHomePromise) {
    cachedHomePromise = fetchHomeFallback();
  }
  return cachedHomePromise;
}

/**
 * Loads `{ socialLinks, pageCopy }` once per session: reuses `/api/home` when on Home
 * or already fetched, otherwise shares a single Edge-cached `/api/site-settings/public` request.
 */
export function getPublicSiteSettings(): Promise<PublicSiteSettingsResponse | null> {
  const isHome = typeof window !== "undefined" && window.location?.pathname === "/";
  if (isHome || cachedHomePromise) {
    return getHomeBootstrapData().then(async (boot) => {
      if (boot?.socialLinks && boot.pageCopy !== undefined) {
        return {
          socialLinks: boot.socialLinks,
          pageCopy: boot.pageCopy,
        };
      }
      return await fetchPublicSiteSettingsDirect();
    });
  }
  return fetchPublicSiteSettingsDirect();
}

function fetchPublicSiteSettingsDirect(): Promise<PublicSiteSettingsResponse | null> {
  if (!cachedPublicSettingsPromise) {
    cachedPublicSettingsPromise = apiFetch<PublicSiteSettingsResponse>("/api/site-settings/public")
      .catch(() => null);
  }
  return cachedPublicSettingsPromise;
}

async function fetchHomeFallback(): Promise<HomeBootstrapResponse | null> {
  try {
    return await apiFetch<HomeBootstrapResponse>("/api/home");
  } catch {
    return null;
  }
}

export function clearHomeBootstrapCache(): void {
  cachedHomePromise = null;
  cachedPublicSettingsPromise = null;
}
