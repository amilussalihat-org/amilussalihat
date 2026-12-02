/**
 * Full Quran Importer for Cloudflare D1
 *
 * Imports any or all Surahs (1..114) from api.quran.com/api/v4 into D1
 * via `wrangler d1 execute DB --local|--remote --file=...`.
 *
 * Usage:
 *   node scripts/import-quran.mjs --local --surahs=1-114
 *   node scripts/import-quran.mjs --remote --surahs=2,18,36,55
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { sqlStr, stripHtml, toBnPronunciation } from "./lib/translit.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function parseArgs() {
  const args = process.argv.slice(2);
  const isRemote = args.includes("--remote");
  const surahsArg = args.find((a) => a.startsWith("--surahs="))?.split("=")[1] ?? "1-114";
  const surahs = [];

  for (const part of surahsArg.split(",")) {
    if (part.includes("-")) {
      const [start, end] = part.split("-").map(Number);
      for (let s = start; s <= end; s++) surahs.push(s);
    } else {
      const n = Number(part);
      if (n >= 1 && n <= 114) surahs.push(n);
    }
  }
  return { isRemote, surahs: [...new Set(surahs)].filter((n) => n >= 1 && n <= 114) };
}

const TRANSLATIONS_META = [
  { rid: 161, slug: "taisirul", lang: "bn" },
  { rid: 163, slug: "mujibur", lang: "bn" },
  { rid: 162, slug: "rawai", lang: "bn" },
  { rid: 213, slug: "zakaria", lang: "bn" },
  { rid: 20, slug: "saheeh", lang: "en" },
  { rid: 85, slug: "haleem", lang: "en" },
  { rid: 84, slug: "usmani", lang: "en" },
  { rid: 22, slug: "yusufali", lang: "en" },
];

async function fetchAllPagesForSurah(surahNum) {
  const versesBn = [];
  const versesEn = new Map();
  const rids = TRANSLATIONS_META.map((t) => t.rid).join(",");

  let page = 1;
  while (true) {
    const [bnRes, enRes] = await Promise.all([
      fetch(
        `https://api.quran.com/api/v4/verses/by_chapter/${surahNum}?words=true&language=bn&translations=${rids}&per_page=50&page=${page}&fields=text_uthmani,verse_key,verse_number,page_number,juz_number&word_fields=text_uthmani,transliteration,translation`
      ),
      fetch(
        `https://api.quran.com/api/v4/verses/by_chapter/${surahNum}?words=true&language=en&per_page=50&page=${page}&fields=verse_key&word_fields=text_uthmani,transliteration,translation`
      ),
    ]);

    if (!bnRes.ok || !enRes.ok) {
      throw new Error(`Failed to fetch Surah ${surahNum} page ${page}`);
    }

    const [bnJson, enJson] = await Promise.all([bnRes.json(), enRes.json()]);
    versesBn.push(...(bnJson.verses || []));
    for (const ev of enJson.verses || []) {
      versesEn.set(ev.verse_key, ev);
    }

    if (!bnJson.pagination?.next_page) break;
    page = bnJson.pagination.next_page;
  }

  return { versesBn, versesEn };
}

async function main() {
  const { isRemote, surahs } = parseArgs();
  const targetFlag = isRemote ? "--remote" : "--local";
  const tmpDir = path.join(rootDir, ".wrangler", "tmp-import");
  fs.mkdirSync(tmpDir, { recursive: true });

  console.log(`Importing ${surahs.length} Surah(s) to D1 (${targetFlag})...`);
  const wranglerEntry = path.join(rootDir, "node_modules", "wrangler", "bin", "wrangler.js");

  for (const surahNum of surahs) {
    console.log(`Downloading Surah ${surahNum}...`);
    const { versesBn, versesEn } = await fetchAllPagesForSurah(surahNum);
    const statements = [];

    for (const v of versesBn) {
      const enV = versesEn.get(v.verse_key);
      const enWords = new Map((enV?.words || []).map((w) => [w.position, w]));
      const words = (v.words || []).filter((w) => w.char_type_name === "word");

      const translit = words.map((w) => w.transliteration?.text || "").filter(Boolean).join(" ");
      const translitBn = toBnPronunciation(translit);
      const bnTrans = stripHtml(v.translations?.find((t) => t.resource_id === 161)?.text || "");
      const enTrans = stripHtml(v.translations?.find((t) => t.resource_id === 20)?.text || "");

      statements.push(
        `INSERT INTO ayahs (surah_number, ayah_number, verse_key, juz_number, page_number, arabic_text, transliteration, transliteration_bn, translation_bn, translation_en) VALUES (${surahNum}, ${v.verse_number}, ${sqlStr(v.verse_key)}, ${v.juz_number || 1}, ${v.page_number || 1}, ${sqlStr(v.text_uthmani)}, ${sqlStr(translit)}, ${sqlStr(translitBn)}, ${sqlStr(bnTrans)}, ${sqlStr(enTrans)}) ON CONFLICT(verse_key) DO UPDATE SET arabic_text=excluded.arabic_text, transliteration=excluded.transliteration, transliteration_bn=excluded.transliteration_bn, translation_bn=excluded.translation_bn, translation_en=excluded.translation_en, updated_at=datetime('now');`
      );

      for (const meta of TRANSLATIONS_META) {
        const trText = stripHtml(v.translations?.find((t) => t.resource_id === meta.rid)?.text || "");
        if (!trText) continue;
        statements.push(
          `INSERT INTO ayah_translations (ayah_id, surah_number, ayah_number, verse_key, source_slug, language, translation_text) VALUES ((SELECT id FROM ayahs WHERE verse_key = ${sqlStr(v.verse_key)}), ${surahNum}, ${v.verse_number}, ${sqlStr(v.verse_key)}, ${sqlStr(meta.slug)}, ${sqlStr(meta.lang)}, ${sqlStr(trText)}) ON CONFLICT(ayah_id, source_slug) DO UPDATE SET translation_text=excluded.translation_text, updated_at=datetime('now');`
        );
      }

      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        const pos = w.position || i + 1;
        const enW = enWords.get(pos);
        const wTrans = w.transliteration?.text || "";
        const wTransBn = toBnPronunciation(wTrans);
        statements.push(
          `INSERT INTO ayah_words (ayah_id, surah_number, ayah_number, word_position, arabic_word, transliteration, transliteration_bn, meaning_bn, meaning_en, audio_url) VALUES ((SELECT id FROM ayahs WHERE verse_key = ${sqlStr(v.verse_key)}), ${surahNum}, ${v.verse_number}, ${pos}, ${sqlStr(w.text_uthmani || w.text)}, ${sqlStr(wTrans)}, ${sqlStr(wTransBn)}, ${sqlStr(w.translation?.text || "")}, ${sqlStr(enW?.translation?.text || "")}, ${sqlStr(w.audio_url ? `https://audio.qurancdn.com/${w.audio_url}` : "")}) ON CONFLICT(ayah_id, word_position) DO UPDATE SET arabic_word=excluded.arabic_word, transliteration=excluded.transliteration, transliteration_bn=excluded.transliteration_bn, meaning_bn=excluded.meaning_bn, meaning_en=excluded.meaning_en, audio_url=excluded.audio_url, updated_at=datetime('now');`
        );
      }
    }

    // Execute in safe 250-statement SQL batches
    for (let i = 0; i < statements.length; i += 250) {
      const chunkFile = path.join(tmpDir, `surah-${surahNum}-${i}.sql`);
      fs.writeFileSync(chunkFile, statements.slice(i, i + 250).join("\n"), "utf8");
      execFileSync(process.execPath, [wranglerEntry, "d1", "execute", "DB", targetFlag, "--file", chunkFile], {
        cwd: rootDir,
        stdio: "inherit",
      });
    }
    console.log(`Synced Surah ${surahNum} (${versesBn.length} ayahs).`);
  }

  console.log("Full Quran import completed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
