interface ClientCacheEntry {
  data: unknown;
  expiresAt: number;
}

const SESSION_PREFIX = "amilus_api_v1:";
const clientCache = new Map<string, ClientCacheEntry>();
const MAX_CLIENT_CACHE_ENTRIES = 60;

function getClientCacheTtlMs(path: string): number {
  if (/^\/api\/(?:surahs|translations)(?:\/|\?|$)/.test(path)) {
    return 30 * 60 * 1000; // 30 minutes in-session for Quran directory & chapters
  }
  if (/^\/api\/(?:search|articles|funds|activities|health)(?:\/|\?|$)/.test(path)) {
    return 5 * 60 * 1000; // 5 minutes for public content & searches
  }
  return 0;
}

function shouldPersistInSession(path: string): boolean {
  return /^\/api\/(?:surahs|translations)(?:\/\d+|\?|$)/.test(path);
}

function readClientCache(key: string): unknown | undefined {
  const now = Date.now();
  const mem = clientCache.get(key);
  if (mem) {
    if (mem.expiresAt > now) {
      return mem.data;
    }
    clientCache.delete(key);
  }

  if (typeof sessionStorage !== "undefined" && shouldPersistInSession(key)) {
    try {
      const raw = sessionStorage.getItem(`${SESSION_PREFIX}${key}`);
      if (raw) {
        const parsed = JSON.parse(raw) as ClientCacheEntry;
        if (parsed && parsed.expiresAt > now) {
          clientCache.set(key, parsed);
          return parsed.data;
        }
        sessionStorage.removeItem(`${SESSION_PREFIX}${key}`);
      }
    } catch {
      // Ignore storage errors
    }
  }
  return undefined;
}

function writeClientCache(key: string, data: unknown, ttlMs: number): void {
  if (ttlMs <= 0) return;
  const entry: ClientCacheEntry = { data, expiresAt: Date.now() + ttlMs };
  if (clientCache.size >= MAX_CLIENT_CACHE_ENTRIES) {
    const oldest = clientCache.keys().next().value;
    if (oldest !== undefined) clientCache.delete(oldest);
  }
  clientCache.set(key, entry);

  if (typeof sessionStorage !== "undefined" && shouldPersistInSession(key)) {
    try {
      const serialized = JSON.stringify(entry);
      if (serialized.length < 1_500_000) {
        sessionStorage.setItem(`${SESSION_PREFIX}${key}`, serialized);
      }
    } catch {
      // Ignore quota exceeded in sessionStorage
    }
  }
}

export function clearClientApiCache(): void {
  clientCache.clear();
  if (typeof sessionStorage !== "undefined") {
    try {
      for (const key of Object.keys(sessionStorage)) {
        if (key.startsWith(SESSION_PREFIX)) {
          sessionStorage.removeItem(key);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
}

export async function apiFetch<T>(
  input: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const method = (init.method ?? "GET").toUpperCase();
  const isDynamicEndpoint =
    /^\/api\/(?:auth|member|admin|comments|donations\/lookup)(?:\/|\?|$)/.test(input);
  const onAdminRoute =
    typeof window !== "undefined" && window.location.pathname.startsWith("/admin");

  if (method !== "GET") {
    clearClientApiCache();
  }

  const ttlMs =
    method === "GET" &&
    !isDynamicEndpoint &&
    !onAdminRoute &&
    init.cache !== "no-store" &&
    init.cache !== "reload"
      ? getClientCacheTtlMs(input)
      : 0;

  if (ttlMs > 0) {
    const hit = readClientCache(input);
    if (hit !== undefined) {
      return hit as T;
    }
  }

  const res = await fetch(input, {
    ...init,
    headers,
    credentials: "same-origin",
    cache: init.cache ?? (method !== "GET" || isDynamicEndpoint || onAdminRoute ? "no-store" : "default"),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof (data as { error?: unknown }).error === "string"
        ? (data as { error: string }).error
        : `Request failed with status ${res.status}`;
    throw new Error(message);
  }

  if (ttlMs > 0) {
    writeClientCache(input, data, ttlMs);
  }

  return data as T;
}
