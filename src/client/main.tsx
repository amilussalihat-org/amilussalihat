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
