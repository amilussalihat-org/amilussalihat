/**
 * Fetches verified Quran data from api.quran.com/api/v4 and generates:
 *   - migrations/0002_seed_surahs.sql (all 114 Surahs with Arabic, English & Bengali names)
 *   - migrations/0003_seed_core_quran.sql (25 complete Surahs with full Ayahs & WBW data)
 *
 * Run only when regenerating seed migrations:
 *   node scripts/generate-seed.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sqlStr, stripHtml, toBnPronunciation } from "./lib/translit.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

// Core complete Surahs bundled directly in D1 migrations for instant offline & initial UX:
// Al-Fatihah (1), Al-Mulk (67), Al-A'la (87), and Ad-Duha through An-Nas (93-114)
const CORE_SURAHS = [
  1, 67, 87, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107,
  108, 109, 110, 111, 112, 113, 114,
];

const CORE_SUMMARIES = {
  1: {
    bn: "কুরআনুল কারীমের সূচনা সূরা—যা প্রতিটি সালাতে পঠিত হয় এবং বান্দার তাওহীদ, প্রশংসা ও হিদায়াত প্রার্থনার সারসংক্ষেপ।",
    en: "The Opening chapter of the Quran—a complete prayer praising Allah, affirming His sovereignty, and seeking guidance onto the straight path.",
  },
  67: {
    bn: "আল্লাহর সার্বভৌমত্ব, মহাজাগতিক শৃঙ্খলা, সৃষ্টিতত্ত্ব ও আখিরাতের জবাবদিহিতার অনন্য স্মারক।",
    en: "A profound reminder of Allah's absolute sovereignty, the perfection of creation, and human accountability.",
  },
  87: {
    bn: "সর্বোচ্চ প্রতিপালকের পবিত্রতা ঘোষণা, ওহীর সংরক্ষণ এবং পরকালীন সাফল্যের জন্য আত্মশুদ্ধির আহ্বান।",
    en: "Glorifying the Most High, preserving revelation, and emphasizing purification of the soul for eternal success.",
  },
  103: {
    bn: "ঈমান, সৎকর্ম (আমিলুস সালিহাত), সত্যের উপদেশ ও ধৈর্যের মাধ্যমে মানুষের চূড়ান্ত সাফল্যের মূলনীতি।",
    en: "The concise charter of human success: faith, righteous deeds (Amilus Salihat), and mutual counsel in truth and patience.",
  },
  112: {
    bn: "তাওহীদ বা আল্লাহর একত্ববাদের বিশুদ্ধতম ঘোষণা—তাঁর কোন সমকক্ষ বা শরীক নেই।",
    en: "The purest declaration of Islamic monotheism (Tawheed)—Allah is One, Eternal, and incomparable.",
  },
  113: {
    bn: "সৃষ্টির যাবতীয় অনিষ্ট, অন্ধকার ও হিংসা থেকে ভোরের প্রতিপালকের নিকট আশ্রয় প্রার্থনা।",
    en: "Seeking refuge in the Lord of daybreak from all outward harms, darkness, and envy.",
  },
  114: {
    bn: "মানব ও জিন শয়তানের কুমন্ত্রণা থেকে সমগ্র মানবজাতির প্রতিপালকের নিকট আশ্রয় প্রার্থনা।",
    en: "Seeking refuge in the Lord, Sovereign, and God of mankind from hidden whisperers.",
  },
};

async function fetchJson(url) {
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function main() {
  console.log("Fetching 114 chapters in Bengali and English...");
  const [bnChapters, enChapters] = await Promise.all([
    fetchJson("https://api.quran.com/api/v4/chapters?language=bn"),
    fetchJson("https://api.quran.com/api/v4/chapters?language=en"),
  ]);

  const enById = new Map(enChapters.chapters.map((c) => [c.id, c]));

  const surahLines = [
    "-- Migration 0002: Seed all 114 Surahs metadata",
    "INSERT OR REPLACE INTO surahs (id, surah_number, name_arabic, name_simple, name_english, name_bengali, revelation_place, revelation_order, bismillah_pre, ayah_count, summary_bn, summary_en) VALUES",
  ];

  const surahRows = bnChapters.chapters.map((ch) => {
    const en = enById.get(ch.id);
    const summary = CORE_SUMMARIES[ch.id] ?? { bn: "", en: "" };
    return `(${ch.id}, ${ch.id}, ${sqlStr(ch.name_arabic)}, ${sqlStr(ch.name_simple)}, ${sqlStr(en?.translated_name?.name || ch.name_simple)}, ${sqlStr(ch.translated_name?.name || ch.name_simple)}, ${sqlStr(ch.revelation_place)}, ${ch.revelation_order}, ${ch.bismillah_pre ? 1 : 0}, ${ch.verses_count}, ${sqlStr(summary.bn)}, ${sqlStr(summary.en)})`;
  });

  surahLines.push(surahRows.join(",\n") + ";\n");
  fs.writeFileSync(path.join(rootDir, "migrations", "0002_seed_surahs.sql"), surahLines.join("\n"), "utf8");
  console.log("Wrote migrations/0002_seed_surahs.sql");

  const coreSql = [
    "-- Migration 0003: Seed 25 complete Surahs with authentic Uthmani Arabic, Word-by-Word (BN & EN), Transliteration, Bengali & English translations",
  ];

  for (const surahNum of CORE_SURAHS) {
    console.log(`Fetching Surah ${surahNum}...`);
    const [bnData, enData] = await Promise.all([
      fetchJson(
        `https://api.quran.com/api/v4/verses/by_chapter/${surahNum}?words=true&language=bn&translations=161,20&per_page=50&fields=text_uthmani,verse_key,verse_number,page_number,juz_number&word_fields=text_uthmani,transliteration,translation`
      ),
      fetchJson(
        `https://api.quran.com/api/v4/verses/by_chapter/${surahNum}?words=true&language=en&per_page=50&fields=verse_key&word_fields=text_uthmani,transliteration,translation`
      ),
    ]);

    const enVersesMap = new Map(enData.verses.map((v) => [v.verse_key, v]));

    for (const v of bnData.verses) {
      const enV = enVersesMap.get(v.verse_key);
      const enWordsMap = new Map((enV?.words || []).map((w) => [w.position, w]));
      const bnWords = (v.words || []).filter((w) => w.char_type_name === "word");

      const translitLatin = bnWords.map((w) => w.transliteration?.text || "").filter(Boolean).join(" ");
      const translitBn = toBnPronunciation(translitLatin);
      const bnTrans = stripHtml(v.translations?.find((t) => t.resource_id === 161)?.text || "");
      const enTrans = stripHtml(v.translations?.find((t) => t.resource_id === 20)?.text || "");

      coreSql.push(
        `INSERT OR REPLACE INTO ayahs (surah_number, ayah_number, verse_key, juz_number, page_number, arabic_text, transliteration, transliteration_bn, translation_bn, translation_en) VALUES (${surahNum}, ${v.verse_number}, ${sqlStr(v.verse_key)}, ${v.juz_number || 1}, ${v.page_number || 1}, ${sqlStr(v.text_uthmani)}, ${sqlStr(translitLatin)}, ${sqlStr(translitBn)}, ${sqlStr(bnTrans)}, ${sqlStr(enTrans)});`
      );

      if (bnWords.length > 0) {
        const wordValues = bnWords
          .map((w, idx) => {
            const pos = w.position || idx + 1;
            const enW = enWordsMap.get(pos);
            const wTranslit = w.transliteration?.text || "";
            const wTranslitBn = toBnPronunciation(wTranslit);
            const wMeaningBn = w.translation?.text || "";
            const wMeaningEn = enW?.translation?.text || "";
            const wAudio = w.audio_url ? `https://audio.qurancdn.com/${w.audio_url}` : "";
            return `((SELECT id FROM ayahs WHERE verse_key = ${sqlStr(v.verse_key)}), ${surahNum}, ${v.verse_number}, ${pos}, ${sqlStr(w.text_uthmani || w.text)}, ${sqlStr(wTranslit)}, ${sqlStr(wTranslitBn)}, ${sqlStr(wMeaningBn)}, ${sqlStr(wMeaningEn)}, ${sqlStr(wAudio)})`;
          })
          .join(",\n  ");

        coreSql.push(
          `INSERT OR REPLACE INTO ayah_words (ayah_id, surah_number, ayah_number, word_position, arabic_word, transliteration, transliteration_bn, meaning_bn, meaning_en, audio_url) VALUES\n  ${wordValues};`
        );
      }
    }
  }

  fs.writeFileSync(path.join(rootDir, "migrations", "0003_seed_core_quran.sql"), coreSql.join("\n"), "utf8");
  console.log("Wrote migrations/0003_seed_core_quran.sql");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
