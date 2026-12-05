export interface ConcordanceDataset {
  v: number;
  /** Compact Ayah tuples: [surahNumber, ayahNumber, arabicText] */
  a: Array<[number, number, string]>;
  /** Root dictionary tuples: [cleanRoot, formattedRoot, primaryMeaningsBn] */
  r: Array<[string, string, string]>;
  /** Grammar dictionary strings */
  g: string[];
  /** Per-ayah flat word metadata pairs: [rootId, grammarId, rootId, grammarId, ...] */
  m: number[][];
  /** Exact clean Arabic word -> packed (ayahIdx * 1000 + wordPos) occurrences */
  wo: Record<string, number[]>;
  /** Root ID string -> packed (ayahIdx * 1000 + wordPos) occurrences */
  ro: Record<string, number[]>;
}

export interface ConcordanceAyahMatch {
  ayahIndex: number;
  surahNumber: number;
  ayahNumber: number;
  verseKey: string;
  arabicText: string;
  matchedPositions: number[];
}

export interface WordConcordanceResult {
  cleanWord: string;
  root: string;
  rootFormatted: string;
  rootMeaningBn: string;
  grammarBn: string;
  wordTotalCount: number;
  wordOccurrences: ConcordanceAyahMatch[];
  rootTotalCount: number;
  rootOccurrences: ConcordanceAyahMatch[];
}

let cachedDataset: ConcordanceDataset | null = null;
let loadingPromise: Promise<ConcordanceDataset> | null = null;
let ayahIndexLookup: Map<string, number> | null = null;

/**
 * Normalizes Arabic text for consistent word & root matching across scripts.
 */
export function cleanArabicForConcordance(text: string): string {
  return String(text || "")
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED]/g, "")
    .replace(/[ٱإأآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[\s\-\.,/]/g, "")
    .trim();
}

/**
 * Maps common Bengali morphological grammar tags to clear English equivalents.
 */
export function grammarBnToEn(grammarBn: string): string {
  const g = grammarBn.trim();
  if (!g) return "";
  if (g.includes("Proper Noun") || g.includes("নামবাচক")) return "Proper Noun";
  if (g.includes("Preposition") || g.includes("অব্যয়")) return "Particle / Preposition";
  if (g.includes("Pronoun") || g.includes("সর্বনাম")) return "Pronoun";
  if (g.includes("Verb") || g.includes("ক্রিয়া")) return "Verb";
  if (g.includes("Adjective") || g.includes("বিশেষণ")) return "Adjective";
  if (g.includes("Noun") || g.includes("বিশেষ্য")) return "Noun";
  if (g.includes("Conjunction")) return "Conjunction";
  return g;
}

function getAyahIndexLookup(dataset: ConcordanceDataset): Map<string, number> {
  if (!ayahIndexLookup || ayahIndexLookup.size !== dataset.a.length) {
    const map = new Map<string, number>();
    for (let i = 0; i < dataset.a.length; i++) {
      const [s, a] = dataset.a[i];
      map.set(`${s}:${a}`, i);
    }
    ayahIndexLookup = map;
  }
  return ayahIndexLookup;
}

function groupEncodedOccurrences(
  dataset: ConcordanceDataset,
  codes: number[] | undefined
): { totalCount: number; grouped: ConcordanceAyahMatch[] } {
  if (!codes || codes.length === 0) {
    return { totalCount: 0, grouped: [] };
  }

  const byAyah = new Map<number, number[]>();
  for (const code of codes) {
    const ayahIndex = Math.floor(code / 1000);
    const wordPos = code % 1000;
    const list = byAyah.get(ayahIndex);
    if (list) {
      if (!list.includes(wordPos)) list.push(wordPos);
    } else {
      byAyah.set(ayahIndex, [wordPos]);
    }
  }

  const grouped: ConcordanceAyahMatch[] = [];
  for (const [ayahIndex, positions] of Array.from(byAyah.entries()).sort((a, b) => a[0] - b[0])) {
    const ayahTuple = dataset.a[ayahIndex];
    if (!ayahTuple) continue;
    const [surahNumber, ayahNumber, arabicText] = ayahTuple;
    positions.sort((x, y) => x - y);
    grouped.push({
      ayahIndex,
      surahNumber,
      ayahNumber,
      verseKey: `${surahNumber}:${ayahNumber}`,
      arabicText,
      matchedPositions: positions,
    });
  }

  return { totalCount: codes.length, grouped };
}

/**
 * Looks up exact Arabic word occurrences and root-based occurrences across all 6,236 Ayahs
 * from the pre-indexed concordance dataset (zero D1 reads).
 */
export function lookupWordAndRootConcordance(
  dataset: ConcordanceDataset,
  surahNumber: number,
  ayahNumber: number,
  wordPosition: number,
  arabicWord: string
): WordConcordanceResult {
  const cleanWord = cleanArabicForConcordance(arabicWord);
  const indexMap = getAyahIndexLookup(dataset);
  const ayahIndex = indexMap.get(`${surahNumber}:${ayahNumber}`);

  let rootId = -1;
  let grammarId = -1;

  if (ayahIndex !== undefined && wordPosition > 0) {
    const meta = dataset.m[ayahIndex];
    const base = (wordPosition - 1) * 2;
    if (meta && base + 1 < meta.length) {
      rootId = meta[base];
      grammarId = meta[base + 1];
    }
  }

  // Fallback lookup if caller didn't pass an exact aligned wordPosition
  const wordCodes = dataset.wo[cleanWord];
  if (rootId < 0 && wordCodes && wordCodes.length > 0) {
    const firstCode = wordCodes[0];
    const fAyahIdx = Math.floor(firstCode / 1000);
    const fPos = firstCode % 1000;
    const meta = dataset.m[fAyahIdx];
    const base = (fPos - 1) * 2;
    if (meta && base + 1 < meta.length) {
      rootId = meta[base];
      if (grammarId < 0) grammarId = meta[base + 1];
    }
  }

  const rootTuple = rootId >= 0 ? dataset.r[rootId] : undefined;
  const root = rootTuple?.[0] ?? "";
  const rootFormatted = rootTuple?.[1] ?? (root ? root.split("").join(" ") : "");
  const rootMeaningBn = rootTuple?.[2] ?? "";
  const grammarBn = grammarId >= 0 ? dataset.g[grammarId] ?? "" : "";

  const wordGrouped = groupEncodedOccurrences(dataset, wordCodes);
  const rootCodes = rootId >= 0 ? dataset.ro[String(rootId)] : undefined;
  const rootGrouped = groupEncodedOccurrences(dataset, rootCodes);

  return {
    cleanWord,
    root,
    rootFormatted,
    rootMeaningBn,
    grammarBn,
    wordTotalCount: wordGrouped.totalCount,
    wordOccurrences: wordGrouped.grouped,
    rootTotalCount: rootGrouped.totalCount,
    rootOccurrences: rootGrouped.grouped,
  };
}

/**
 * Lazily loads the Quran word & root concordance JSON from static CDN once per browser session.
 */
export async function loadQuranConcordance(): Promise<ConcordanceDataset> {
  if (cachedDataset) return cachedDataset;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    const res = await fetch("/data/quran-concordance.json");
    if (!res.ok) {
      throw new Error(`Failed to load Quran concordance index (${res.status})`);
    }
    const data = (await res.json()) as ConcordanceDataset;
    cachedDataset = data;
    return data;
  })().catch((err) => {
    loadingPromise = null;
    throw err;
  });

  return loadingPromise;
}
