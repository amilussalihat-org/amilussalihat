/**
 * Builds D1 seed files from api.quran.com/api/v4 (or cached .wrangler/cache/quran-all.json):
 *   - migrations/0007_seed_core_translations.sql  (8 translations for 25 Core Surahs — fast Vitest & CI)
 *   - data/quran-full-ayahs.sql.gz                (All 114 Surahs / 6,236 Ayahs, non-destructive upsert)
 *   - data/quran-full-bn.sql.gz                   (All 24,944 Bengali translations across 114 Surahs)
 *   - data/quran-full-en.sql.gz                   (All 24,944 English translations across 114 Surahs)
 *   - data/quran-full-wbw.sql.gz                  (All ~77k Word-by-Word BN & EN rows across 114 Surahs)
 *
 * Usage:
 *   node scripts/build-quran-seeds.mjs
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { sqlStr, stripHtml, toBnPronunciation } from "./lib/translit.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const CORE_SURAHS = new Set([
  1, 67, 87, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107,
  108, 109, 110, 111, 112, 113, 114,
]);

const TRANSLATION_MAP = [
  { rid: 161, slug: "taisirul", lang: "bn" },
  { rid: 163, slug: "mujibur", lang: "bn" },
  { rid: 162, slug: "rawai", lang: "bn" },
  { rid: 213, slug: "zakaria", lang: "bn" },
  { rid: 20, slug: "saheeh", lang: "en" },
  { rid: 85, slug: "haleem", lang: "en" },
  { rid: 84, slug: "usmani", lang: "en" },
  { rid: 22, slug: "yusufali", lang: "en" },
];

const MAX_STATEMENT_BYTES = 24000;

async function fetchJsonWithRetry(url, attempts = 3) {
  let err;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, { headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.json();
    } catch (e) {
      err = e;
      if (i + 1 < attempts) await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
  throw err;
}

async function loadOrFetchAllSurahs() {
  const cacheFile = path.join(rootDir, ".wrangler", "cache", "quran-all-wbw.json");
  if (fs.existsSync(cacheFile)) {
    console.log("Using cached full Quran + WBW dataset:", cacheFile);
    return JSON.parse(fs.readFileSync(cacheFile, "utf8"));
  }

  console.log("Fetching all 114 Surahs, 8 translations, and BN+EN Word-by-Word from api.quran.com...");
  const chapters = {};
  const ids = Array.from({ length: 114 }, (_, i) => i + 1);
  let idx = 0;

  async function worker() {
    while (idx < ids.length) {
      const s = ids[idx++];
      const verses = [];
      let page = 1;
      while (true) {
        const [bnJson, enJson] = await Promise.all([
          fetchJsonWithRetry(
            `https://api.quran.com/api/v4/verses/by_chapter/${s}?words=true&language=bn&translations=161,163,162,213,20,85,84,22&per_page=50&page=${page}&fields=text_uthmani,verse_key,verse_number,page_number,juz_number&word_fields=text_uthmani,transliteration,translation`
          ),
          fetchJsonWithRetry(
            `https://api.quran.com/api/v4/verses/by_chapter/${s}?words=true&language=en&per_page=50&page=${page}&fields=verse_key&word_fields=text_uthmani,transliteration,translation`
          ),
        ]);
        const enMap = new Map((enJson.verses ?? []).map((ev) => [ev.verse_key, ev]));
        for (const bv of bnJson.verses ?? []) {
          const ev = enMap.get(bv.verse_key);
          const enWordsMap = new Map((ev?.words ?? []).map((ew) => [ew.position, ew]));
          bv.words = (bv.words ?? []).map((bw) => {
            const ew = enWordsMap.get(bw.position);
            return {
              ...bw,
              meaning_en: ew?.translation?.text ?? "",
            };
          });
          verses.push(bv);
        }
        if (!bnJson.pagination?.next_page) break;
        page = bnJson.pagination.next_page;
      }
      chapters[s] = verses;
      if (s % 15 === 0) console.log(`  fetched Surah ${s}/114...`);
    }
  }

  await Promise.all(Array.from({ length: 6 }, worker));
  fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
  fs.writeFileSync(cacheFile, JSON.stringify(chapters), "utf8");
  return chapters;
}

function chunkStatementsByBytes(prefix, suffix, tuples) {
  const stmts = [];
  let batch = [];
  let size = Buffer.byteLength(prefix + suffix, "utf8");

  for (const tuple of tuples) {
    const tupleBytes = Buffer.byteLength(tuple, "utf8") + 3;
    if (batch.length > 0 && size + tupleBytes > MAX_STATEMENT_BYTES) {
      stmts.push(`${prefix}\n  ${batch.join(",\n  ")}${suffix}`);
      batch = [tuple];
      size = Buffer.byteLength(prefix + suffix, "utf8") + tupleBytes;
    } else {
      batch.push(tuple);
      size += tupleBytes;
    }
  }
  if (batch.length > 0) {
    stmts.push(`${prefix}\n  ${batch.join(",\n  ")}${suffix}`);
  }
  return stmts;
}

async function main() {
  const chapters = await loadOrFetchAllSurahs();

  const coreTranslationTuples = [];
  const ayahTuples = [];
  const bnTuples = [];
  const enTuples = [];
  const wbwTuples = [];

  for (let s = 1; s <= 114; s++) {
    const verses = chapters[s] ?? [];
    for (const v of verses) {
      const words = (v.words ?? []).filter((w) => w.char_type_name === "word");
      const translitLatin = words
        .map((w) => w.transliteration?.text ?? "")
        .filter(Boolean)
        .join(" ");
      const translitBn = toBnPronunciation(translitLatin);

      const tMap = new Map();
      for (const meta of TRANSLATION_MAP) {
        const raw = v.translations?.find((t) => t.resource_id === meta.rid)?.text ?? "";
        tMap.set(meta.slug, stripHtml(raw));
      }

      const primaryBn = tMap.get("taisirul") ?? "";
      const primaryEn = tMap.get("saheeh") ?? "";

      ayahTuples.push(
        `(${s}, ${v.verse_number}, ${sqlStr(v.verse_key)}, ${v.juz_number || 1}, ${v.page_number || 1}, ${sqlStr(v.text_uthmani)}, ${sqlStr(translitLatin)}, ${sqlStr(translitBn)}, ${sqlStr(primaryBn)}, ${sqlStr(primaryEn)})`
      );

      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        const pos = w.position || i + 1;
        const wTrans = w.transliteration?.text ?? "";
        const wTransBn = toBnPronunciation(wTrans);
        const wMeaningBn = w.translation?.text ?? "";
        const wMeaningEn = w.meaning_en ?? "";
        const wAudio = w.audio_url ? `https://audio.qurancdn.com/${w.audio_url}` : "";
        wbwTuples.push(
          `(${sqlStr(v.verse_key)}, ${pos}, ${sqlStr(w.text_uthmani || w.text || "")}, ${sqlStr(wTrans)}, ${sqlStr(wTransBn)}, ${sqlStr(wMeaningBn)}, ${sqlStr(wMeaningEn)}, ${sqlStr(wAudio)})`
        );
      }

      for (const meta of TRANSLATION_MAP) {
        const text = tMap.get(meta.slug) ?? "";
        if (!text) continue;
        const tuple = `(${sqlStr(v.verse_key)}, ${sqlStr(meta.slug)}, ${sqlStr(meta.lang)}, ${sqlStr(text)})`;
        if (meta.lang === "bn") bnTuples.push(tuple);
        else enTuples.push(tuple);

        if (CORE_SURAHS.has(s)) {
          coreTranslationTuples.push(tuple);
        }
      }
    }
  }

  const transPrefix = `INSERT OR IGNORE INTO ayah_translations (ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text)
SELECT a.id, a.surah_number, a.ayah_number, a.verse_key, v.column2, v.column3, v.column4
FROM (VALUES`;
  const transSuffix = `
) AS v
JOIN ayahs a ON a.verse_key = v.column1;`;

  const coreSql = [
    "-- Migration 0007: Seed all 4 Bengali & 4 English translations for Core 25 Surahs into D1",
    ...chunkStatementsByBytes(transPrefix, transSuffix, coreTranslationTuples),
  ].join("\n\n");

  const corePath = path.join(rootDir, "migrations", "0007_seed_core_translations.sql");
  fs.writeFileSync(corePath, coreSql + "\n", "utf8");

  const ayahPrefix = `INSERT INTO ayahs (surah_number, ayah_number, verse_key, juz_number, page_number, arabic_text, transliteration, transliteration_bn, translation_bn, translation_en) VALUES`;
  const ayahSuffix = `
ON CONFLICT(verse_key) DO UPDATE SET
  juz_number = excluded.juz_number,
  page_number = excluded.page_number,
  transliteration = CASE WHEN TRIM(ayahs.transliteration) = '' THEN excluded.transliteration ELSE ayahs.transliteration END,
  transliteration_bn = CASE WHEN TRIM(ayahs.transliteration_bn) = '' THEN excluded.transliteration_bn ELSE ayahs.transliteration_bn END,
  translation_bn = CASE WHEN TRIM(ayahs.translation_bn) = '' THEN excluded.translation_bn ELSE ayahs.translation_bn END,
  translation_en = CASE WHEN TRIM(ayahs.translation_en) = '' THEN excluded.translation_en ELSE ayahs.translation_en END,
  updated_at = datetime('now');`;

  const dataDir = path.join(rootDir, "data");
  fs.mkdirSync(dataDir, { recursive: true });

  const wbwPrefix = `INSERT OR IGNORE INTO ayah_words (ayah_id, surah_number, ayah_number, word_position, arabic_word, transliteration, transliteration_bn, meaning_bn, meaning_en, audio_url)
SELECT a.id, a.surah_number, a.ayah_number, CAST(v.column2 AS INTEGER), v.column3, v.column4, v.column5, v.column6, v.column7, v.column8
FROM (VALUES`;
  const wbwSuffix = `
) AS v
JOIN ayahs a ON a.verse_key = v.column1;`;

  const ayahsSql = chunkStatementsByBytes(ayahPrefix, ayahSuffix, ayahTuples).join("\n\n") + "\n";
  const bnSql = chunkStatementsByBytes(transPrefix, transSuffix, bnTuples).join("\n\n") + "\n";
  const enSql = chunkStatementsByBytes(transPrefix, transSuffix, enTuples).join("\n\n") + "\n";
  const wbwSql = chunkStatementsByBytes(wbwPrefix, wbwSuffix, wbwTuples).join("\n\n") + "\n";

  fs.writeFileSync(path.join(dataDir, "quran-full-ayahs.sql.gz"), zlib.gzipSync(ayahsSql, { level: 9 }));
  fs.writeFileSync(path.join(dataDir, "quran-full-bn.sql.gz"), zlib.gzipSync(bnSql, { level: 9 }));
  fs.writeFileSync(path.join(dataDir, "quran-full-en.sql.gz"), zlib.gzipSync(enSql, { level: 9 }));
  fs.writeFileSync(path.join(dataDir, "quran-full-wbw.sql.gz"), zlib.gzipSync(wbwSql, { level: 9 }));

  console.log("Generated seed files:");
  console.log("  migrations/0007_seed_core_translations.sql:", (Buffer.byteLength(coreSql) / 1024).toFixed(1), "KB");
  console.log("  data/quran-full-ayahs.sql.gz:", (fs.statSync(path.join(dataDir, "quran-full-ayahs.sql.gz")).size / 1024).toFixed(1), "KB");
  console.log("  data/quran-full-bn.sql.gz:   ", (fs.statSync(path.join(dataDir, "quran-full-bn.sql.gz")).size / 1024).toFixed(1), "KB");
  console.log("  data/quran-full-en.sql.gz:   ", (fs.statSync(path.join(dataDir, "quran-full-en.sql.gz")).size / 1024).toFixed(1), "KB");
  console.log("  data/quran-full-wbw.sql.gz:  ", (fs.statSync(path.join(dataDir, "quran-full-wbw.sql.gz")).size / 1024).toFixed(1), "KB");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
