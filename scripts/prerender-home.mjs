import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import react from "@vitejs/plugin-react";
import { build } from "vite";
import {
  BOOT_SCRIPT_CSP_HASH,
  renderPublicHeadersFile,
} from "../src/shared/security-headers.ts";

const rootDir = process.cwd();
const clientDistDir = path.join(rootDir, "dist", "client");
const ssrOutDir = path.join(rootDir, "dist", ".ssr");

function collectUsedClassTokens(html) {
  const tokens = new Set();
  const re = /class="([^"]+)"/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    for (const cls of m[1].split(/\s+/)) {
      if (cls) tokens.add(cls);
    }
  }
  return tokens;
}

/**
 * Splits a CSS body into top-level statements/blocks safely respecting braces and strings.
 */
function splitCssTopLevel(css) {
  const blocks = [];
  let start = 0;
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    const prev = i > 0 ? css[i - 1] : "";
    if (ch === "'" && !inDouble && prev !== "\\") inSingle = !inSingle;
    else if (ch === '"' && !inSingle && prev !== "\\") inDouble = !inDouble;
    else if (!inSingle && !inDouble) {
      if (ch === "{") {
        depth++;
      } else if (ch === "}") {
        depth--;
        if (depth === 0) {
          blocks.push(css.slice(start, i + 1));
          start = i + 1;
        }
      } else if (ch === ";" && depth === 0) {
        blocks.push(css.slice(start, i + 1));
        start = i + 1;
      }
    }
  }
  const rest = css.slice(start).trim();
  if (rest) blocks.push(rest);
  return blocks;
}

function unescapeCssIdent(sel) {
  return sel.replace(/\\(.)/g, "$1");
}

function selectorMatchesUsed(selectorPart, usedClasses) {
  const dotMatches = selectorPart.match(/\.((?:\\.|[A-Za-z0-9_-])+)/g);
  if (!dotMatches || dotMatches.length === 0) return true;
  // Require at least one non-`.dark` class token in the selector to exist in prerendered DOM
  const classNames = dotMatches
    .map((raw) => unescapeCssIdent(raw.slice(1)))
    .filter((name) => name !== "dark" && !name.startsWith("amilus-"));
  if (classNames.length === 0) return true;
  return classNames.some((c) => usedClasses.has(c));
}

function filterRuleList(cssInner, usedClasses) {
  const out = [];
  for (const blk of splitCssTopLevel(cssInner)) {
    const trimmed = blk.trim();
    if (!trimmed) continue;
    const braceIdx = trimmed.indexOf("{");
    if (braceIdx === -1) {
      out.push(trimmed);
      continue;
    }
    const header = trimmed.slice(0, braceIdx).trim();
    const inner = trimmed.slice(braceIdx + 1, -1);

    if (
      header.startsWith("@media") ||
      header.startsWith("@supports") ||
      header.startsWith("@layer")
    ) {
      const keptInner = filterRuleList(inner, usedClasses);
      if (keptInner) {
        out.push(`${header}{${keptInner}}`);
      }
      continue;
    }

    if (selectorMatchesUsed(header, usedClasses)) {
      out.push(trimmed);
    }
  }
  return out.join("");
}

function extractCriticalCss(fullCss, usedClasses) {
  const keepAlwaysPrefix = [
    "@layer properties",
    "@layer theme",
    "@layer base",
    "@font-face",
    "@property ",
    "@keyframes ",
    ".font-",
    "html[lang",
    ".btn-",
    ".below-fold-section",
  ];
  const criticalParts = [];

  for (const blk of splitCssTopLevel(fullCss)) {
    const trimmed = blk.trim();
    if (!trimmed) continue;
    const clean = trimmed.replace(/^\/\*[\s\S]*?\*\/\s*/, "");
    if (!clean) continue;

    if (clean.startsWith("@layer utilities")) {
      const braceIdx = clean.indexOf("{");
      if (braceIdx !== -1) {
        const inner = clean.slice(braceIdx + 1, -1);
        const filtered = filterRuleList(inner, usedClasses);
        if (filtered) {
          criticalParts.push(`@layer utilities{${filtered}}`);
        }
      }
      continue;
    }

    if (clean.startsWith("@layer components;")) {
      criticalParts.push("@layer components;");
      continue;
    }

    if (keepAlwaysPrefix.some((p) => clean.startsWith(p))) {
      criticalParts.push(clean);
      continue;
    }

    if (clean.startsWith(".dark ")) {
      const rest = clean.slice(6);
      if (rest.startsWith(".btn-")) {
        criticalParts.push(clean);
      }
    }
  }

  return criticalParts.join("").replace(/<\/style>/gi, "<\\/style>");
}

async function main() {
  await build({
    root: rootDir,
    configFile: false,
    logLevel: "silent",
    plugins: [react()],
    resolve: {
      alias: {
        "@": "/src",
      },
    },
    build: {
      ssr: path.join(rootDir, "src", "client", "entry-prerender.tsx"),
      outDir: ssrOutDir,
      emptyOutDir: true,
      rollupOptions: {
        output: {
          format: "es",
          entryFileNames: "entry-prerender.mjs",
        },
      },
    },
    ssr: {
      noExternal: ["lucide-react", "react-router-dom"],
    },
  });

  const entryPath = path.join(ssrOutDir, "entry-prerender.mjs");
  const mod = await import(pathToFileURL(entryPath).href);
  const renderedHtml = mod.renderHomeHtml();

  const indexPath = path.join(clientDistDir, "index.html");
  let html = fs.readFileSync(indexPath, "utf8");

  const scriptMatch = html.match(/<script type="module" crossorigin src="(\/assets\/[^"]+\.js)"><\/script>/);
  const cssMatch = html.match(/<link rel="stylesheet" crossorigin href="(\/assets\/[^"]+\.css)">/);

  if (cssMatch) {
    const cssRelPath = cssMatch[1].replace(/^\//, "");
    const cssFullPath = path.join(clientDistDir, cssRelPath);
    if (fs.existsSync(cssFullPath)) {
      const fullCss = fs.readFileSync(cssFullPath, "utf8");
      const usedClasses = collectUsedClassTokens(renderedHtml);
      const criticalCss = extractCriticalCss(fullCss, usedClasses);

      const preloadMainJs = scriptMatch
        ? `<link rel="modulepreload" crossorigin href="${scriptMatch[1]}">`
        : "";
      const asyncFullCss =
        `<link rel="preload" as="style" crossorigin href="${cssMatch[1]}">` +
        `<link rel="stylesheet" crossorigin href="${cssMatch[1]}" media="print" data-amilus-css="1" data-amilus-async-css="main">` +
        `<noscript><link rel="stylesheet" crossorigin href="${cssMatch[1]}"></noscript>`;

      html = html.replace(
        cssMatch[0],
        `${preloadMainJs}\n    <style id="amilus-critical-css">${criticalCss}</style>\n    ${asyncFullCss}`
      );
      console.log(
        `Critical CSS extracted: ${(Buffer.byteLength(criticalCss, "utf8") / 1024).toFixed(1)} kB raw (full CSS: ${(Buffer.byteLength(fullCss, "utf8") / 1024).toFixed(1)} kB)`
      );
    }
  }

  html = html.replace(
    '<div id="root"></div>',
    `<div id="root" data-prerendered="1">${renderedHtml}</div>`
  );

  // Compute exact inline script SHA-256 hashes from final built HTML and keep `_headers` locked in sync
  const inlineScriptHashes = [];
  const inlineScriptRe = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  let scriptMatchHash;
  while ((scriptMatchHash = inlineScriptRe.exec(html)) !== null) {
    const body = scriptMatchHash[1] ?? "";
    if (body.length > 0) {
      const digest = crypto.createHash("sha256").update(body, "utf8").digest("base64");
      inlineScriptHashes.push(`sha256-${digest}`);
    }
  }
  const activeHashes = inlineScriptHashes.length > 0 ? inlineScriptHashes : [BOOT_SCRIPT_CSP_HASH];
  if (!activeHashes.includes(BOOT_SCRIPT_CSP_HASH)) {
    throw new Error(
      `Boot script CSP hash drift detected: expected ${BOOT_SCRIPT_CSP_HASH}, got ${activeHashes.join(", ")}`
    );
  }

  fs.writeFileSync(indexPath, html, "utf8");
  const headersOut = renderPublicHeadersFile(activeHashes);
  fs.writeFileSync(path.join(clientDistDir, "_headers"), headersOut, "utf8");
  fs.writeFileSync(path.join(rootDir, "public", "_headers"), headersOut, "utf8");
  fs.rmSync(ssrOutDir, { recursive: true, force: true });

  const sizeKb = (Buffer.byteLength(html, "utf8") / 1024).toFixed(1);
  console.log(`Prerendered homepage shell into dist/client/index.html (${sizeKb} kB raw)`);
}

main().catch((err) => {
  console.error("Homepage prerender failed:", err);
  process.exit(1);
});
