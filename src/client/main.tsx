import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { App } from "./App";
import "./index.css";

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
