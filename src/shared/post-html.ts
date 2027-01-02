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
  "h5",
  "h6",
  "p",
  "br",
  "hr",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "del",
  "ins",
  "mark",
  "sub",
  "sup",
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "code",
  "section",
  "div",
  "span",
  "figure",
  "figcaption",
  "img",
  "a",
  "table",
  "caption",
  "colgroup",
  "col",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
]);

const VOID_TAGS = new Set(["br", "hr", "img", "col"]);

const SAFE_LAYOUT_CLASS_RE =
  /^(?:article-(?:card-box|media-figure|inline-image|video-box)|qep-(?:box|ayah-card|grid|grid-[23]|col|nested-header|nested-row|callout|callout-warn|callout-label|ayah-ref|ayah-translit|ayah-meaning|table-wrap|section|lead-title|muted-note|align-(?:left|center|right|justify))|font-arabic|arabic|not-prose)$/;

const ALIGNABLE_TAGS = new Set([
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "blockquote",
  "li",
  "th",
  "td",
  "div",
  "section",
  "figcaption",
]);

function extractSafeTextAlign(
  rawAttrs: string,
  classVal: string
): "left" | "center" | "right" | "justify" | null {
  const clsMatch = /\bqep-align-(left|center|right|justify)\b/i.exec(classVal);
  if (clsMatch?.[1]) {
    return clsMatch[1].toLowerCase() as "left" | "center" | "right" | "justify";
  }

  const styleVal = extractTagAttr(rawAttrs, "style");
  if (styleVal) {
    const styleMatch = /(?:^|;)\s*text-align\s*:\s*(left|center|right|justify|start|end)\b/i.exec(
      styleVal
    );
    if (styleMatch?.[1]) {
      const v = styleMatch[1].toLowerCase();
      if (v === "start") return "left";
      if (v === "end") return "right";
      return v as "left" | "center" | "right" | "justify";
    }
  }

  const alignAttr = extractTagAttr(rawAttrs, "align").toLowerCase();
  if (
    alignAttr === "left" ||
    alignAttr === "center" ||
    alignAttr === "right" ||
    alignAttr === "justify"
  ) {
    return alignAttr;
  }

  const twMatch = /\btext-(left|center|right|justify)\b/i.exec(classVal);
  if (twMatch?.[1]) {
    return twMatch[1].toLowerCase() as "left" | "center" | "right" | "justify";
  }

  return null;
}

function filterSafeClasses(rawAttrVal: string): string {
  const safe: string[] = [];
  const seen = new Set<string>();
  for (const token of rawAttrVal.split(/\s+/)) {
    const clean = token.trim();
    if (!clean || !SAFE_LAYOUT_CLASS_RE.test(clean) || seen.has(clean)) continue;
    seen.add(clean);
    safe.push(clean);
  }
  return safe.join(" ");
}

function extractTagAttr(rawAttrs: string, attrName: string): string {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const match = re.exec(rawAttrs);
  return (match?.[1] ?? match?.[2] ?? match?.[3] ?? "").trim();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

function parseYouTubeTimeSeconds(rawTime: string | null): number {
  if (!rawTime) return 0;
  const trimmed = rawTime.trim();
  if (/^\d+$/.test(trimmed)) {
    return Math.max(0, Number.parseInt(trimmed, 10) || 0);
  }
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/i.exec(trimmed);
  if (!match) return 0;
  const h = Number.parseInt(match[1] ?? "0", 10) || 0;
  const m = Number.parseInt(match[2] ?? "0", 10) || 0;
  const s = Number.parseInt(match[3] ?? "0", 10) || 0;
  return h * 3600 + m * 60 + s;
}

export interface ParsedYouTubeVideo {
  videoId: string;
  startSeconds: number;
  watchUrl: string;
  embedUrl: string;
  thumbnailUrl: string;
}

/**
 * Parses any YouTube link (watch, youtu.be, shorts, live, embed) or 11-char ID
 * into validated watch, embed, and thumbnail URLs.
 */
export function parseYouTubeUrl(raw: string | null | undefined): ParsedYouTubeVideo | null {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed || /\s/.test(trimmed)) return null;

  let videoId = "";
  let startSeconds = 0;

  if (YOUTUBE_ID_RE.test(trimmed)) {
    videoId = trimmed;
  } else {
    let url: URL;
    try {
      url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    } catch {
      return null;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const host = url.hostname.toLowerCase().replace(/^www\.|^m\./, "");

    if (host === "youtu.be") {
      videoId = url.pathname.replace(/^\/+/, "").split("/")[0] ?? "";
      startSeconds = parseYouTubeTimeSeconds(url.searchParams.get("t") || url.searchParams.get("start"));
    } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      const pathParts = url.pathname.split("/").filter(Boolean);
      if (url.pathname === "/watch" || url.searchParams.has("v")) {
        videoId = url.searchParams.get("v") ?? "";
      } else if (
        pathParts.length >= 2 &&
        (pathParts[0] === "embed" || pathParts[0] === "shorts" || pathParts[0] === "live" || pathParts[0] === "v")
      ) {
        videoId = pathParts[1] ?? "";
      }
      startSeconds = parseYouTubeTimeSeconds(url.searchParams.get("t") || url.searchParams.get("start"));
    } else {
      return null;
    }
  }

  if (!YOUTUBE_ID_RE.test(videoId)) return null;
  const watchUrl =
    startSeconds > 0
      ? `https://www.youtube.com/watch?v=${videoId}&t=${startSeconds}s`
      : `https://www.youtube.com/watch?v=${videoId}`;
  const embedUrl =
    startSeconds > 0
      ? `https://www.youtube.com/embed/${videoId}?rel=0&start=${startSeconds}`
      : `https://www.youtube.com/embed/${videoId}?rel=0`;

  return {
    videoId,
    startSeconds,
    watchUrl,
    embedUrl,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  };
}

/**
 * Validates image URLs (Cloudinary HTTPS, relative site paths, or HTTPS images) safely.
 */
export function normalizePostImageSrc(raw: string | null | undefined): string | null {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed || /\s/.test(trimmed) || /[<>"]/.test(trimmed)) return null;
  if (/^(?:javascript|data|vbscript|file):/i.test(trimmed)) return null;
  if (trimmed.startsWith("/")) return trimmed;

  const upgraded = /^http:\/\/res\.cloudinary\.com\//i.test(trimmed)
    ? `https://${trimmed.slice("http://".length)}`
    : trimmed;

  if (/^https:\/\//i.test(upgraded)) return upgraded;
  if (/^http:\/\/localhost(?::\d+)?\//i.test(upgraded)) return upgraded;
  if (/^res\.cloudinary\.com\//i.test(upgraded)) return `https://${upgraded}`;
  return null;
}

export function isCloudinaryUrl(raw: string | null | undefined): boolean {
  const normalized = normalizePostImageSrc(raw);
  return Boolean(normalized && /^https:\/\/res\.cloudinary\.com\//i.test(normalized));
}

export function buildYouTubeVideoBoxHtml(youtubeUrlOrId: string, caption = ""): string {
  const parsed = parseYouTubeUrl(youtubeUrlOrId);
  if (!parsed) return "";
  const cleanCaption = caption.trim();
  const labelHtml = cleanCaption ? `${escapeHtml(cleanCaption)} — ` : "";
  return `<div class="article-video-box" data-youtube-id="${parsed.videoId}" data-youtube-url="${escapeHtml(parsed.watchUrl)}"><p>${labelHtml}<a href="${escapeHtml(parsed.watchUrl)}" target="_blank" rel="noopener noreferrer">ইউটিউবে দেখুন / Open on YouTube</a></p></div>`;
}

export function extractFirstYouTubeFromHtml(html: string): ParsedYouTubeVideo | null {
  if (!html) return null;
  const attrMatch = /data-youtube-id\s*=\s*"([a-zA-Z0-9_-]{11})"/i.exec(html);
  if (attrMatch?.[1]) {
    return parseYouTubeUrl(attrMatch[1]);
  }
  return null;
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
  return /<(h[1-6]|p|div|section|table|thead|tbody|tr|th|td|ul|ol|li|blockquote|strong|b|em|i|u|s|del|ins|mark|br|hr|a|pre|code|img|figure|figcaption)\b[^>]*>/i.test(
    input
  );
}

/**
 * Strips all HTML tags to extract readable plain text (used for excerpts / word counts).
 */
export function stripHtmlToText(input: string): string {
  if (!input) return "";
  return input
    .replace(/<div\b[^>]*class\s*=\s*["'][^"']*article-video-box[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, " ")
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
    .replace(/!\[([^\]\n]*)\]\(([^)\s]+)\)/g, (_m, alt: string, url: string) => {
      const normalizedImg = normalizePostImageSrc(url);
      if (!normalizedImg) return alt;
      const safeAlt = escapeHtml(alt.trim());
      return `<img src="${escapeHtml(normalizedImg)}" alt="${safeAlt}" class="article-inline-image" loading="lazy">`;
    })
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

    const standaloneYouTube = parseYouTubeUrl(line);
    if (standaloneYouTube) {
      blocks.push(buildYouTubeVideoBoxHtml(standaloneYouTube.watchUrl));
      i++;
      continue;
    }

    const standaloneImgMatch = /^!\[([^\]\n]*)\]\(([^)\s]+)\)$/.exec(line);
    if (standaloneImgMatch) {
      const imgSrc = normalizePostImageSrc(standaloneImgMatch[2]);
      if (imgSrc) {
        const cap = standaloneImgMatch[1].trim();
        blocks.push(
          cap
            ? `<figure class="article-media-figure"><img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(cap)}" class="article-inline-image" loading="lazy"><figcaption>${escapeHtml(cap)}</figcaption></figure>`
            : `<figure class="article-media-figure"><img src="${escapeHtml(imgSrc)}" alt="" class="article-inline-image" loading="lazy"></figure>`
        );
        i++;
        continue;
      }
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

    const classVal = extractTagAttr(rawAttrs || "", "class");
    let safeClasses = filterSafeClasses(classVal);

    if (normalizedTag === "div" && !safeClasses) {
      if (/\bmd:grid-cols-2\b/.test(classVal)) {
        safeClasses = "qep-grid qep-grid-2";
      } else if (/\b(?:sm|md):grid-cols-3\b/.test(classVal)) {
        safeClasses = "qep-grid qep-grid-3";
      }
    } else if (normalizedTag === "div" && safeClasses === "qep-grid") {
      if (/\bmd:grid-cols-2\b/.test(classVal)) {
        safeClasses = "qep-grid qep-grid-2";
      } else if (/\b(?:sm|md):grid-cols-3\b/.test(classVal)) {
        safeClasses = "qep-grid qep-grid-3";
      }
    }

    const resolvedAlign = ALIGNABLE_TAGS.has(normalizedTag)
      ? extractSafeTextAlign(rawAttrs || "", classVal)
      : null;

    if (resolvedAlign) {
      const filteredTokens = safeClasses
        .split(/\s+/)
        .filter((tok) => tok && !tok.startsWith("qep-align-"));
      filteredTokens.push(`qep-align-${resolvedAlign}`);
      safeClasses = filteredTokens.join(" ");
    }

    const attrsOut: string[] = [];
    if (safeClasses) {
      attrsOut.push(`class="${escapeHtml(safeClasses)}"`);
    }

    const dirVal = extractTagAttr(rawAttrs || "", "dir").toLowerCase();
    if (
      (dirVal === "rtl" || dirVal === "ltr" || dirVal === "auto") &&
      /^(?:p|div|section|span|blockquote|h[1-6]|th|td)$/.test(normalizedTag)
    ) {
      attrsOut.push(`dir="${dirVal}"`);
    }

    const dataQep = extractTagAttr(rawAttrs || "", "data-qep");
    if (dataQep && /^[a-z0-9_-]{1,40}$/i.test(dataQep) && (normalizedTag === "div" || normalizedTag === "section")) {
      attrsOut.push(`data-qep="${escapeHtml(dataQep)}"`);
    }

    if (normalizedTag === "a") {
      const hrefVal = extractTagAttr(rawAttrs || "", "href");
      if (!isSafeHref(hrefVal)) {
        return attrsOut.length ? `<a ${attrsOut.join(" ")}>` : "<a>";
      }
      const safeHref = escapeHtml(hrefVal);
      const wantsNewTab = /\btarget\s*=\s*(?:"_blank"|'_blank'|_blank\b)/i.test(rawAttrs || "");
      const isExternal = /^https?:\/\//i.test(hrefVal);
      return isExternal || wantsNewTab
        ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">`
        : `<a href="${safeHref}">`;
    }

    if (normalizedTag === "img") {
      const rawSrc = extractTagAttr(rawAttrs || "", "src");
      const safeSrc = normalizePostImageSrc(rawSrc);
      if (!safeSrc) return "";
      const altVal = escapeHtml(extractTagAttr(rawAttrs || "", "alt"));
      return `<img src="${escapeHtml(safeSrc)}" alt="${altVal}" class="article-inline-image" loading="lazy">`;
    }

    if (normalizedTag === "figure") {
      return safeClasses ? `<figure class="${escapeHtml(safeClasses)}">` : "<figure>";
    }

    if (normalizedTag === "div") {
      const classList = classVal.split(/\s+/);
      if (classList.includes("article-video-box")) {
        const rawYt =
          extractTagAttr(rawAttrs || "", "data-youtube-url") ||
          extractTagAttr(rawAttrs || "", "data-youtube-id");
        const parsedYt = parseYouTubeUrl(rawYt);
        if (parsedYt) {
          return `<div class="article-video-box" data-youtube-id="${parsedYt.videoId}" data-youtube-url="${escapeHtml(parsedYt.watchUrl)}">`;
        }
      }
    }

    if (normalizedTag === "th" || normalizedTag === "td") {
      const colspan = Number.parseInt(extractTagAttr(rawAttrs || "", "colspan"), 10);
      if (Number.isInteger(colspan) && colspan >= 2 && colspan <= 12) {
        attrsOut.push(`colspan="${colspan}"`);
      }
      const rowspan = Number.parseInt(extractTagAttr(rawAttrs || "", "rowspan"), 10);
      if (Number.isInteger(rowspan) && rowspan >= 2 && rowspan <= 24) {
        attrsOut.push(`rowspan="${rowspan}"`);
      }
      const scope = extractTagAttr(rawAttrs || "", "scope").toLowerCase();
      if (
        normalizedTag === "th" &&
        (scope === "col" || scope === "row" || scope === "colgroup" || scope === "rowgroup")
      ) {
        attrsOut.push(`scope="${scope}"`);
      }
    }

    return attrsOut.length > 0 ? `<${normalizedTag} ${attrsOut.join(" ")}>` : `<${normalizedTag}>`;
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

  // Auto-convert bare standalone YouTube link paragraphs to playable video boxes
  html = html.replace(/<p>\s*(https?:\/\/[^\s<]+)\s*<\/p>/gi, (full, rawUrl: string) => {
    const parsedYt = parseYouTubeUrl(rawUrl.trim());
    return parsedYt ? buildYouTubeVideoBoxHtml(parsedYt.watchUrl) : full;
  });

  // Pretty-separate top-level blocks for clean HTML code editor view
  html = html
    .replace(
      /(<\/(?:h[1-6]|p|ul|ol|blockquote|div|section|table|figure|pre)>|<hr>)(?=<(?:h[1-6]|p|ul|ol|blockquote|div|section|table|figure|pre|hr))/gi,
      "$1\n"
    )
    .trim();

  return html;
}

export interface RichTextBlockPreset {
  id: string;
  labelBn: string;
  labelEn: string;
  descBn: string;
  descEn: string;
  category: "layout" | "quote" | "quran" | "callout" | "table";
  html: string;
}

/**
 * Curated house rich-text presets inspired by quran-explore-pro-5574 (Lead Quote,
 * Sections, Ayah Cards, 2/3-Column Grids, Nested Rows Cards, Callouts, and Word Analysis Tables).
 */
export const RICH_TEXT_BLOCK_PRESETS: RichTextBlockPreset[] = [
  {
    id: "lead_quote",
    labelBn: "লিড কোট / ভূমিকা বক্স",
    labelEn: "Lead Quote / Summary Box",
    descBn: "প্রবন্ধ বা পেইজের শুরুতে মূল প্রতিপাদ্য ও সারাংশ কার্ড",
    descEn: "Featured thesis or summary card at top of post or page",
    category: "quote",
    html: `<div class="qep-box" data-qep="lead-quote"><p class="qep-callout-label">📌 মূল প্রতিপাদ্য</p><p>এখানে নিবন্ধ বা পেইজের মূল বক্তব্য, উদ্ধৃতি বা কেন্দ্রীয় বার্তা লিখুন...</p></div>`,
  },
  {
    id: "section_box",
    labelBn: "সেকশন হেডার + অনুচ্ছেদ",
    labelEn: "Section Header + Body",
    descBn: "আলাদা অধ্যায়ের শিরোনাম ও বিস্তারিত আলোচনা ব্লক",
    descEn: "Structured section block with heading and paragraph",
    category: "layout",
    html: `<section class="qep-section" data-qep="section"><h2>১. অধ্যায়ের শিরোনাম লিখুন</h2><p>এখানে এই অধ্যায়ের বিস্তারিত বিশ্লেষণ ও কুরআনিক ব্যাখ্যা লিখুন...</p></section>`,
  },
  {
    id: "ayah_card",
    labelBn: "আয়াত কার্ড (আরবি + অনুবাদ)",
    labelEn: "Quranic Ayah Card",
    descBn: "আরবি পাঠ (RTL), উচ্চারণ ও বাংলা অনুবাদসহ কুরআনিক কার্ড",
    descEn: "Arabic RTL text, transliteration, and translation card",
    category: "quran",
    html: `<div class="qep-box qep-ayah-card" data-qep="ayah-card"><p class="qep-ayah-ref">📖 সূরা আল-ফাতিহা ১:১ — <a href="/surah/1?ayah=1">আয়াত দেখুন ↗</a></p><p class="font-arabic" dir="rtl">بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ</p><p class="qep-ayah-translit"><strong>উচ্চারণ:</strong> বিসমিল্লাহির রাহমানির রাহীম।</p><p class="qep-ayah-meaning"><strong>অনুবাদ:</strong> পরম করুণাময়, অসীম দয়ালু আল্লাহর নামে।</p></div>`,
  },
  {
    id: "columns_2",
    labelBn: "২ কলাম গ্রিড (পাশাপাশি ২টি বক্স)",
    labelEn: "2-Column Grid",
    descBn: "ডেস্কটপে পাশাপাশি ২ কলাম, মোবাইলে স্বয়ংক্রিয়ভাবে নিচে নিচে",
    descEn: "Side-by-side 2 cards on desktop, stacked neatly on mobile",
    category: "layout",
    html: `<div class="qep-grid qep-grid-2" data-qep="columns-2"><div class="qep-col" data-qep="col"><h3>প্রথম কলামের শিরোনাম</h3><p>প্রথম দিক বা তুলনার প্রথম অংশ এখানে লিখুন...</p></div><div class="qep-col" data-qep="col"><h3>দ্বিতীয় কলামের শিরোনাম</h3><p>দ্বিতীয় দিক বা তুলনার দ্বিতীয় অংশ এখানে লিখুন...</p></div></div>`,
  },
  {
    id: "columns_3",
    labelBn: "৩ কলাম গ্রিড (পাশাপাশি ৩টি বক্স)",
    labelEn: "3-Column Grid",
    descBn: "তিনটি মূল ধাপ বা ৩টি পয়েন্টের রেসপনসিভ গ্রিড",
    descEn: "3-column responsive grid for pillars or highlights",
    category: "layout",
    html: `<div class="qep-grid qep-grid-3" data-qep="columns-3"><div class="qep-col" data-qep="col"><p><strong>১. প্রথম বিষয়</strong></p><p>সংক্ষিপ্ত বিবরণ লিখুন...</p></div><div class="qep-col" data-qep="col"><p><strong>২. দ্বিতীয় বিষয়</strong></p><p>সংক্ষিপ্ত বিবরণ লিখুন...</p></div><div class="qep-col" data-qep="col"><p><strong>৩. তৃতীয় বিষয়</strong></p><p>সংক্ষিপ্ত বিবরণ লিখুন...</p></div></div>`,
  },
  {
    id: "nested_rows_card",
    labelBn: "নেস্টেড রো কার্ড (বক্সের ভেতরে সারি)",
    labelEn: "Nested Rows Card",
    descBn: "একটি মূল কার্ডের ভেতরে একাধিক সাজানো উপ-বক্স ও সারি",
    descEn: "Parent card containing distinct nested sub-cards",
    category: "layout",
    html: `<div class="qep-box" data-qep="nested-parent"><div class="qep-nested-header" data-qep="nested-header"><h3>📚 মূল বক্সের শিরোনাম (যেমন: শব্দের ধাতু বিশ্লেষণ)</h3><p class="qep-muted-note">এই কার্ডের ভেতরে নিচে প্রতিটি সারি আলাদা বক্স হিসেবে সাজানো:</p></div><div class="qep-nested-row" data-qep="nested-row"><p><strong>১ম সারি / উপ-বিষয়</strong></p><p>প্রথম সারির বিস্তারিত ব্যাখ্যা ও উদাহরণ এখানে লিখুন...</p></div><div class="qep-nested-row" data-qep="nested-row"><p><strong>২য় সারি / উপ-বিষয়</strong></p><p>দ্বিতীয় সারির বিস্তারিত ব্যাখ্যা ও উদাহরণ এখানে লিখুন...</p></div></div>`,
  },
  {
    id: "callout_note",
    labelBn: "গুরুত্বপূর্ণ নোট কলআউট",
    labelEn: "Note Callout Box",
    descBn: "হাইলাইট করা গুরুত্বপূর্ণ নোট ও মূল শিক্ষা বক্স",
    descEn: "Highlighted emerald callout box for key notes",
    category: "callout",
    html: `<div class="qep-callout" data-qep="callout-note"><p class="qep-callout-label">💡 গুরুত্বপূর্ণ নোট</p><p>পাঠকদের জন্য বিশেষভাবে লক্ষণীয় বিষয়টি এখানে স্পষ্ট করে লিখুন...</p></div>`,
  },
  {
    id: "callout_warning",
    labelBn: "সতর্কতা / পর্যালোচনা বক্স",
    labelEn: "Warning / Review Callout",
    descBn: "প্রচলিত ভুল ধারণা বা সতর্কতা তুলে ধরার সোনালী-অ্যাম্বার বক্স",
    descEn: "Amber highlight box for cautions & clarifications",
    category: "callout",
    html: `<div class="qep-callout-warn" data-qep="callout-warn"><p class="qep-callout-label">⚠️ সতর্কতা ও পর্যালোচনা</p><p>এখানে প্রচলিত ভুল ধারণা বা সতর্কতামূলক বিশ্লেষণ উল্লেখ করুন...</p></div>`,
  },
  {
    id: "comparison_table",
    labelBn: "তুলনামূলক / শব্দ বিশ্লেষণ টেবিল",
    labelEn: "Word / Comparison Table",
    descBn: "আরবি শব্দ, মূলধাতু ও অর্থের রেসপনসিভ স্ক্রলেবল টেবিল",
    descEn: "Responsive scrollable table for Arabic root & comparison analysis",
    category: "table",
    html: `<div class="qep-table-wrap" data-qep="table-wrap"><table><thead><tr><th scope="col"><p>আরবি শব্দ</p></th><th scope="col"><p>মূলধাতু</p></th><th scope="col"><p>অর্থ ও তাৎপর্য</p></th></tr></thead><tbody><tr><td><p><span class="font-arabic" dir="rtl">عَمِلُوا الصَّالِحَاتِ</span></p></td><td><p>ع م ل · ص ل ح</p></td><td><p>যারা সৎকর্ম সম্পাদন করে</p></td></tr><tr><td><p><span class="font-arabic" dir="rtl">صَبْر</span></p></td><td><p>ص ب ر</p></td><td><p>ধৈর্য ও অবিচলতা</p></td></tr></tbody></table></div>`,
  },
];
