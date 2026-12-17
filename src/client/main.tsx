import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { App } from "./App";
import "./index.css";

// Automatically recover once if a stale tab requests a hashed Vite chunk from a superseded deploy
window.addEventListener("vite:preloadError", (event) => {
  event.preventDefault();
  const key = "amilus_chunk_reload_at";
  try {
    const prev = Number(sessionStorage.getItem(key) || "0");
    if (Date.now() - prev > 15000) {
      sessionStorage.setItem(key, String(Date.now()));
      window.location.reload();
    }
  } catch {
    window.location.reload();
  }
});

const rootEl = document.getElementById("root")!;
const isDark = document.documentElement.classList.contains("dark");
const isEn = document.documentElement.lang === "en";
const isHomePath = window.location.pathname === "/" && window.location.search === "";
const canHydrate = rootEl.dataset.prerendered === "1" && isHomePath && !isDark && !isEn;

document.documentElement.classList.remove("amilus-subroute", "amilus-en-reset");

document
  .querySelectorAll<HTMLLinkElement>("link[data-amilus-async-css], link[data-amilus-css]")
  .forEach((linkEl) => {
    const promote = () => {
      linkEl.media = "all";
      if (linkEl.hasAttribute("data-amilus-css")) {
        linkEl.dataset.loaded = "1";
      }
      linkEl.dataset.amilusPromoted = "1";
    };
    if (linkEl.sheet || linkEl.media === "all") {
      promote();
    } else {
      linkEl.addEventListener("load", promote, { once: true });
    }
  });

if (canHydrate) {
  hydrateRoot(
    rootEl,
    <StrictMode>
      <App />
    </StrictMode>
  );
} else {
  rootEl.innerHTML = "";
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}

// Register offline service worker cleanly and mirror initial boot scripts/styles into CacheStorage
if (typeof window !== "undefined" && "serviceWorker" in navigator) {
  const warmBootAssetsForOffline = async () => {
    if (typeof caches === "undefined" || navigator.onLine === false) return;
    try {
      const origin = window.location.origin;
      const urls = new Set<string>(["/"]);
      document
        .querySelectorAll<HTMLElement>(
          'script[src], link[rel="stylesheet"][href], link[rel="modulepreload"][href]'
        )
        .forEach((el) => {
          const raw = el.getAttribute("src") || el.getAttribute("href");
          if (!raw) return;
          try {
            const u = new URL(raw, origin);
            if (u.origin === origin && (u.pathname.startsWith("/assets/") || u.pathname.startsWith("/fonts/"))) {
              urls.add(u.pathname);
            }
          } catch {
            // Ignore malformed URLs
          }
        });
      const appCache = await caches.open("amilus-app-v1");
      await Promise.allSettled(
        Array.from(urls)
          .filter((p) => p !== "/")
          .map(async (p) => {
            if (await appCache.match(p)) return;
            const res = await fetch(p, { cache: "force-cache", credentials: "same-origin" });
            const ct = (res.headers.get("content-type") || "").toLowerCase();
            if (res.ok && !ct.includes("text/html")) {
              await appCache.put(p, res);
            }
          })
      );
      const shellCache = await caches.open("amilus-shell-v1");
      if (!(await shellCache.match("/"))) {
        const res = await fetch("/", { cache: "force-cache", credentials: "same-origin" });
        if (res.ok) await shellCache.put("/", res);
      }
    } catch {
      // Best-effort offline cache warming
    }
  };

  const registerSw = () => {
    void navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then(() => warmBootAssetsForOffline())
      .catch(() => {});
  };
  if (document.readyState === "complete") {
    window.setTimeout(registerSw, 0);
  } else {
    window.addEventListener("load", registerSw, { once: true });
  }
}
