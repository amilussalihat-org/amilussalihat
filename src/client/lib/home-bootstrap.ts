import type { Article, DonationFund, SocialActivity } from "../../shared/types";
import type { SocialLinksSettings } from "../../shared/site-settings";
import { apiFetch } from "./api";

export interface HomeBootstrapResponse {
  funds: DonationFund[];
  total_raised: number;
  activities: SocialActivity[];
  articles: Article[];
  socialLinks: SocialLinksSettings;
}

declare global {
  interface Window {
    __AMILUS_HOME_PROMISE__?: Promise<HomeBootstrapResponse | null>;
  }
}

let cachedHomePromise: Promise<HomeBootstrapResponse | null> | null = null;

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

async function fetchHomeFallback(): Promise<HomeBootstrapResponse | null> {
  try {
    return await apiFetch<HomeBootstrapResponse>("/api/home");
  } catch {
    return null;
  }
}

export function clearHomeBootstrapCache(): void {
  cachedHomePromise = null;
}
