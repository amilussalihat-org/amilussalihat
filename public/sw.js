// Amilus Salihat Offline Service Worker (App Shell + Static Quran Data + Cached Recitation Audio)

const SHELL_CACHE = "amilus-shell-v4";
const APP_CACHE = "amilus-app-v4";
const DATA_CACHE = "amilus-quran-data-v1";
const AUDIO_CACHE = "amilus-quran-audio-v1";

const VALID_CACHES = new Set([SHELL_CACHE, APP_CACHE, DATA_CACHE, AUDIO_CACHE]);

const PRECACHE_SHELL = ["/"];
const PRECACHE_APP = [
  "/logo-96.webp?v=3",
  "/site.webmanifest?v=3",
  "/fonts/Bornomala-Regular.woff2",
  "/fonts/Bornomala-Bold.woff2",
];
const PRECACHE_DATA = [
  "/data/surahs/index.json",
  "/data/translations.json",
];

const AUDIO_HOSTS = new Set([
  "everyayah.com",
  "verses.quran.com",
  "audio.qurancdn.com",
  "download.quranicaudio.com",
]);

function isStaticAppAsset(pathname) {
  return (
    pathname.startsWith("/assets/") ||
    pathname.startsWith("/fonts/") ||
    pathname.startsWith("/logo-") ||
    pathname.startsWith("/icon-") ||
    pathname.startsWith("/favicon") ||
    pathname === "/apple-touch-icon.png" ||
    pathname === "/site.webmanifest"
  );
}

function isNonHtmlOkResponse(response) {
  if (!response || !response.ok) return false;
  const ct = (response.headers.get("content-type") || "").toLowerCase();
  return !ct.includes("text/html");
}

async function safeCachePutAll(cacheName, urls) {
  const cache = await caches.open(cacheName);
  await Promise.allSettled(
    urls.map(async (url) => {
      try {
        const res = await fetch(url, { credentials: "same-origin" });
        if (res.ok) {
          await cache.put(url, res);
        }
      } catch {
        // Ignore individual precache failures
      }
    })
  );
}

async function serveAudioWithRange(request, cachedResp) {
  const rangeHeader = request.headers.get("range");
  if (!rangeHeader) {
    return cachedResp;
  }
  const match = /^bytes=(\d+)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) {
    return cachedResp;
  }

  try {
    const buffer = await cachedResp.arrayBuffer();
    const total = buffer.byteLength;
    const start = Math.min(Number.parseInt(match[1], 10) || 0, Math.max(0, total - 1));
    const parsedEnd = match[2] ? Number.parseInt(match[2], 10) : total - 1;
    const end = Math.min(Math.max(start, parsedEnd), Math.max(0, total - 1));
    const slice = buffer.slice(start, end + 1);

    return new Response(slice, {
      status: 206,
      statusText: "Partial Content",
      headers: {
        "Content-Type": cachedResp.headers.get("Content-Type") || "audio/mpeg",
        "Content-Length": String(slice.byteLength),
        "Content-Range": `bytes ${start}-${end}/${total}`,
        "Accept-Ranges": "bytes",
      },
    });
  } catch {
    return cachedResp;
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    Promise.all([
      safeCachePutAll(SHELL_CACHE, PRECACHE_SHELL),
      safeCachePutAll(APP_CACHE, PRECACHE_APP),
      safeCachePutAll(DATA_CACHE, PRECACHE_DATA),
    ]).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("amilus-") && !VALID_CACHES.has(k))
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // External Quran audio CDNs: serve instantly from persistent Audio Cache when cached (supporting Range headers)
  if (url.origin !== self.location.origin) {
    if (AUDIO_HOSTS.has(url.hostname)) {
      event.respondWith(
        caches.open(AUDIO_CACHE).then(async (cache) => {
          const cached = await cache.match(url.href);
          if (cached) {
            return serveAudioWithRange(request, cached);
          }
          return fetch(request);
        })
      );
      return;
    }

    if (url.hostname === "api.qurancdn.com") {
      event.respondWith(
        caches.open(DATA_CACHE).then(async (cache) => {
          const cached = await cache.match(url.href);
          const refreshPromise = fetch(request)
            .then((res) => {
              if (res.ok) {
                void cache.put(url.href, res.clone());
              }
              return res;
            })
            .catch(() => null);
          if (cached) {
            event.waitUntil(refreshPromise);
            return cached;
          }
          const live = await refreshPromise;
          return live || new Response("", { status: 504 });
        })
      );
    }
    return;
  }

  // Never intercept dynamic API routes
  if (url.pathname.startsWith("/api/")) return;

  // SPA navigation requests: network-first (always fresh after deploy), falling back offline to cached "/" shell
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(async (res) => {
          if (res.ok && res.type === "basic") {
            const shellCache = await caches.open(SHELL_CACHE);
            if (url.pathname === "/" || !(await shellCache.match("/"))) {
              await shellCache.put("/", res.clone());
            }
          }
          return res;
        })
        .catch(async () => {
          const shellCache = await caches.open(SHELL_CACHE);
          const fallback =
            (await shellCache.match(url.pathname)) || (await shellCache.match("/"));
          return (
            fallback ||
            new Response("Offline", {
              status: 503,
              headers: { "Content-Type": "text/plain; charset=utf-8" },
            })
          );
        })
    );
    return;
  }

  // Immutable static JS/CSS/fonts/brand assets: cache-first
  if (isStaticAppAsset(url.pathname)) {
    event.respondWith(
      caches.open(APP_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const res = await fetch(request);
        if (isNonHtmlOkResponse(res)) {
          await cache.put(request, res.clone());
        }
        return res;
      })
    );
    return;
  }

  // Static Quran JSON bundles (/data/*): stale-while-revalidate
  if (url.pathname.startsWith("/data/")) {
    event.respondWith(
      caches.open(DATA_CACHE).then(async (cache) => {
        const cached = await cache.match(url.pathname);
        const networkFetch = fetch(request)
          .then((res) => {
            if (isNonHtmlOkResponse(res)) {
              void cache.put(url.pathname, res.clone());
            }
            return res;
          })
          .catch(() => null);
        if (cached) {
          event.waitUntil(networkFetch);
          return cached;
        }
        const live = await networkFetch;
        return live || new Response("Offline", { status: 503 });
      })
    );
  }
});
