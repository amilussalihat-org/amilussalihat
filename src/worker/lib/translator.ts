import { bengaliDigitsToAscii } from "../../shared/transliteration";

export type TranslationFormat = "text" | "html";

export interface TranslationInputItem {
  text: string;
  format?: TranslationFormat;
}

const HAS_BENGALI_RE = /[\u0980-\u09FF]/;
const MAX_ISOLATE_TX_ENTRIES = 1200;
const isolateTxCache = new Map<string, string>();
const encoder = new TextEncoder();

function setIsolateCache(key: string, value: string): void {
  if (isolateTxCache.has(key)) {
    isolateTxCache.delete(key);
  }
  while (isolateTxCache.size >= MAX_ISOLATE_TX_ENTRIES) {
    const oldest = isolateTxCache.keys().next().value;
    if (oldest === undefined) break;
    isolateTxCache.delete(oldest);
  }
  isolateTxCache.set(key, value);
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function getEdgeCache(): Cache | null {
  try {
    if (typeof caches !== "undefined" && caches?.default) {
      return caches.default;
    }
  } catch {
    // Ignore when Cache API is unavailable
  }
  return null;
}

function normalizeTranslatedEnglish(text: string): string {
  return bengaliDigitsToAscii(text)
    .replace(/\bAm[iy]lus\s+Salihat(?:\s+editorial)?\b/gi, (m) =>
      /editorial/i.test(m) ? "Amilus Salihat Editorial" : "Amilus Salihat"
    )
    .replace(/\bAmylus\b/gi, "Amilus")
    .replace(/\bKorans\b/g, "Qurans")
    .replace(/\bKoran\b/g, "Quran")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

async function callUpstreamGtx(text: string): Promise<string | null> {
  try {
    const res = await fetch(
      "https://translate.googleapis.com/translate_a/single?client=gtx&sl=bn&tl=en&dt=t",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "User-Agent": "Mozilla/5.0",
        },
        body: new URLSearchParams({ q: text }).toString(),
        signal: AbortSignal.timeout(7000),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    if (!Array.isArray(data) || !Array.isArray(data[0])) return null;
    const joined = (data[0] as unknown[])
      .map((seg) => (Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : ""))
      .join("");
    return joined || null;
  } catch {
    return null;
  }
}

function chunkPlainText(text: string, maxChars = 2200): string[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const chunks: string[] = [];
  let buf = "";

  const pushPiece = (piece: string) => {
    if (!buf) {
      buf = piece;
    } else if (buf.length + 1 + piece.length <= maxChars) {
      buf += `\n${piece}`;
    } else {
      chunks.push(buf);
      buf = piece;
    }
  };

  for (const line of lines) {
    if (line.length <= maxChars) {
      pushPiece(line);
      continue;
    }
    const sentences = line.split(/(?<=[।.!?])\s+/);
    let sentBuf = "";
    for (const s of sentences) {
      if (s.length > maxChars) {
        if (sentBuf) {
          pushPiece(sentBuf);
          sentBuf = "";
        }
        for (let i = 0; i < s.length; i += maxChars) {
          pushPiece(s.slice(i, i + maxChars));
        }
      } else if (!sentBuf) {
        sentBuf = s;
      } else if (sentBuf.length + 1 + s.length <= maxChars) {
        sentBuf += ` ${s}`;
      } else {
        pushPiece(sentBuf);
        sentBuf = s;
      }
    }
    if (sentBuf) pushPiece(sentBuf);
  }

  if (buf) chunks.push(buf);
  return chunks;
}

async function translatePlainText(text: string): Promise<{ translated: string; ok: boolean }> {
  if (!HAS_BENGALI_RE.test(text)) {
    return { translated: bengaliDigitsToAscii(text), ok: true };
  }

  const chunks = chunkPlainText(text, 2200);
  const results = await Promise.all(chunks.map((c) => callUpstreamGtx(c)));
  if (results.some((r) => r === null)) {
    return { translated: bengaliDigitsToAscii(text), ok: false };
  }

  const combined = normalizeTranslatedEnglish(results.join("\n"));
  return {
    translated: combined || bengaliDigitsToAscii(text),
    ok: !HAS_BENGALI_RE.test(combined),
  };
}

async function translateHtmlContent(html: string): Promise<{ translated: string; ok: boolean }> {
  if (!HAS_BENGALI_RE.test(html)) {
    return { translated: bengaliDigitsToAscii(html), ok: true };
  }

  const tokens = html.split(/(<[^>]+>)/g);
  const targets: Array<{ idx: number; lead: string; core: string; trail: string }> = [];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!tok || (tok.startsWith("<") && tok.endsWith(">"))) continue;
    if (!HAS_BENGALI_RE.test(tok)) {
      tokens[i] = bengaliDigitsToAscii(tok);
      continue;
    }
    const lead = tok.match(/^\s*/)?.[0] ?? "";
    const trail = tok.match(/\s*$/)?.[0] ?? "";
    const core = tok.slice(lead.length, tok.length - trail.length).replace(/\s+/g, " ");
    if (core) {
      targets.push({ idx: i, lead, core, trail });
    }
  }

  if (targets.length === 0) {
    return { translated: tokens.join(""), ok: true };
  }

  const batches: Array<typeof targets> = [];
  let cursor = 0;
  while (cursor < targets.length) {
    const batch: typeof targets = [];
    let charCount = 0;
    while (cursor < targets.length && batch.length < 30) {
      const next = targets[cursor];
      if (batch.length > 0 && charCount + next.core.length + 1 > 1800) break;
      batch.push(next);
      charCount += next.core.length + 1;
      cursor++;
    }
    batches.push(batch);
  }

  let allOk = true;
  await Promise.all(
    batches.map(async (batch) => {
      const joinedQuery = batch.map((b) => b.core).join("\n");
      const rawOut = await callUpstreamGtx(joinedQuery);
      const splitLines = rawOut ? rawOut.replace(/\r\n/g, "\n").split("\n") : null;

      if (splitLines && splitLines.length === batch.length) {
        for (let j = 0; j < batch.length; j++) {
          const cleanLine = normalizeTranslatedEnglish(splitLines[j]);
          const target = batch[j];
          tokens[target.idx] = `${target.lead}${cleanLine || target.core}${target.trail}`;
          if (HAS_BENGALI_RE.test(cleanLine)) allOk = false;
        }
      } else {
        const individual = await Promise.all(batch.map((b) => callUpstreamGtx(b.core)));
        for (let j = 0; j < batch.length; j++) {
          const target = batch[j];
          const piece = individual[j];
          if (piece) {
            const cleanLine = normalizeTranslatedEnglish(piece);
            tokens[target.idx] = `${target.lead}${cleanLine || target.core}${target.trail}`;
            if (HAS_BENGALI_RE.test(cleanLine)) allOk = false;
          } else {
            allOk = false;
          }
        }
      }
    })
  );

  return { translated: tokens.join(""), ok: allOk };
}

async function readCachedTranslation(
  text: string,
  format: TranslationFormat
): Promise<{ hash: string; hit: string | null }> {
  const hash = await sha256Hex(`v2:bn:en:${format}:${text}`);
  const memHit = isolateTxCache.get(hash);
  if (memHit !== undefined) {
    return { hash, hit: memHit };
  }

  const edgeCache = getEdgeCache();
  if (edgeCache) {
    try {
      const cached = await edgeCache.match(
        new Request(`https://amilussalihat.org/__cache/tx/${hash}`, { method: "GET" })
      );
      if (cached) {
        const body = await cached.text();
        if (body) {
          setIsolateCache(hash, body);
          return { hash, hit: body };
        }
      }
    } catch {
      // Ignore cache miss
    }
  }
  return { hash, hit: null };
}

async function writeCachedTranslation(hash: string, translated: string): Promise<void> {
  if (!translated || HAS_BENGALI_RE.test(translated)) return;
  setIsolateCache(hash, translated);
  const edgeCache = getEdgeCache();
  if (edgeCache) {
    try {
      await edgeCache.put(
        new Request(`https://amilussalihat.org/__cache/tx/${hash}`, { method: "GET" }),
        new Response(translated, {
          status: 200,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=31536000, s-maxage=31536000",
          },
        })
      );
    } catch {
      // Ignore cache write errors
    }
  }
}

/**
 * Translates a deduplicated batch of Bengali text/HTML items to natural English,
 * backed by Worker isolate memory + Cloudflare Edge Cache, packing short single-line
 * strings into newline-aligned upstream batches so cold misses resolve in ~200-450ms.
 */
export async function translateBatchBnToEn(
  items: TranslationInputItem[]
): Promise<string[]> {
  const uniqueMap = new Map<string, TranslationInputItem>();
  const itemKeys: string[] = [];

  for (const item of items) {
    const format: TranslationFormat = item.format === "html" ? "html" : "text";
    const key = `${format}:${item.text}`;
    itemKeys.push(key);
    if (!uniqueMap.has(key)) {
      uniqueMap.set(key, { text: item.text, format });
    }
  }

  const translatedByKey = new Map<string, string>();
  const singleLineMisses: Array<{ key: string; hash: string; cleanText: string }> = [];
  const complexMisses: Array<{ key: string; hash: string; item: TranslationInputItem }> = [];

  await Promise.all(
    Array.from(uniqueMap.entries()).map(async ([key, item]) => {
      const format: TranslationFormat = item.format === "html" ? "html" : "text";
      if (!item.text || !HAS_BENGALI_RE.test(item.text)) {
        translatedByKey.set(key, bengaliDigitsToAscii(item.text));
        return;
      }

      const { hash, hit } = await readCachedTranslation(item.text, format);
      if (hit !== null) {
        translatedByKey.set(key, hit);
        return;
      }

      const trimmedSingleLine = item.text.replace(/\s+/g, " ").trim();
      if (
        format === "text" &&
        !item.text.includes("\n") &&
        trimmedSingleLine.length > 0 &&
        trimmedSingleLine.length <= 600
      ) {
        singleLineMisses.push({ key, hash, cleanText: trimmedSingleLine });
      } else {
        complexMisses.push({ key, hash, item });
      }
    })
  );

  // Batch up to 24 short single-line items (~1800 chars) into a single GTX call
  const packedBatches: Array<typeof singleLineMisses> = [];
  let cursor = 0;
  while (cursor < singleLineMisses.length) {
    const group: typeof singleLineMisses = [];
    let chars = 0;
    while (cursor < singleLineMisses.length && group.length < 24) {
      const next = singleLineMisses[cursor];
      if (group.length > 0 && chars + next.cleanText.length + 1 > 1800) break;
      group.push(next);
      chars += next.cleanText.length + 1;
      cursor++;
    }
    packedBatches.push(group);
  }

  const packedTask = Promise.all(
    packedBatches.map(async (group) => {
      const joined = group.map((g) => g.cleanText).join("\n");
      const rawOut = await callUpstreamGtx(joined);
      const lines = rawOut ? rawOut.replace(/\r\n/g, "\n").split("\n") : null;
      if (lines && lines.length === group.length) {
        await Promise.all(
          group.map(async (entry, idx) => {
            const out = normalizeTranslatedEnglish(lines[idx]) || bengaliDigitsToAscii(entry.cleanText);
            translatedByKey.set(entry.key, out);
            await writeCachedTranslation(entry.hash, out);
          })
        );
        return;
      }

      // Safe fallback per item if upstream shifted newlines
      await Promise.all(
        group.map(async (entry) => {
          const single = await translatePlainText(entry.cleanText);
          translatedByKey.set(entry.key, single.translated);
          if (single.ok) await writeCachedTranslation(entry.hash, single.translated);
        })
      );
    })
  );

  const complexTask = (async () => {
    const CONCURRENCY = 10;
    for (let i = 0; i < complexMisses.length; i += CONCURRENCY) {
      const slice = complexMisses.slice(i, i + CONCURRENCY);
      await Promise.all(
        slice.map(async ({ key, hash, item }) => {
          const result =
            item.format === "html"
              ? await translateHtmlContent(item.text)
              : await translatePlainText(item.text);
          translatedByKey.set(key, result.translated);
          if (result.ok) {
            await writeCachedTranslation(hash, result.translated);
          }
        })
      );
    }
  })();

  await Promise.all([packedTask, complexTask]);

  return itemKeys.map((key, idx) => translatedByKey.get(key) ?? items[idx]?.text ?? "");
}
