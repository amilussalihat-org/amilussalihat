import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { latinToBengaliPronunciation } from "../src/shared/transliteration.ts";
import {
  getPreviewBucketForSurah,
  mergeSurahWithOverlay,
} from "../src/shared/quran-overlay.ts";

const LIVE_ORIGIN = process.env.LIVE_ORIGIN || "https://amilussalihat.org";
const REFRESH_WORDS = process.argv.includes("--refresh-words");
const HEAD_ONLY = process.argv.includes("--head-only");
const HEAD_CHUNK_AYAH_COUNT = 14;
const HEAD_CHUNK_MIN_AYAHS = 17;

if (HEAD_ONLY) {
  const surahsOutDir = path.resolve(process.cwd(), "public/data/surahs");
  let headFiles = 0;
  let headRawBytes = 0;
  let headGzipBytes = 0;
  for (let sNum = 1; sNum <= 114; sNum++) {
    const fullPath = path.join(surahsOutDir, `${sNum}.json`);
    const headPath = path.join(surahsOutDir, `${sNum}.head.json`);
    if (!fs.existsSync(fullPath)) continue;
    const bundle = JSON.parse(fs.readFileSync(fullPath, "utf8"));
    if (!Array.isArray(bundle.ayahs) || bundle.ayahs.length < HEAD_CHUNK_MIN_AYAHS) {
      if (fs.existsSync(headPath)) fs.unlinkSync(headPath);
      continue;
    }
    const headBundle = {
      ...bundle,
      ayahs: bundle.ayahs.slice(0, HEAD_CHUNK_AYAH_COUNT),
      isPartial: true,
      totalAyahs: bundle.ayahs.length,
    };
    const headStr = JSON.stringify(headBundle);
    headFiles++;
    headRawBytes += Buffer.byteLength(headStr, "utf8");
    headGzipBytes += zlib.gzipSync(Buffer.from(headStr, "utf8")).length;
    fs.writeFileSync(headPath, headStr, "utf8");
  }
  console.log(JSON.stringify({ headFiles, headRawBytes, headGzipBytes }));
  process.exit(0);
}

const d1Dir = path.resolve(process.cwd(), ".wrangler/state/v3/d1/miniflare-D1DatabaseObject");
const sqliteFile = fs
  .readdirSync(d1Dir)
  .find((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite");

if (!sqliteFile) {
  console.error("Local D1 SQLite database not found in:", d1Dir);
  process.exit(1);
}

const db = new DatabaseSync(path.join(d1Dir, sqliteFile), { readOnly: true });

function buildWordAudioUrl(surahNumber, ayahNumber, wordPosition) {
  const s = String(surahNumber).padStart(3, "0");
  const a = String(ayahNumber).padStart(3, "0");
  const p = String(wordPosition).padStart(3, "0");
  return `https://audio.qurancdn.com/wbw/${s}_${a}_${p}.mp3`;
}

async function fetchJsonWithRetry(url) {
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.json();
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  throw lastErr;
}

async function fetchSurahWordsFromQuranCom(surahNumber) {
  const bnByVerse = new Map();
  const enByVerse = new Map();
  let page = 1;
  while (page <= 20) {
    const [bnData, enData] = await Promise.all([
      fetchJsonWithRetry(
        `https://api.quran.com/api/v4/verses/by_chapter/${surahNumber}?words=true&language=bn&per_page=50&page=${page}&fields=verse_number&word_fields=text_uthmani,transliteration,translation`
      ),
      fetchJsonWithRetry(
        `https://api.quran.com/api/v4/verses/by_chapter/${surahNumber}?words=true&language=en&per_page=50&page=${page}&fields=verse_number&word_fields=text_uthmani,transliteration,translation`
      ),
    ]);

    for (const v of bnData.verses || []) {
      bnByVerse.set(v.verse_number, (v.words || []).filter((w) => w.char_type_name === "word"));
    }
    for (const v of enData.verses || []) {
      enByVerse.set(v.verse_number, (v.words || []).filter((w) => w.char_type_name === "word"));
    }

    const nextPage = bnData.pagination?.next_page;
    if (!nextPage) break;
    page = nextPage;
  }
  return { bnByVerse, enByVerse };
}

const outRoot = path.resolve(process.cwd(), "public/data");
const surahsOutDir = path.join(outRoot, "surahs");
const previewsOutDir = path.join(outRoot, "previews");
fs.mkdirSync(surahsOutDir, { recursive: true });
fs.mkdirSync(previewsOutDir, { recursive: true });

async function fetchLiveJsonSafe(urlPath) {
  try {
    const res = await fetch(`${LIVE_ORIGIN}${urlPath}`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

const surahs = db
  .prepare("SELECT * FROM surahs ORDER BY surah_number ASC")
  .all()
  .map((s) => ({ ...s, loaded_ayahs: s.ayah_count }));

const liveTranslations = await fetchLiveJsonSafe("/api/translations");
const translationSources =
  Array.isArray(liveTranslations?.translations) && liveTranslations.translations.length > 0
    ? liveTranslations.translations.map(({ ayah_count: _ignored, ...rest }) => rest)
    : db
        .prepare(
          `SELECT slug, external_resource_id, language, name_bn, name_en,
                  author_bn, author_en, is_default, is_active, sort_order
           FROM translation_sources
           WHERE is_active = 1
           ORDER BY language ASC, sort_order ASC, slug ASC`
        )
        .all();

const sourceMetaBySlug = new Map(translationSources.map((s) => [s.slug, s]));
const snapshotBuiltAt = new Date().toISOString();

// 1. Write public/data/surahs/index.json & public/data/translations.json
fs.writeFileSync(
  path.join(surahsOutDir, "index.json"),
  JSON.stringify({ surahs, snapshotBuiltAt })
);

fs.writeFileSync(
  path.join(outRoot, "translations.json"),
  JSON.stringify({
    translations: translationSources.map((s) => ({ ...s, ayah_count: 6236 })),
    snapshotBuiltAt,
  })
);

// 2. Write public/data/site-fallback.json (preferring live production data when reachable)
const localArticles = db
  .prepare(
    `SELECT id, slug, title, title_bn, excerpt, content, category, cover_image,
            author_name, reading_time_minutes, is_published, published_at, created_at, updated_at
     FROM articles
     WHERE is_published = 1
     ORDER BY COALESCE(published_at, created_at) DESC`
  )
  .all();
const liveArticlesRes = await fetchLiveJsonSafe("/api/articles?limit=50");
const articles =
  Array.isArray(liveArticlesRes?.articles) && liveArticlesRes.articles.length > 0
    ? liveArticlesRes.articles
    : localArticles;
const categories =
  Array.isArray(liveArticlesRes?.categories) && liveArticlesRes.categories.length > 0
    ? liveArticlesRes.categories
    : [...new Set(articles.map((a) => a.category).filter(Boolean))].sort();

const liveFundsRes = await fetchLiveJsonSafe("/api/funds");
const funds =
  Array.isArray(liveFundsRes?.funds) && liveFundsRes.funds.length > 0
    ? liveFundsRes.funds
    : db.prepare("SELECT * FROM donation_funds WHERE is_active = 1 ORDER BY sort_order ASC, id ASC").all();
const totalRaised =
  typeof liveFundsRes?.summary?.total_raised === "number"
    ? liveFundsRes.summary.total_raised
    : funds.reduce((sum, f) => sum + (Number(f.raised_amount) || 0), 0);

const liveActivitiesRes = await fetchLiveJsonSafe("/api/activities");
const activities =
  Array.isArray(liveActivitiesRes?.activities) && liveActivitiesRes.activities.length > 0
    ? liveActivitiesRes.activities
    : db.prepare("SELECT * FROM social_activities ORDER BY sort_order ASC, id ASC").all();

fs.writeFileSync(
  path.join(outRoot, "site-fallback.json"),
  JSON.stringify({
    articles,
    categories,
    funds,
    total_raised: totalRaised,
    activities,
    stats: {
      surahs: 114,
      ayahs: 6236,
      published_articles: articles.length,
      active_funds: funds.length,
      social_activities: activities.length,
    },
    snapshotBuiltAt,
  })
);

// 3. Export all 114 Surahs (with translations from local D1 + all 77,429 words)
const selectAyahs = db.prepare(
  `SELECT id, surah_number, ayah_number, verse_key, juz_number, page_number,
          arabic_text, transliteration, transliteration_bn, translation_bn,
          translation_en, tafsir_note_bn, tafsir_note_en, updated_at
   FROM ayahs
   WHERE surah_number = ?
   ORDER BY ayah_number ASC`
);

const selectTrans = db.prepare(
  `SELECT ayah_number, source_slug, language, translation_text
   FROM ayah_translations
   WHERE surah_number = ? AND TRIM(translation_text) <> ''
   ORDER BY ayah_number ASC`
);

const selectWords = db.prepare(
  `SELECT id, ayah_id, surah_number, ayah_number, word_position,
          arabic_word, transliteration, transliteration_bn, meaning_bn, meaning_en, audio_url, updated_at
   FROM ayah_words
   WHERE surah_number = ?
   ORDER BY ayah_number ASC, word_position ASC`
);

let totalStaticBytes = 0;
let totalStaticGzip = 0;
let totalWordsExported = 0;
let syntheticWordId = 100000;
const previewBuckets = new Map();

// Known live custom-edited Surahs (also merges dynamically from live overlay endpoint)
const OVERLAY_SURAHS = new Set([1, 10, 91]);

const CONCURRENCY = 6;
for (let start = 1; start <= 114; start += CONCURRENCY) {
  const batchNums = [];
  for (let n = start; n < Math.min(115, start + CONCURRENCY); n++) batchNums.push(n);

  const remoteWordsResults = await Promise.all(
    batchNums.map(async (sNum) => {
      const existingPath = path.join(surahsOutDir, `${sNum}.json`);
      if (!REFRESH_WORDS && fs.existsSync(existingPath)) {
        try {
          const existingJson = JSON.parse(fs.readFileSync(existingPath, "utf8"));
          const existingWordsByAyah = new Map();
          for (const a of existingJson.ayahs || []) {
            if (Array.isArray(a.words) && a.words.length > 0) {
              existingWordsByAyah.set(a.ayah_number, a.words);
            }
          }
          if (existingWordsByAyah.size > 0) {
            return { sNum, existingWordsByAyah, bnByVerse: null, enByVerse: null };
          }
        } catch {
          // Fall back to fetching fresh words
        }
      }
      return {
        sNum,
        existingWordsByAyah: null,
        ...(await fetchSurahWordsFromQuranCom(sNum)),
      };
    })
  );

  for (const { sNum, existingWordsByAyah, bnByVerse, enByVerse } of remoteWordsResults) {
    const surah = surahs.find((s) => s.surah_number === sNum);
    const ayahRows = selectAyahs.all(sNum);
    const transRows = selectTrans.all(sNum);
    const localWordRows = selectWords.all(sNum);

    const localWordsByAyah = new Map();
    for (const lw of localWordRows) {
      if (!localWordsByAyah.has(lw.ayah_number)) localWordsByAyah.set(lw.ayah_number, []);
      localWordsByAyah.get(lw.ayah_number).push({
        ...lw,
        audio_url: buildWordAudioUrl(sNum, lw.ayah_number, lw.word_position),
      });
    }

    const transByAyah = new Map();
    for (const tr of transRows) {
      const meta = sourceMetaBySlug.get(tr.source_slug);
      if (!meta) continue;
      if (!transByAyah.has(tr.ayah_number)) transByAyah.set(tr.ayah_number, []);
      transByAyah.get(tr.ayah_number).push({
        source_slug: tr.source_slug,
        language: tr.language,
        name_bn: meta.name_bn,
        name_en: meta.name_en,
        author_bn: meta.author_bn,
        author_en: meta.author_en,
        translation_text: tr.translation_text,
      });
    }

    const orderIndex = new Map(
      translationSources.map((s, idx) => [`${s.language}:${s.slug}`, idx])
    );

    const ayahs = ayahRows.map((a) => {
      const preExistingWords = existingWordsByAyah?.get(a.ayah_number);
      const localList = localWordsByAyah.get(a.ayah_number);

      let words;
      if (preExistingWords && preExistingWords.length > 0) {
        words = preExistingWords;
      } else if (bnByVerse && (bnByVerse.get(a.ayah_number) || []).length > 0) {
        const bnWords = bnByVerse.get(a.ayah_number) || [];
        const enWords = enByVerse?.get(a.ayah_number) || [];
        const enByPos = new Map(enWords.map((w) => [w.position, w]));
        words = bnWords.map((w, idx) => {
          const pos = w.position || idx + 1;
          const enW = enByPos.get(pos);
          const localMatch = localList?.find((lw) => lw.word_position === pos);
          const tr = (w.transliteration?.text ?? localMatch?.transliteration ?? "").trim();
          const trBn = localMatch?.transliteration_bn || latinToBengaliPronunciation(tr);
          return {
            id: localMatch?.id ?? syntheticWordId++,
            ayah_id: a.id,
            surah_number: sNum,
            ayah_number: a.ayah_number,
            word_position: pos,
            arabic_word: w.text_uthmani ?? localMatch?.arabic_word ?? "",
            transliteration: tr,
            transliteration_bn: trBn,
            meaning_bn: w.translation?.text ?? localMatch?.meaning_bn ?? "",
            meaning_en: enW?.translation?.text ?? localMatch?.meaning_en ?? "",
            audio_url: buildWordAudioUrl(sNum, a.ayah_number, pos),
          };
        });
      } else {
        words = localList || [];
      }

      totalWordsExported += words.length;

      const translations = (transByAyah.get(a.ayah_number) || []).sort((x, y) => {
        const ix = orderIndex.get(`${x.language}:${x.source_slug}`) ?? 999;
        const iy = orderIndex.get(`${y.language}:${y.source_slug}`) ?? 999;
        return ix - iy;
      });

      return {
        ...a,
        words,
        translations,
      };
    });

    let bundle = {
      surah,
      ayahs,
      translation_sources: translationSources,
      source: "static-cdn",
      snapshotBuiltAt,
    };

    if (OVERLAY_SURAHS.has(sNum)) {
      const liveOverlay = await fetchLiveJsonSafe(`/api/surahs/${sNum}/overlay`);
      if (liveOverlay && !liveOverlay.error) {
        const merged = mergeSurahWithOverlay(bundle, liveOverlay);
        bundle = {
          ...merged,
          source: "static-cdn",
          snapshotBuiltAt,
        };
      }
    }

    const bucketId = getPreviewBucketForSurah(sNum);
    if (!previewBuckets.has(bucketId)) previewBuckets.set(bucketId, {});
    const bucketObj = previewBuckets.get(bucketId);
    for (const a of bundle.ayahs) {
      const amilusBn =
        a.translations?.find((t) => t.source_slug === "amilus_bn")?.translation_text?.trim() || "";
      const amilusEn =
        a.translations?.find((t) => t.source_slug === "amilus_en")?.translation_text?.trim() || "";
      const entry = {
        a: a.arabic_text,
        b: a.translation_bn,
        e: a.translation_en,
      };
      if (amilusBn) entry.cb = amilusBn;
      if (amilusEn) entry.ce = amilusEn;
      bucketObj[a.verse_key] = entry;
    }

    const jsonStr = JSON.stringify(bundle);
    totalStaticBytes += Buffer.byteLength(jsonStr, "utf8");
    totalStaticGzip += zlib.gzipSync(Buffer.from(jsonStr, "utf8")).length;

    fs.writeFileSync(path.join(surahsOutDir, `${sNum}.json`), jsonStr, "utf8");

    const headPath = path.join(surahsOutDir, `${sNum}.head.json`);
    if (bundle.ayahs.length >= HEAD_CHUNK_MIN_AYAHS) {
      const headStr = JSON.stringify({
        ...bundle,
        ayahs: bundle.ayahs.slice(0, HEAD_CHUNK_AYAH_COUNT),
        isPartial: true,
        totalAyahs: bundle.ayahs.length,
      });
      fs.writeFileSync(headPath, headStr, "utf8");
    } else if (fs.existsSync(headPath)) {
      fs.unlinkSync(headPath);
    }
  }
  console.log(`Built Surahs ${start}..${batchNums[batchNums.length - 1]}`);
}

let previewBytes = 0;
let previewGzip = 0;
for (const [bucketId, bucketObj] of previewBuckets.entries()) {
  const str = JSON.stringify(bucketObj);
  previewBytes += Buffer.byteLength(str, "utf8");
  previewGzip += zlib.gzipSync(Buffer.from(str, "utf8")).length;
  fs.writeFileSync(path.join(previewsOutDir, `${bucketId}.json`), str, "utf8");
}

console.log(
  JSON.stringify({
    surahs: surahs.length,
    articles: articles.length,
    totalWordsExported,
    totalStaticBytes,
    totalStaticGzip,
    previewShards: previewBuckets.size,
    previewBytes,
    previewGzip,
    snapshotBuiltAt,
  })
);
