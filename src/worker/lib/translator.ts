import {
  HAS_BENGALI_RE,
  TRANSLATE_CHUNK_THRESHOLD,
  splitHtmlIntoBlocks,
  splitTextIntoBlocks,
} from "../../shared/translation-chunks";
import { bengaliDigitsToAscii } from "../../shared/transliteration";
import type { HybridDb } from "./hybrid-db";

export type TranslationFormat = "text" | "html";

export interface TranslationInputItem {
  text: string;
  format?: TranslationFormat;
}

export interface TranslationWorkerEnv {
  AI?: Ai;
}

export interface TranslateBatchOptions {
  env?: TranslationWorkerEnv;
  db?: HybridDb | null;
  /** Opens a dedicated Postgres connection for async `waitUntil` writes after request cleanup closes `db`. */
  backgroundDbFactory?: () => HybridDb | null;
  waitUntil?: (promise: Promise<unknown>) => void;
}

const TX_CACHE_VERSION = "v3";
const MAX_ISOLATE_TX_ENTRIES = 1500;
const isolateTxCache = new Map<string, string>();
const encoder = new TextEncoder();
let pgTableEnsured = false;
let pgEnsurePromise: Promise<void> | null = null;

function setIsolateCache(key: string, value: string): void {
  if (!value || HAS_BENGALI_RE.test(value)) return;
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

function countBengaliChars(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0x0980 && code <= 0x09ff) {
      count++;
    }
  }
  return count;
}

function decodeHtmlEntitiesForTranslation(raw: string): string {
  return raw
    .replace(/&nbsp;|&#160;|\u00a0/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&rsquo;|&lsquo;/gi, "'")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&mdash;/gi, "—")
    .replace(/&ndash;/gi, "–")
    .replace(/&#(\d+);/g, (full, numStr: string) => {
      const cp = Number.parseInt(numStr, 10);
      return Number.isFinite(cp) && cp >= 32 && cp <= 0xffff ? String.fromCharCode(cp) : full;
    });
}

function escapeHtmlTextNode(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function normalizeTranslatedEnglish(text: string): string {
  return bengaliDigitsToAscii(text)
    .replace(/\bAm[iy]lus\s+Salihat(?:\s+editorial)?\b/gi, (m) =>
      /editorial/i.test(m) ? "Amilus Salihat Editorial" : "Amilus Salihat"
    )
    .replace(/\bAmylus\b/gi, "Amilus")
    .replace(/\bQur\s*['’]\s*an\b/gi, "Quran")
    .replace(/\bKorans\b/g, "Qurans")
    .replace(/\bKoran\b/g, "Quran")
    .replace(/।/g, ".")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function parseDictChromeExResponse(data: unknown): string | null {
  if (typeof data === "string") {
    return data.trim() ? data : null;
  }
  if (Array.isArray(data)) {
    const parts: string[] = [];
    for (const item of data) {
      if (typeof item === "string") {
        parts.push(item);
      } else if (Array.isArray(item) && typeof item[0] === "string") {
        parts.push(item[0]);
      }
    }
    const joined = parts.join("");
    return joined.trim() ? joined : null;
  }
  if (data && typeof data === "object") {
    const obj = data as { sentences?: Array<{ trans?: unknown }> };
    if (Array.isArray(obj.sentences)) {
      const joined = obj.sentences
        .map((s) => (typeof s?.trans === "string" ? s.trans : ""))
        .join("");
      return joined.trim() ? joined : null;
    }
  }
  return null;
}

async function callUpstreamDictChromeEx(text: string): Promise<string | null> {
  try {
    const res = await fetch(
      "https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=bn&tl=en",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        },
        body: new URLSearchParams({ q: text }).toString(),
        signal: AbortSignal.timeout(7000),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    return parseDictChromeExResponse(data);
  } catch {
    return null;
  }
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
        signal: AbortSignal.timeout(5000),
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

async function callUpstreamMyMemory(text: string): Promise<string | null> {
  if (!text.trim() || text.length > 450) return null;
  try {
    const res = await fetch(
      `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=bn|en`,
      {
        method: "GET",
        headers: { "User-Agent": "AmilusSalihat/1.0" },
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      responseStatus?: number;
      responseData?: { translatedText?: string };
    };
    if (data?.responseStatus !== 200) return null;
    const out = data?.responseData?.translatedText;
    if (typeof out !== "string" || !out.trim() || /MYMEMORY WARNING:/i.test(out)) {
      return null;
    }
    return out;
  } catch {
    return null;
  }
}

async function callUpstreamWorkersAi(
  text: string,
  env?: TranslationWorkerEnv
): Promise<string | null> {
  if (!env?.AI || !text.trim() || text.length > 1600 || text.includes("\n")) {
    return null;
  }
  try {
    const out = (await env.AI.run("@cf/meta/m2m100-1.2b", {
      text,
      source_lang: "bn",
      target_lang: "en",
    })) as { translated_text?: string } | null;
    const translated = out?.translated_text;
    return typeof translated === "string" && translated.trim() ? translated : null;
  } catch {
    return null;
  }
}

async function callLineAlignedBatchUpstream(joinedQuery: string): Promise<string | null> {
  const fromChrome = await callUpstreamDictChromeEx(joinedQuery);
  if (fromChrome && !HAS_BENGALI_RE.test(fromChrome)) {
    return fromChrome;
  }
  const fromGtx = await callUpstreamGtx(joinedQuery);
  if (fromGtx) {
    if (!fromChrome) return fromGtx;
    return countBengaliChars(fromGtx) < countBengaliChars(fromChrome) ? fromGtx : fromChrome;
  }
  return fromChrome;
}

async function translateSingleSegmentUpstream(
  segment: string,
  env?: TranslationWorkerEnv
): Promise<string | null> {
  const inputBnCount = countBengaliChars(segment);
  let best: string | null = null;
  let bestBnCount = inputBnCount;

  const acceptCandidate = (raw: string | null): boolean => {
    if (!raw || !raw.trim()) return false;
    const candidateBnCount = countBengaliChars(raw);
    if (best === null || candidateBnCount < bestBnCount) {
      best = raw;
      bestBnCount = candidateBnCount;
    }
    return candidateBnCount === 0;
  };

  if (acceptCandidate(await callUpstreamDictChromeEx(segment))) return best;
  if (acceptCandidate(await callUpstreamWorkersAi(segment, env))) return best;
  if (acceptCandidate(await callUpstreamMyMemory(segment))) return best;
  if (acceptCandidate(await callUpstreamGtx(segment))) return best;

  return best;
}

async function translatePlainText(
  text: string,
  env?: TranslationWorkerEnv
): Promise<{ translated: string; ok: boolean }> {
  if (!HAS_BENGALI_RE.test(text)) {
    return { translated: bengaliDigitsToAscii(text), ok: true };
  }

  const chunks = splitTextIntoBlocks(text, 1400);
  const results = await Promise.all(
    chunks.map(async (chunk) => {
      if (!HAS_BENGALI_RE.test(chunk)) {
        return bengaliDigitsToAscii(chunk);
      }
      if (!chunk.includes("\n")) {
        return await translateSingleSegmentUpstream(chunk, env);
      }

      // Try batch translation while preserving line alignment, with per-line fallback on mismatch
      const lines = chunk.split("\n");
      const batchOut = await callLineAlignedBatchUpstream(chunk);
      const outLines = batchOut ? batchOut.replace(/\r\n/g, "\n").split("\n") : null;
      if (outLines && outLines.length === lines.length) {
        const fixedLines = await Promise.all(
          lines.map(async (origLine, idx) => {
            const candidate = outLines[idx] ?? "";
            if (!HAS_BENGALI_RE.test(candidate)) return candidate;
            return (await translateSingleSegmentUpstream(origLine, env)) ?? candidate;
          })
        );
        return fixedLines.join("\n");
      }

      const perLine = await Promise.all(
        lines.map(async (origLine) => {
          if (!origLine.trim() || !HAS_BENGALI_RE.test(origLine)) {
            return bengaliDigitsToAscii(origLine);
          }
          return (await translateSingleSegmentUpstream(origLine, env)) ?? origLine;
        })
      );
      return perLine.join("\n");
    })
  );

  if (results.some((r) => r === null)) {
    return { translated: bengaliDigitsToAscii(text), ok: false };
  }

  const combined = normalizeTranslatedEnglish(results.join("\n"));
  return {
    translated: combined || bengaliDigitsToAscii(text),
    ok: !HAS_BENGALI_RE.test(combined),
  };
}

async function translateHtmlContent(
  html: string,
  env?: TranslationWorkerEnv
): Promise<{ translated: string; ok: boolean }> {
  if (!HAS_BENGALI_RE.test(html)) {
    return { translated: bengaliDigitsToAscii(html), ok: true };
  }

  const tokens = html.split(/(<[^>]+>)/g);
  const longTargets: Array<{ idx: number; lead: string; core: string; trail: string }> = [];
  const targets: Array<{ idx: number; lead: string; core: string; trail: string }> = [];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!tok || (tok.startsWith("<") && tok.endsWith(">"))) continue;
    if (!HAS_BENGALI_RE.test(tok)) {
      tokens[i] = bengaliDigitsToAscii(tok);
      continue;
    }
    const decoded = decodeHtmlEntitiesForTranslation(tok);
    const lead = decoded.match(/^\s*/)?.[0] ?? "";
    const trail = decoded.match(/\s*$/)?.[0] ?? "";
    const core = decoded.slice(lead.length, decoded.length - trail.length).replace(/\s+/g, " ");
    if (!core) continue;

    if (core.length > 1400) {
      longTargets.push({ idx: i, lead, core, trail });
    } else {
      targets.push({ idx: i, lead, core, trail });
    }
  }

  if (targets.length === 0 && longTargets.length === 0) {
    return { translated: tokens.join(""), ok: true };
  }

  let allOk = true;

  // Handle any oversized single HTML text node via sentence-chunked plaintext translation
  if (longTargets.length > 0) {
    await Promise.all(
      longTargets.map(async (target) => {
        const res = await translatePlainText(target.core, env);
        tokens[target.idx] = `${target.lead}${escapeHtmlTextNode(res.translated)}${target.trail}`;
        if (!res.ok) allOk = false;
      })
    );
  }

  const batches: Array<typeof targets> = [];
  let cursor = 0;
  while (cursor < targets.length) {
    const batch: typeof targets = [];
    let charCount = 0;
    while (cursor < targets.length && batch.length < 28) {
      const next = targets[cursor];
      if (batch.length > 0 && charCount + next.core.length + 1 > 1700) break;
      batch.push(next);
      charCount += next.core.length + 1;
      cursor++;
    }
    batches.push(batch);
  }

  await Promise.all(
    batches.map(async (batch) => {
      const joinedQuery = batch.map((b) => b.core).join("\n");
      const rawOut = await callLineAlignedBatchUpstream(joinedQuery);
      const splitLines = rawOut ? rawOut.replace(/\r\n/g, "\n").split("\n") : null;

      if (splitLines && splitLines.length === batch.length) {
        const retryIndices: number[] = [];
        for (let j = 0; j < batch.length; j++) {
          const cleanLine = normalizeTranslatedEnglish(splitLines[j]);
          const target = batch[j];
          if (cleanLine && !HAS_BENGALI_RE.test(cleanLine)) {
            tokens[target.idx] = `${target.lead}${escapeHtmlTextNode(cleanLine)}${target.trail}`;
          } else {
            retryIndices.push(j);
          }
        }
        if (retryIndices.length > 0) {
          await Promise.all(
            retryIndices.map(async (j) => {
              const target = batch[j];
              const single = await translatePlainText(target.core, env);
              const fallbackLine = single.ok ? single.translated : normalizeTranslatedEnglish(splitLines[j]) || single.translated;
              tokens[target.idx] = `${target.lead}${escapeHtmlTextNode(fallbackLine)}${target.trail}`;
              if (HAS_BENGALI_RE.test(fallbackLine)) allOk = false;
            })
          );
        }
      } else {
        const individual = await Promise.all(
          batch.map((b) => translatePlainText(b.core, env))
        );
        for (let j = 0; j < batch.length; j++) {
          const target = batch[j];
          const piece = individual[j];
          tokens[target.idx] = `${target.lead}${escapeHtmlTextNode(piece.translated)}${target.trail}`;
          if (!piece.ok) allOk = false;
        }
      }
    })
  );

  return { translated: tokens.join(""), ok: allOk };
}

async function ensurePgTranslationCacheTable(db: HybridDb): Promise<void> {
  if (!db.isPostgres || pgTableEnsured) return;
  if (!pgEnsurePromise) {
    pgEnsurePromise = (async () => {
      try {
        await db.run(
          `CREATE TABLE IF NOT EXISTS translation_cache (
             cache_key TEXT PRIMARY KEY,
             translated_text TEXT NOT NULL,
             updated_at TEXT NOT NULL DEFAULT (to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
           )`
        );
        await db.run(`ALTER TABLE translation_cache ENABLE ROW LEVEL SECURITY`).catch(() => {});
        pgTableEnsured = true;
      } catch {
        pgEnsurePromise = null;
      }
    })();
  }
  await pgEnsurePromise;
}

async function readCachedTranslationsBatch(
  entries: Array<{ key: string; format: TranslationFormat; text: string; hash: string }>,
  db?: HybridDb | null
): Promise<Map<string, string>> {
  const hits = new Map<string, string>();
  const edgeMisses: typeof entries = [];

  await Promise.all(
    entries.map(async (entry) => {
      const memHit = isolateTxCache.get(entry.hash);
      if (memHit !== undefined && !HAS_BENGALI_RE.test(memHit)) {
        hits.set(entry.key, memHit);
        return;
      }

      const edgeCache = getEdgeCache();
      if (edgeCache) {
        try {
          const cached = await edgeCache.match(
            new Request(`https://amilussalihat.org/__cache/tx/${TX_CACHE_VERSION}/${entry.hash}`, {
              method: "GET",
            })
          );
          if (cached) {
            const body = await cached.text();
            if (body && !HAS_BENGALI_RE.test(body)) {
              setIsolateCache(entry.hash, body);
              hits.set(entry.key, body);
              return;
            }
          }
        } catch {
          // Ignore edge cache miss
        }
      }

      edgeMisses.push(entry);
    })
  );

  if (edgeMisses.length > 0 && db?.isPostgres) {
    try {
      await ensurePgTranslationCacheTable(db);
      const BATCH_SIZE = 40;
      for (let i = 0; i < edgeMisses.length; i += BATCH_SIZE) {
        const chunk = edgeMisses.slice(i, i + BATCH_SIZE);
        const placeholders = chunk.map(() => "?").join(", ");
        const rows = await db.all<{ cache_key: string; translated_text: string }>(
          `SELECT cache_key, translated_text FROM translation_cache WHERE cache_key IN (${placeholders})`,
          chunk.map((c) => c.hash)
        );
        const byHash = new Map(chunk.map((c) => [c.hash, c.key]));
        for (const row of rows) {
          if (row.translated_text && !HAS_BENGALI_RE.test(row.translated_text)) {
            const key = byHash.get(row.cache_key);
            if (key) {
              setIsolateCache(row.cache_key, row.translated_text);
              hits.set(key, row.translated_text);
            }
          }
        }
      }
    } catch {
      // Non-fatal DB cache miss
    }
  }

  return hits;
}

async function persistCleanTranslations(
  writes: Array<{ hash: string; translated: string }>,
  options?: TranslateBatchOptions
): Promise<void> {
  const cleanWrites = writes.filter((w) => w.translated && !HAS_BENGALI_RE.test(w.translated));
  if (cleanWrites.length === 0) return;

  for (const w of cleanWrites) {
    setIsolateCache(w.hash, w.translated);
  }

  const persistTask = (async () => {
    const edgeCache = getEdgeCache();
    if (edgeCache) {
      await Promise.allSettled(
        cleanWrites.map((w) =>
          edgeCache.put(
            new Request(`https://amilussalihat.org/__cache/tx/${TX_CACHE_VERSION}/${w.hash}`, {
              method: "GET",
            }),
            new Response(w.translated, {
              status: 200,
              headers: {
                "Content-Type": "text/plain; charset=utf-8",
                "Cache-Control": "public, max-age=31536000, s-maxage=31536000",
              },
            })
          )
        )
      );
    }

    const useAsyncBgDb = Boolean(options?.waitUntil && options?.backgroundDbFactory);
    const targetDb = useAsyncBgDb ? options?.backgroundDbFactory?.() ?? null : (options?.db ?? null);

    if (targetDb?.isPostgres) {
      try {
        await ensurePgTranslationCacheTable(targetDb);
        const nowIso = targetDb.now();
        const CHUNK_SIZE = 20;
        for (let i = 0; i < cleanWrites.length; i += CHUNK_SIZE) {
          const slice = cleanWrites.slice(i, i + CHUNK_SIZE);
          const tuplesSql = slice.map(() => "(?, ?, ?)").join(", ");
          const params: string[] = [];
          for (const w of slice) {
            params.push(w.hash, w.translated, nowIso);
          }
          await targetDb.run(
            `INSERT INTO translation_cache (cache_key, translated_text, updated_at)
             VALUES ${tuplesSql}
             ON CONFLICT (cache_key) DO UPDATE SET
               translated_text = EXCLUDED.translated_text,
               updated_at = EXCLUDED.updated_at`,
            params
          );
        }
      } catch {
        // Ignore non-fatal Postgres write errors
      } finally {
        if (useAsyncBgDb) {
          await targetDb.close().catch(() => {});
        }
      }
    }
  })();

  if (options?.waitUntil) {
    options.waitUntil(persistTask);
  } else {
    await persistTask;
  }
}

/**
 * Translates a deduplicated batch of Bengali text/HTML items to natural English,
 * backed by Worker isolate memory, Cloudflare Edge Cache, Postgres persistent cache,
 * and a multi-provider upstream cascade (dict-chrome-ex, Workers AI, MyMemory, GTX).
 */
export async function translateBatchBnToEn(
  items: TranslationInputItem[],
  options?: TranslateBatchOptions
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
  const hashedLookup: Array<{ key: string; format: TranslationFormat; text: string; hash: string }> =
    [];

  await Promise.all(
    Array.from(uniqueMap.entries()).map(async ([key, item]) => {
      const format: TranslationFormat = item.format === "html" ? "html" : "text";
      if (!item.text || !HAS_BENGALI_RE.test(item.text)) {
        translatedByKey.set(key, bengaliDigitsToAscii(item.text));
        return;
      }
      const hash = await sha256Hex(`${TX_CACHE_VERSION}:bn:en:${format}:${item.text}`);
      hashedLookup.push({ key, format, text: item.text, hash });
    })
  );

  const cacheHits = await readCachedTranslationsBatch(hashedLookup, options?.db);
  const singleLineMisses: Array<{ key: string; hash: string; cleanText: string }> = [];
  const complexMisses: Array<{ key: string; hash: string; item: TranslationInputItem }> = [];

  for (const entry of hashedLookup) {
    const hit = cacheHits.get(entry.key);
    if (hit !== undefined) {
      translatedByKey.set(entry.key, hit);
      continue;
    }

    const trimmedSingleLine = entry.text.replace(/\s+/g, " ").trim();
    if (
      entry.format === "text" &&
      !entry.text.includes("\n") &&
      trimmedSingleLine.length > 0 &&
      trimmedSingleLine.length <= 600
    ) {
      singleLineMisses.push({ key: entry.key, hash: entry.hash, cleanText: trimmedSingleLine });
    } else {
      complexMisses.push({
        key: entry.key,
        hash: entry.hash,
        item: { text: entry.text, format: entry.format },
      });
    }
  }

  const cacheWrites: Array<{ hash: string; translated: string }> = [];

  // Batch up to 24 short single-line items (~1700 chars) into a single aligned upstream call
  const packedBatches: Array<typeof singleLineMisses> = [];
  let cursor = 0;
  while (cursor < singleLineMisses.length) {
    const group: typeof singleLineMisses = [];
    let chars = 0;
    while (cursor < singleLineMisses.length && group.length < 24) {
      const next = singleLineMisses[cursor];
      if (group.length > 0 && chars + next.cleanText.length + 1 > 1700) break;
      group.push(next);
      chars += next.cleanText.length + 1;
      cursor++;
    }
    packedBatches.push(group);
  }

  const packedTask = Promise.all(
    packedBatches.map(async (group) => {
      const joined = group.map((g) => g.cleanText).join("\n");
      const rawOut = await callLineAlignedBatchUpstream(joined);
      const lines = rawOut ? rawOut.replace(/\r\n/g, "\n").split("\n") : null;

      if (lines && lines.length === group.length) {
        const incompleteIndices: number[] = [];
        for (let idx = 0; idx < group.length; idx++) {
          const entry = group[idx];
          const out = normalizeTranslatedEnglish(lines[idx]);
          if (out && !HAS_BENGALI_RE.test(out)) {
            translatedByKey.set(entry.key, out);
            cacheWrites.push({ hash: entry.hash, translated: out });
          } else {
            incompleteIndices.push(idx);
          }
        }
        if (incompleteIndices.length > 0) {
          await Promise.all(
            incompleteIndices.map(async (idx) => {
              const entry = group[idx];
              const single = await translatePlainText(entry.cleanText, options?.env);
              const out = single.ok
                ? single.translated
                : normalizeTranslatedEnglish(lines[idx]) || single.translated;
              translatedByKey.set(entry.key, out);
              if (!HAS_BENGALI_RE.test(out)) {
                cacheWrites.push({ hash: entry.hash, translated: out });
              }
            })
          );
        }
        return;
      }

      // Safe fallback per item via full provider cascade if upstream shifted newlines
      await Promise.all(
        group.map(async (entry) => {
          const single = await translatePlainText(entry.cleanText, options?.env);
          translatedByKey.set(entry.key, single.translated);
          if (single.ok) {
            cacheWrites.push({ hash: entry.hash, translated: single.translated });
          }
        })
      );
    })
  );

  const complexTask = (async () => {
    const CONCURRENCY = 8;
    for (let i = 0; i < complexMisses.length; i += CONCURRENCY) {
      const slice = complexMisses.slice(i, i + CONCURRENCY);
      await Promise.all(
        slice.map(async ({ key, hash, item }) => {
          const result =
            item.format === "html"
              ? await translateHtmlContent(item.text, options?.env)
              : await translatePlainText(item.text, options?.env);
          translatedByKey.set(key, result.translated);
          if (result.ok) {
            cacheWrites.push({ hash, translated: result.translated });
          }
        })
      );
    }
  })();

  await Promise.all([packedTask, complexTask]);
  await persistCleanTranslations(cacheWrites, options);

  return itemKeys.map((key, idx) => translatedByKey.get(key) ?? items[idx]?.text ?? "");
}

/**
 * Warms translation cache for an article using identical block boundaries as the client runtime.
 */
export async function warmArticleTranslations(
  article: {
    title?: string;
    title_bn?: string;
    category?: string;
    categories?: string[];
    tags?: string[];
    excerpt?: string;
    author_name?: string;
    content?: string;
  },
  options?: TranslateBatchOptions
): Promise<void> {
  const items: TranslationInputItem[] = [];
  const pushText = (val?: string) => {
    if (val && HAS_BENGALI_RE.test(val)) {
      items.push({ text: val, format: "text" });
    }
  };

  pushText(article.category);
  for (const cat of article.categories ?? []) {
    pushText(cat);
  }
  pushText(article.title || article.title_bn);
  if (article.title_bn && article.title_bn !== article.title) {
    pushText(article.title_bn);
  }
  pushText(article.excerpt);
  pushText(article.author_name);
  for (const tag of article.tags ?? []) {
    pushText(tag);
  }

  const content = article.content ?? "";
  if (content && HAS_BENGALI_RE.test(content)) {
    const looksHtml = /<\/?(?:p|div|h[1-6]|ul|ol|li|blockquote|strong|em|br|hr|a|span)\b/i.test(
      content
    );
    if (looksHtml) {
      if (content.length > TRANSLATE_CHUNK_THRESHOLD) {
        for (const block of splitHtmlIntoBlocks(content, 4000)) {
          if (HAS_BENGALI_RE.test(block)) {
            items.push({ text: block, format: "html" });
          }
        }
      } else {
        items.push({ text: content, format: "html" });
      }
    } else if (content.length > TRANSLATE_CHUNK_THRESHOLD) {
      for (const block of splitTextIntoBlocks(content, 3500)) {
        if (HAS_BENGALI_RE.test(block)) {
          items.push({ text: block, format: "text" });
        }
      }
    } else {
      items.push({ text: content, format: "text" });
    }
  }

  if (items.length === 0) return;

  // Dispatch in safe <= 40-item chunks
  for (let i = 0; i < items.length; i += 40) {
    await translateBatchBnToEn(items.slice(i, i + 40), options);
  }
}
