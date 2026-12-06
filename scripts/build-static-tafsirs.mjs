import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const BASE = "https://raw.githubusercontent.com/spa5k/tafsir_api/main/tafsir";
const QURAN_COM_BASE = "https://api.quran.com/api/v4/tafsirs";

const EDITIONS = [
  { key: "bn_ibn_kathir", slug: "bn-tafseer-ibn-e-kaseer", quranComId: 164 },
  { key: "en_ibn_kathir", slug: "en-tafisr-ibn-kathir", quranComId: 169 },
  { key: "en_jalalayn", slug: "tafsir-al-jalalayn", quranComId: null },
  { key: "ar_jalalayn", slug: "ar-tafsir-al-jalalayn", quranComId: null },
];

function cleanTafsirText(raw) {
  if (!raw || typeof raw !== "string") return "";
  return raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function fetchJsonRetry(url) {
  let lastErr;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "amilussalihat" } });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.json();
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 350 * (i + 1)));
    }
  }
  throw lastErr;
}

async function fetchSurahEditionMap(edition, surahNumber) {
  const byAyah = new Map();
  try {
    const json = await fetchJsonRetry(`${BASE}/${edition.slug}/${surahNumber}.json`);
    const list = Array.isArray(json) ? json : Array.isArray(json?.ayahs) ? json.ayahs : [];
    for (const item of list) {
      const ayahNum = Number(item?.ayah);
      const cleaned = cleanTafsirText(item?.text);
      if (Number.isInteger(ayahNum) && ayahNum > 0 && cleaned) {
        byAyah.set(ayahNum, cleaned);
      }
    }
  } catch (err) {
    if (!edition.quranComId) {
      console.warn(`Failed ${edition.slug} surah ${surahNumber}:`, err.message);
      return byAyah;
    }
  }

  // Fallback to api.quran.com if any Surah failed on GitHub
  if (byAyah.size === 0 && edition.quranComId) {
    let page = 1;
    while (page <= 15) {
      const data = await fetchJsonRetry(
        `${QURAN_COM_BASE}/${edition.quranComId}/by_chapter/${surahNumber}?per_page=50&page=${page}`
      );
      for (const t of data?.tafsirs || []) {
        const keyParts = String(t.verse_key || "").split(":");
        const ayahNum = Number.parseInt(keyParts[1] || "0", 10);
        const cleaned = cleanTafsirText(t.text);
        if (ayahNum > 0 && cleaned) byAyah.set(ayahNum, cleaned);
      }
      if (!data?.pagination?.next_page) break;
      page = data.pagination.next_page;
    }
  }

  return byAyah;
}

function packEditionMap(byAyah) {
  const texts = [];
  const textToIdx = new Map();
  const map = {};
  const entries = Array.from(byAyah.entries()).sort((a, b) => a[0] - b[0]);
  for (const [ayahNum, text] of entries) {
    let idx = textToIdx.get(text);
    if (idx === undefined) {
      idx = texts.length;
      texts.push(text);
      textToIdx.set(text, idx);
    }
    map[String(ayahNum)] = idx;
  }
  return { texts, map };
}

const outDir = path.resolve(process.cwd(), "public/data/tafsirs");
fs.mkdirSync(outDir, { recursive: true });

let totalRawBytes = 0;
let totalGzipBytes = 0;
let maxFileBytes = 0;

const CONCURRENCY = 6;
for (let start = 1; start <= 114; start += CONCURRENCY) {
  const nums = [];
  for (let s = start; s < Math.min(115, start + CONCURRENCY); s++) nums.push(s);

  await Promise.all(
    nums.map(async (surahNum) => {
      const [bnIk, enIk, enJal, arJal] = await Promise.all(
        EDITIONS.map((ed) => fetchSurahEditionMap(ed, surahNum))
      );

      const payload = {
        surah: surahNum,
        bn_ibn_kathir: packEditionMap(bnIk),
        en_ibn_kathir: packEditionMap(enIk),
        en_jalalayn: packEditionMap(enJal),
        ar_jalalayn: packEditionMap(arJal),
      };

      const jsonStr = JSON.stringify(payload);
      const rawLen = Buffer.byteLength(jsonStr, "utf8");
      const gzLen = zlib.gzipSync(Buffer.from(jsonStr, "utf8")).length;
      totalRawBytes += rawLen;
      totalGzipBytes += gzLen;
      if (rawLen > maxFileBytes) maxFileBytes = rawLen;

      fs.writeFileSync(path.join(outDir, `${surahNum}.json`), jsonStr, "utf8");
    })
  );
  console.log(`Built tafsir shards ${start}..${nums[nums.length - 1]}`);
}

console.log(
  JSON.stringify({
    surahs: 114,
    totalRawBytes,
    totalGzipBytes,
    maxFileBytes,
  })
);
