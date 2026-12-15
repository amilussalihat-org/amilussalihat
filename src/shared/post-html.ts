/**
 * Utilities for safe rich-text post authoring, sanitization, auto-format cleanup,
 * and backward-compatible Markdown-to-HTML conversion for Amilus Salihat articles.
 */

const STRIP_WITH_BODY_REGEX =
  /<(script|style|iframe|object|embed|svg|math|form|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/gi;
const SELF_CLOSING_DANGEROUS_REGEX =
  /<(script|style|iframe|object|embed|svg|math|form|input|textarea|button|select|meta|link|base)\b[^>]*\/?>/gi;

const ALLOWED_TAGS = new Set([
  "h1",
  "h2",
  "h3",
  "h4",
  "p",
  "br",
  "hr",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "code",
  "div",
  "span",
  "a",
]);

const VOID_TAGS = new Set(["br", "hr"]);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const BARE_DOMAIN_RE =
  /^[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+(?::\d+)?(?:[/?#][^\s]*)?$/;

function isSafeHref(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") || trimmed.startsWith("#")) return true;
  return /^(https?:|mailto:)/i.test(trimmed);
}

/**
 * Normalizes and validates user-entered URLs for the Rich Text Editor link builder.
 * Allows relative routes (`/surah/2`), anchors (`#...`), `http(s)://`, `mailto:`, and bare domains.
 * Rejects dangerous protocols such as `javascript:` or `data:`.
 */
export function normalizePostLinkHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (trimmed.startsWith("/") || trimmed.startsWith("#")) return trimmed;
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return null;
  if (/^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed)) {
    return trimmed;
  }
  if (/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(trimmed)) {
    return `mailto:${trimmed}`;
  }
  if (BARE_DOMAIN_RE.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
}

/**
 * Checks whether content already uses HTML structure rather than plain text / Markdown.
 */
export function looksLikeHtml(input: string): boolean {
  if (!input) return false;
  return /<(h[1-6]|p|div|ul|ol|li|blockquote|strong|b|em|i|br|hr|a|pre|code)\b[^>]*>/i.test(
    input
  );
}

/**
 * Strips all HTML tags to extract readable plain text (used for excerpts / word counts).
 */
export function stripHtmlToText(input: string): string {
  if (!input) return "";
  return input
    .replace(STRIP_WITH_BODY_REGEX, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Generates a clean plain-text summary excerpt from editorial HTML or Markdown.
 */
export function buildAutoExcerpt(rawContent: string, maxLength = 220): string {
  if (!rawContent || !rawContent.trim()) return "";
  const asHtml = looksLikeHtml(rawContent) ? rawContent : markdownToHtml(rawContent);
  const plain = stripHtmlToText(asHtml)
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
  if (!plain) return "";
  if (plain.length <= maxLength) return plain;
  const slice = plain.slice(0, maxLength);
  const lastSpace = slice.lastIndexOf(" ");
  const clipped = lastSpace > Math.floor(maxLength * 0.6) ? slice.slice(0, lastSpace) : slice;
  return `${clipped.trim()}...`;
}

function convertInlineMarkdown(raw: string): string {
  // Preserve already valid inline HTML tags like <strong> or <em> if mixed
  const escaped = looksLikeHtml(raw) ? raw : escapeHtml(raw);
  return escaped
    .replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (_m, label: string, url: string) => {
      const normalized = normalizePostLinkHref(url);
      if (!normalized) return label;
      const safeHref = escapeHtml(normalized);
      const isExternal = /^https?:\/\//i.test(normalized);
      return isExternal
        ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${label}</a>`
        : `<a href="${safeHref}">${label}</a>`;
    })
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*\n]+)\*/g, "<em>$1</em>")
    .replace(/`([^`\n]+)`/g, "<code>$1</code>");
}

/**
 * Converts plain text or Markdown into semantic editorial HTML.
 */
export function markdownToHtml(md: string): string {
  if (!md || !md.trim()) return "";
  const lines = md.split(/\r?\n/);
  const blocks: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i++;
      continue;
    }

    if (line === "---" || line === "***") {
      blocks.push("<hr>");
      i++;
      continue;
    }

    if (line.startsWith("### ")) {
      blocks.push(`<h3>${convertInlineMarkdown(line.slice(4))}</h3>`);
      i++;
      continue;
    }
    if (line.startsWith("## ")) {
      blocks.push(`<h2>${convertInlineMarkdown(line.slice(3))}</h2>`);
      i++;
      continue;
    }
    if (line.startsWith("# ")) {
      blocks.push(`<h1>${convertInlineMarkdown(line.slice(2))}</h1>`);
      i++;
      continue;
    }

    if (line.startsWith("> ")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("> ")) {
        quoteLines.push(convertInlineMarkdown(lines[i].trim().slice(2)));
        i++;
      }
      blocks.push(`<blockquote><p>${quoteLines.join("<br>")}</p></blockquote>`);
      continue;
    }

    if (line.startsWith("- ") || line.startsWith("* ")) {
      const items: string[] = [];
      while (
        i < lines.length &&
        (lines[i].trim().startsWith("- ") || lines[i].trim().startsWith("* "))
      ) {
        items.push(`<li>${convertInlineMarkdown(lines[i].trim().slice(2))}</li>`);
        i++;
      }
      blocks.push(`<ul>\n  ${items.join("\n  ")}\n</ul>`);
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(
          `<li>${convertInlineMarkdown(lines[i].trim().replace(/^\d+\.\s+/, ""))}</li>`
        );
        i++;
      }
      blocks.push(`<ol>\n  ${items.join("\n  ")}\n</ol>`);
      continue;
    }

    blocks.push(`<p>${convertInlineMarkdown(line)}</p>`);
    i++;
  }

  return blocks.join("\n");
}

/**
 * Allowlist HTML sanitizer safe for both Cloudflare Workers and the browser.
 * Strips dangerous tags, event attributes, inline styles, and unsafe links while
 * preserving editorial semantic tags and `.article-card-box` cards.
 */
export function sanitizePostHtml(html: string): string {
  if (!html) return "";
  let cleaned = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(STRIP_WITH_BODY_REGEX, "")
    .replace(SELF_CLOSING_DANGEROUS_REGEX, "");

  cleaned = cleaned.replace(/<\/?([a-zA-Z0-9-]+)([^>]*)>/g, (full, rawTag, rawAttrs) => {
    const tag = String(rawTag).toLowerCase();
    const isClosing = full.startsWith("</");

    if (!ALLOWED_TAGS.has(tag)) {
      return "";
    }

    const normalizedTag = tag === "b" ? "strong" : tag === "i" ? "em" : tag;
    if (isClosing) {
      return VOID_TAGS.has(normalizedTag) ? "" : `</${normalizedTag}>`;
    }

    if (normalizedTag === "a") {
      const hrefMatch = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(rawAttrs || "");
      const hrefVal = (hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3] ?? "").trim();
      if (!isSafeHref(hrefVal)) {
        return "<a>";
      }
      const safeHref = escapeHtml(hrefVal);
      const wantsNewTab = /\btarget\s*=\s*(?:"_blank"|'_blank'|_blank\b)/i.test(rawAttrs || "");
      const isExternal = /^https?:\/\//i.test(hrefVal);
      return isExternal || wantsNewTab
        ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">`
        : `<a href="${safeHref}">`;
    }

    if (normalizedTag === "div") {
      const classMatch = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(rawAttrs || "");
      const classList = (classMatch?.[1] ?? classMatch?.[2] ?? "").split(/\s+/);
      if (classList.includes("article-card-box")) {
        return `<div class="article-card-box">`;
      }
      return "<div>";
    }

    return `<${normalizedTag}>`;
  });

  return cleaned.trim();
}

/**
 * Ensures article content is safe HTML for loading into the Visual Rich Text Editor.
 */
export function ensureEditorHtml(raw: string): string {
  if (!raw || !raw.trim()) return "";
  if (looksLikeHtml(raw)) {
    return sanitizePostHtml(raw);
  }
  return sanitizePostHtml(markdownToHtml(raw));
}

/**
 * Auto Format Clean ("অটো ফরম্যাট ক্লিন"):
 * Strips noisy pasted formatting (inline styles, redundant wrappers, excess breaks,
 * nbsp padding) and normalizes Markdown lines or messy paragraphs cleanly.
 */
export function autoFormatCleanHtml(raw: string): string {
  if (!raw || !raw.trim()) return "";

  if (!looksLikeHtml(raw)) {
    return sanitizePostHtml(markdownToHtml(raw));
  }

  let html = sanitizePostHtml(raw);

  // Clean non-breaking spaces and unwrap empty <span> wrappers
  html = html
    .replace(/&nbsp;/gi, " ")
    .replace(/<span>([\s\S]*?)<\/span>/gi, "$1")
    .replace(/\*\*([^*\n<>]+)\*\*/g, "<strong>$1</strong>");

  // Convert bare <p>### Heading</p> or <p>- Item</p> Markdown inside paragraphs
  html = html
    .replace(/<p>\s*###\s+([^<]+?)\s*<\/p>/gi, "<h3>$1</h3>")
    .replace(/<p>\s*##\s+([^<]+?)\s*<\/p>/gi, "<h2>$1</h2>")
    .replace(/<p>\s*#\s+([^<]+?)\s*<\/p>/gi, "<h1>$1</h1>")
    .replace(/<p>\s*&gt;\s+([^<]+?)\s*<\/p>/gi, "<blockquote><p>$1</p></blockquote>");

  // Remove empty formatting wrappers and collapse redundant empty paragraphs / <br> runs
  html = html
    .replace(/<(strong|em|u|s|code)>\s*<\/\1>/gi, "")
    .replace(/(<br\s*\/?>\s*){2,}/gi, "<br>")
    .replace(/<p>\s*(<br\s*\/?>)?\s*<\/p>/gi, "")
    .replace(/>[ \t]+</g, ">\n<");

  // Pretty-separate top-level blocks for clean HTML code editor view
  html = html
    .replace(/(<\/(?:h[1-4]|p|ul|ol|blockquote|div|pre)>|<hr>)(?=<(?:h[1-4]|p|ul|ol|blockquote|div|pre|hr))/gi, "$1\n")
    .trim();

  return html;
}
