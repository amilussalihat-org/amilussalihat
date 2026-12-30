import { cleanArabicForConcordance } from "../../shared/arabic-normalize";
import {
  foldLatinSearchDiacritics,
  normalizeBengaliAndUnicodeSearch,
} from "../../shared/quran-search";

export { cleanArabicForConcordance };

export interface RawConcordanceDatasetV2 {
  v: 2;
  /** [surahNumber, ayahNumber, arabicText] */
  a: Array<[number, number, string]>;
  /** [cleanRoot, formattedRoot, primaryMeaningsBn] */
  r: Array<[string, string, string]>;
  /** grammar dictionary labels */
  g: string[];
  /** [cleanLemma, displayLemma, rootId, transliteration, meaningBn, meaningEn] */
  l: Array<[string, string, number, string, string, string]>;
  /** [cleanWord, displayUthmani, lemmaId, transliteration, meaningBn, meaningEn] */
  f: Array<[string, string, number, string, string, string]>;
  /** per-ayah flat [formId, grammarId, ...] matching a[] index */
  m: number[][];
}

export interface CompiledConcordanceIndex {
  ayahKeyToIndex: Map<string, number>;
  formOcc: number[][];
  lemmaOcc: number[][];
  rootOcc: number[][];
  wordOccByClean: Map<string, number[]>;
  lemmasByRoot: number[][];
  formsByLemma: number[][];
  rootsByLetter: Map<string, number[]>;
  rootUniqueAyahs: number[];
  lemmaUniqueAyahs: number[];
  rootSearchText: string[];
  lemmaSearchTranslit: string[];
  formSearchTranslit: string[];
}

export interface ConcordanceDataset extends RawConcordanceDatasetV2 {
  _idx?: CompiledConcordanceIndex;
}

export interface ConcordanceMatchItem {
  surahNumber: number;
  ayahNumber: number;
  verseKey: string;
  arabicText: string;
  matchedPositions: number[];
  grammarBn: string;
  grammarEn: string;
  transliteration?: string;
  meaningBn?: string;
  meaningEn?: string;
}

export interface ConcordanceSummary {
  totalOccurrences: number;
  uniqueAyahCount: number;
  items: ConcordanceMatchItem[];
  surahCounts: Array<{ surahNumber: number; count: number }>;
}

export interface DerivedLemmaSummary {
  lemmaId: number;
  cleanLemma: string;
  displayLemma: string;
  rootId: number;
  transliteration: string;
  meaningBn: string;
  meaningEn: string;
  occurrencesCount: number;
  uniqueAyahsCount: number;
}

export interface DerivedFormSummary {
  formId: number;
  cleanWord: string;
  displayUthmani: string;
  lemmaId: number;
  transliteration: string;
  meaningBn: string;
  meaningEn: string;
  occurrencesCount: number;
}

export interface RootSearchHit {
  rootId: number;
  cleanRoot: string;
  formattedRoot: string;
  primaryMeaningsBn: string;
  totalOccurrences: number;
  uniqueAyahsCount: number;
  derivedLemmasCount: number;
  sampleDerived: Array<{ displayLemma: string; meaningBn: string; meaningEn: string }>;
}

export interface RootDetailResult {
  rootId: number;
  cleanRoot: string;
  formattedRoot: string;
  primaryMeaningsBn: string;
  derivedLemmas: DerivedLemmaSummary[];
  selectedLemmaId: number | null;
  summary: ConcordanceSummary;
}

export interface WordSearchHit {
  kind: "lemma" | "word";
  lemmaId: number;
  formId?: number;
  cleanWord: string;
  displayArabic: string;
  rootId: number;
  formattedRoot: string;
  transliteration: string;
  meaningBn: string;
  meaningEn: string;
  occurrencesCount: number;
  uniqueAyahsCount: number;
}

export interface WordConcordanceLookupResult {
  locationResolved?: {
    formId: number;
    lemmaId: number;
    rootId: number;
    displayUthmani: string;
    displayLemma: string;
    transliteration: string;
    meaningBn: string;
    meaningEn: string;
    grammarBn: string;
    grammarEn: string;
  } | null;
  wordSummary: ConcordanceSummary;
  lemmaSummary: ConcordanceSummary;
  lemmaInfo: DerivedLemmaSummary | null;
  lemmaForms: DerivedFormSummary[];
  rootInfo: {
    id: number;
    cleanRoot: string;
    formattedRoot: string;
    primaryMeaningsBn: string;
    derivedLemmas: DerivedLemmaSummary[];
  } | null;
  rootSummary: ConcordanceSummary;
}

/** 28 standard Arabic alphabet letters for GTAF-style root index navigation */
export const ARABIC_ROOT_ALPHABET = [
  "ا",
  "ب",
  "ت",
  "ث",
  "ج",
  "ح",
  "خ",
  "د",
  "ذ",
  "ر",
  "ز",
  "س",
  "ش",
  "ص",
  "ض",
  "ط",
  "ظ",
  "ع",
  "غ",
  "ف",
  "ق",
  "ك",
  "ل",
  "م",
  "ن",
  "ه",
  "و",
  "ي",
] as const;

const GRAMMAR_BN_TO_EN: Record<string, string> = {
  "বিশেষ্য (Noun)": "Noun",
  "নামবাচক বিশেষ্য (Proper Noun)": "Proper Noun",
  "সর্বনাম (Pronoun)": "Pronoun",
  "ক্রিয়া (Verb)": "Verb",
  "অতীত কাল (Past)": "Verb (Past)",
  "বর্তমান কাল (Present)": "Verb (Present)",
  "আদেশসূচক (Imperative)": "Verb (Imperative)",
  "বিশেষণ (Adjective)": "Adjective",
  "অব্যয় (Preposition)": "Preposition",
  "সংযোজক অব্যয় (Conjunction)": "Conjunction",
  "অবস্থাবাচক ক্রিয়া-বিশেষণ (Circumstantial)": "Circumstantial Adverb",
  "সম্মুখ-সম্বন্ধবাচক বিশেষ্য (Accusative Noun)": "Accusative Noun",
  "কালবাচক (Time)": "Adverb of Time",
  "শব্দ": "Word",
};

export function grammarBnToEn(grammarBn: string): string {
  const clean = String(grammarBn || "").trim();
  if (!clean) return "";
  if (GRAMMAR_BN_TO_EN[clean]) return GRAMMAR_BN_TO_EN[clean];
  const m = clean.match(/\(([^)]+)\)\s*$/);
  if (m) return m[1];
  return clean;
}

function foldArabicAlif(text: string): string {
  return String(text || "").replace(/[أإآٱءؤئ]/g, "ا");
}

const ARABIC_ROOT_PHONEMES: Record<string, readonly string[]> = {
  ا: ["a", "e", "i", "o", "u"],
  ب: ["b"],
  ت: ["t"],
  ث: ["th", "s", "t"],
  ج: ["j", "g"],
  ح: ["h", "7"],
  خ: ["kh", "k", "x", "5"],
  د: ["d"],
  ذ: ["dh", "th", "z", "d"],
  ر: ["r"],
  ز: ["z", "j"],
  س: ["s", "c"],
  ش: ["sh", "s"],
  ص: ["s", "c"],
  ض: ["d", "z", "dh"],
  ط: ["t"],
  ظ: ["z", "zh", "dh"],
  ع: ["a", "e", "i", "o", "u", "3"],
  غ: ["gh", "g"],
  ف: ["f", "ph"],
  ق: ["q", "k"],
  ك: ["k", "c", "q"],
  ل: ["l"],
  م: ["m"],
  ن: ["n"],
  ه: ["h", "a"],
  و: ["w", "u", "o", "v"],
  ي: ["y", "i", "e"],
};

function matchesArabicPhoneticRoot(
  cleanRoot: string,
  qLatin: string,
  allowOptionalVowel: boolean
): boolean {
  const foldedRoot = foldArabicAlif(cleanRoot);
  if (!foldedRoot || !qLatin) return false;

  const matchFrom = (rIdx: number, qIdx: number): boolean => {
    if (rIdx === foldedRoot.length) {
      if (qIdx === qLatin.length) return true;
      if (allowOptionalVowel && qIdx + 1 === qLatin.length && /[aeiou]/.test(qLatin[qIdx])) {
        return true;
      }
      return false;
    }

    const phonemes = ARABIC_ROOT_PHONEMES[foldedRoot[rIdx]] || [];
    for (const p of phonemes) {
      if (qLatin.startsWith(p, qIdx) && matchFrom(rIdx + 1, qIdx + p.length)) {
        return true;
      }
    }

    if (
      allowOptionalVowel &&
      qIdx < qLatin.length &&
      /[aeiou]/.test(qLatin[qIdx])
    ) {
      const nextIdx = qIdx + 1;
      for (const p of phonemes) {
        if (qLatin.startsWith(p, nextIdx) && matchFrom(rIdx + 1, nextIdx + p.length)) {
          return true;
        }
      }
    }

    return false;
  };

  return matchFrom(0, 0);
}

function isOrderedSubsequence(needle: string, haystack: string): boolean {
  let ni = 0;
  for (let hi = 0; hi < haystack.length && ni < needle.length; hi++) {
    if (haystack[hi] === needle[ni]) ni++;
  }
  return ni === needle.length;
}

/** Normalizes Latin transliteration (strips macrons/dots like ā/ḥ/ṣ -> a/h/s) */
export function normalizeTranslitForSearch(text: string): string {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’`ʿʾ\-_\s]+/g, "");
}

function countUniqueAyahsFromCodes(codes: number[]): number {
  let prev = -1;
  let count = 0;
  for (let i = 0; i < codes.length; i++) {
    const aIdx = Math.floor(codes[i] / 1000);
    if (aIdx !== prev) {
      count++;
      prev = aIdx;
    }
  }
  return count;
}

export function compileConcordanceIndex(dataset: ConcordanceDataset): CompiledConcordanceIndex {
  if (dataset._idx) return dataset._idx;

  const ayahKeyToIndex = new Map<string, number>();
  for (let i = 0; i < dataset.a.length; i++) {
    const [surah, ayah] = dataset.a[i];
    ayahKeyToIndex.set(`${surah}:${ayah}`, i);
  }

  const formOcc: number[][] = Array.from({ length: dataset.f.length }, () => []);
  const lemmaOcc: number[][] = Array.from({ length: dataset.l.length }, () => []);
  const rootOcc: number[][] = Array.from({ length: dataset.r.length }, () => []);
  const wordOccByClean = new Map<string, number[]>();

  for (let aIdx = 0; aIdx < dataset.m.length; aIdx++) {
    const pairs = dataset.m[aIdx] || [];
    for (let j = 0; j < pairs.length; j += 2) {
      const pos = j / 2 + 1;
      const fId = pairs[j];
      if (fId < 0 || fId >= dataset.f.length) continue;
      const code = aIdx * 1000 + pos;
      formOcc[fId].push(code);

      const form = dataset.f[fId];
      const cw = form[0];
      let wArr = wordOccByClean.get(cw);
      if (!wArr) {
        wArr = [];
        wordOccByClean.set(cw, wArr);
      }
      wArr.push(code);

      const lId = form[2];
      if (lId >= 0 && lId < dataset.l.length) {
        lemmaOcc[lId].push(code);
        const rId = dataset.l[lId][2];
        if (rId >= 0 && rId < dataset.r.length) {
          rootOcc[rId].push(code);
        }
      }
    }
  }

  const lemmasByRoot: number[][] = Array.from({ length: dataset.r.length }, () => []);
  for (let lId = 0; lId < dataset.l.length; lId++) {
    const rId = dataset.l[lId][2];
    if (rId >= 0 && rId < dataset.r.length) {
      lemmasByRoot[rId].push(lId);
    }
  }
  for (let rId = 0; rId < lemmasByRoot.length; rId++) {
    lemmasByRoot[rId].sort((a, b) => lemmaOcc[b].length - lemmaOcc[a].length);
  }

  const formsByLemma: number[][] = Array.from({ length: dataset.l.length }, () => []);
  for (let fId = 0; fId < dataset.f.length; fId++) {
    const lId = dataset.f[fId][2];
    if (lId >= 0 && lId < dataset.l.length) {
      formsByLemma[lId].push(fId);
    }
  }
  for (let lId = 0; lId < formsByLemma.length; lId++) {
    formsByLemma[lId].sort((a, b) => formOcc[b].length - formOcc[a].length);
  }

  const rootsByLetter = new Map<string, number[]>();
  const rootUniqueAyahs = new Array<number>(dataset.r.length);
  const rootSearchText = new Array<string>(dataset.r.length);

  for (let rId = 0; rId < dataset.r.length; rId++) {
    const [cleanRoot, formattedRoot, meaningsBn] = dataset.r[rId];
    const firstChar = foldArabicAlif(cleanRoot.charAt(0));
    if (firstChar) {
      let arr = rootsByLetter.get(firstChar);
      if (!arr) {
        arr = [];
        rootsByLetter.set(firstChar, arr);
      }
      arr.push(rId);
    }
    rootUniqueAyahs[rId] = countUniqueAyahsFromCodes(rootOcc[rId]);

    const rootMeaningsNorm = normalizeBengaliAndUnicodeSearch(meaningsBn);
    // Include root Bangla meanings + lemma meanings for fast bilingual root search
    const childGlosses: string[] = [];
    const childLemmas = lemmasByRoot[rId] || [];
    for (let k = 0; k < Math.min(childLemmas.length, 10); k++) {
      const lm = dataset.l[childLemmas[k]];
      if (lm[4]) childGlosses.push(normalizeBengaliAndUnicodeSearch(lm[4]));
      if (lm[5]) childGlosses.push(foldLatinSearchDiacritics(lm[5]));
      if (lm[3]) childGlosses.push(normalizeTranslitForSearch(lm[3]));
    }
    rootSearchText[rId] = `${cleanRoot} ${formattedRoot} ${rootMeaningsNorm} ${childGlosses.join(" ")}`.toLowerCase();
  }

  for (const [, arr] of rootsByLetter.entries()) {
    arr.sort((a, b) => rootOcc[b].length - rootOcc[a].length);
  }

  const lemmaUniqueAyahs = dataset.l.map((_, lId) => countUniqueAyahsFromCodes(lemmaOcc[lId]));
  const lemmaSearchTranslit = dataset.l.map((l) => normalizeTranslitForSearch(l[3]));
  const formSearchTranslit = dataset.f.map((f) => normalizeTranslitForSearch(f[3]));

  const idx: CompiledConcordanceIndex = {
    ayahKeyToIndex,
    formOcc,
    lemmaOcc,
    rootOcc,
    wordOccByClean,
    lemmasByRoot,
    formsByLemma,
    rootsByLetter,
    rootUniqueAyahs,
    lemmaUniqueAyahs,
    rootSearchText,
    lemmaSearchTranslit,
    formSearchTranslit,
  };
  dataset._idx = idx;
  return idx;
}

let cachedDataset: ConcordanceDataset | null = null;
let inflightLoad: Promise<ConcordanceDataset> | null = null;

export async function loadQuranConcordance(): Promise<ConcordanceDataset> {
  if (cachedDataset) return cachedDataset;
  if (inflightLoad) return inflightLoad;

  inflightLoad = fetch("/data/quran-concordance.json")
    .then(async (res) => {
      if (!res.ok) {
        throw new Error(`Concordance dataset HTTP ${res.status}`);
      }
      const data = (await res.json()) as ConcordanceDataset;
      compileConcordanceIndex(data);
      cachedDataset = data;
      return data;
    })
    .finally(() => {
      inflightLoad = null;
    });

  return inflightLoad;
}

export function buildSummaryFromCodes(
  dataset: ConcordanceDataset,
  codes: number[],
  filterSurah?: number
): ConcordanceSummary {
  const byAyah = new Map<
    number,
    {
      positions: number[];
      grammarBn: string;
      transliteration: string;
      meaningBn: string;
      meaningEn: string;
    }
  >();
  const surahCounter = new Map<number, number>();

  for (const code of codes) {
    const aIdx = Math.floor(code / 1000);
    const pos = code % 1000;
    const ayahTuple = dataset.a[aIdx];
    if (!ayahTuple) continue;
    const surahNum = ayahTuple[0];
    surahCounter.set(surahNum, (surahCounter.get(surahNum) || 0) + 1);
    if (filterSurah && surahNum !== filterSurah) continue;

    const metaArr = dataset.m[aIdx] || [];
    const fId = metaArr[(pos - 1) * 2] ?? -1;
    const gId = metaArr[(pos - 1) * 2 + 1] ?? -1;
    const grammarBn = gId >= 0 ? dataset.g[gId] || "" : "";
    const form = fId >= 0 ? dataset.f[fId] : undefined;

    let entry = byAyah.get(aIdx);
    if (!entry) {
      entry = {
        positions: [],
        grammarBn,
        transliteration: form?.[3] || "",
        meaningBn: form?.[4] || "",
        meaningEn: form?.[5] || "",
      };
      byAyah.set(aIdx, entry);
    }
    entry.positions.push(pos);
    if (!entry.grammarBn && grammarBn) entry.grammarBn = grammarBn;
  }

  const items: ConcordanceMatchItem[] = [];
  for (const [aIdx, entry] of byAyah.entries()) {
    const [surahNumber, ayahNumber, arabicText] = dataset.a[aIdx];
    items.push({
      surahNumber,
      ayahNumber,
      verseKey: `${surahNumber}:${ayahNumber}`,
      arabicText,
      matchedPositions: entry.positions,
      grammarBn: entry.grammarBn,
      grammarEn: grammarBnToEn(entry.grammarBn),
      transliteration: entry.transliteration,
      meaningBn: entry.meaningBn,
      meaningEn: entry.meaningEn,
    });
  }

  const surahCounts = Array.from(surahCounter.entries())
    .map(([surahNumber, count]) => ({ surahNumber, count }))
    .sort((a, b) => a.surahNumber - b.surahNumber);

  const uniqueAyahCount = filterSurah
    ? items.length
    : new Set(codes.map((c) => Math.floor(c / 1000))).size;

  return {
    totalOccurrences: codes.length,
    uniqueAyahCount,
    items,
    surahCounts,
  };
}

export function getDerivedLemmasForRoot(
  dataset: ConcordanceDataset,
  rootId: number
): DerivedLemmaSummary[] {
  const idx = compileConcordanceIndex(dataset);
  const lemmaIds = idx.lemmasByRoot[rootId] || [];
  return lemmaIds.map((lemmaId) => {
    const [cleanLemma, displayLemma, rId, transliteration, meaningBn, meaningEn] =
      dataset.l[lemmaId];
    return {
      lemmaId,
      cleanLemma,
      displayLemma,
      rootId: rId,
      transliteration,
      meaningBn,
      meaningEn,
      occurrencesCount: idx.lemmaOcc[lemmaId]?.length || 0,
      uniqueAyahsCount: idx.lemmaUniqueAyahs[lemmaId] || 0,
    };
  });
}

export function getDerivedFormsForLemma(
  dataset: ConcordanceDataset,
  lemmaId: number
): DerivedFormSummary[] {
  const idx = compileConcordanceIndex(dataset);
  const formIds = idx.formsByLemma[lemmaId] || [];
  return formIds.map((formId) => {
    const [cleanWord, displayUthmani, lId, transliteration, meaningBn, meaningEn] =
      dataset.f[formId];
    return {
      formId,
      cleanWord,
      displayUthmani,
      lemmaId: lId,
      transliteration,
      meaningBn,
      meaningEn,
      occurrencesCount: idx.formOcc[formId]?.length || 0,
    };
  });
}

export function searchRoots(
  dataset: ConcordanceDataset,
  rawQuery: string,
  letterFilter?: string,
  limit = 60
): RootSearchHit[] {
  const idx = compileConcordanceIndex(dataset);
  const qRaw = normalizeBengaliAndUnicodeSearch(String(rawQuery || ""));
  const qArabic = cleanArabicForConcordance(qRaw);
  const qArabicFolded = foldArabicAlif(qArabic);
  const qLatin = normalizeTranslitForSearch(qRaw);
  const qLower = foldLatinSearchDiacritics(qRaw).toLowerCase();
  const isPureLatinRootQuery = qLatin.length >= 2 && /^[a-z0-9'\-\s`ʿʾ]+$/i.test(qRaw);

  let candidateIds: number[];
  if (letterFilter) {
    const cleanLetter = foldArabicAlif(cleanArabicForConcordance(letterFilter)).charAt(0);
    candidateIds = idx.rootsByLetter.get(cleanLetter) || [];
  } else if (!qRaw) {
    candidateIds = dataset.r
      .map((_, id) => id)
      .sort((a, b) => idx.rootOcc[b].length - idx.rootOcc[a].length);
  } else {
    candidateIds = dataset.r.map((_, id) => id);
  }

  const scored: Array<{ id: number; score: number }> = [];
  for (const rId of candidateIds) {
    const [cleanRoot, formattedRoot] = dataset.r[rId];
    if (!qRaw) {
      scored.push({ id: rId, score: idx.rootOcc[rId].length });
      continue;
    }

    let score = 0;
    const cleanFolded = foldArabicAlif(cleanRoot);
    if (qArabic && (cleanRoot === qArabic || (qArabicFolded && cleanFolded === qArabicFolded))) {
      score = 1_000_000 + idx.rootOcc[rId].length;
    } else if (
      qArabic &&
      (cleanRoot.startsWith(qArabic) || (qArabicFolded && cleanFolded.startsWith(qArabicFolded)))
    ) {
      score = 500_000 + idx.rootOcc[rId].length;
    } else if (
      qArabic &&
      (cleanRoot.includes(qArabic) || (qArabicFolded && cleanFolded.includes(qArabicFolded)))
    ) {
      score = 200_000 + idx.rootOcc[rId].length;
    } else if (
      qArabicFolded.length >= 2 &&
      isOrderedSubsequence(qArabicFolded, cleanFolded)
    ) {
      score = 140_000 + idx.rootOcc[rId].length;
    } else if (
      isPureLatinRootQuery &&
      matchesArabicPhoneticRoot(cleanRoot, qLatin, false)
    ) {
      score = 180_000 + idx.rootOcc[rId].length;
    } else {
      const searchHay = idx.rootSearchText[rId];
      if (
        (qLower && searchHay.includes(qLower)) ||
        (qLatin.length >= 2 && searchHay.includes(qLatin)) ||
        (qRaw && formattedRoot.includes(qRaw))
      ) {
        score = 90_000 + idx.rootOcc[rId].length;
      }
    }

    if (score > 0) scored.push({ id: rId, score });
  }

  // Fallback for vowel-included English phonetic root typing (e.g., "rahm", "shukr", "qalam")
  if (scored.length === 0 && !qArabic && isPureLatinRootQuery && qLatin.length >= 3) {
    for (const rId of candidateIds) {
      const [cleanRoot] = dataset.r[rId];
      if (matchesArabicPhoneticRoot(cleanRoot, qLatin, true)) {
        scored.push({ id: rId, score: 35_000 + idx.rootOcc[rId].length });
      }
    }
  }

  scored.sort((a, b) => b.score - a.score);

  return scored.slice(0, limit).map(({ id }) => {
    const [cleanRoot, formattedRoot, primaryMeaningsBn] = dataset.r[id];
    const lemmaIds = idx.lemmasByRoot[id] || [];
    const sampleDerived = lemmaIds.slice(0, 4).map((lId) => ({
      displayLemma: dataset.l[lId][1],
      meaningBn: dataset.l[lId][4],
      meaningEn: dataset.l[lId][5],
    }));
    return {
      rootId: id,
      cleanRoot,
      formattedRoot,
      primaryMeaningsBn,
      totalOccurrences: idx.rootOcc[id]?.length || 0,
      uniqueAyahsCount: idx.rootUniqueAyahs[id] || 0,
      derivedLemmasCount: lemmaIds.length,
      sampleDerived,
    };
  });
}

export function getRootDetail(
  dataset: ConcordanceDataset,
  rootId: number,
  selectedLemmaId?: number | null,
  filterSurah?: number
): RootDetailResult | null {
  const idx = compileConcordanceIndex(dataset);
  const rootTuple = dataset.r[rootId];
  if (!rootTuple) return null;

  const derivedLemmas = getDerivedLemmasForRoot(dataset, rootId);
  const validLemma =
    selectedLemmaId !== undefined &&
    selectedLemmaId !== null &&
    derivedLemmas.some((l) => l.lemmaId === selectedLemmaId)
      ? selectedLemmaId
      : null;

  const codes =
    validLemma !== null ? idx.lemmaOcc[validLemma] || [] : idx.rootOcc[rootId] || [];

  return {
    rootId,
    cleanRoot: rootTuple[0],
    formattedRoot: rootTuple[1],
    primaryMeaningsBn: rootTuple[2],
    derivedLemmas,
    selectedLemmaId: validLemma,
    summary: buildSummaryFromCodes(dataset, codes, filterSurah),
  };
}

export function searchLemmasAndWords(
  dataset: ConcordanceDataset,
  rawQuery: string,
  mode: "lemma" | "word",
  limit = 60
): WordSearchHit[] {
  const idx = compileConcordanceIndex(dataset);
  const qRaw = normalizeBengaliAndUnicodeSearch(String(rawQuery || ""));
  const qArabic = cleanArabicForConcordance(qRaw);
  const qArabicFolded = foldArabicAlif(qArabic);
  const qArabicBare = qArabic.startsWith("ال") && qArabic.length > 3 ? qArabic.slice(2) : qArabic;
  const qLatin = normalizeTranslitForSearch(qRaw);
  const qLower = foldLatinSearchDiacritics(qRaw).toLowerCase();

  if (mode === "lemma") {
    const scored: Array<{ id: number; score: number }> = [];
    for (let lId = 0; lId < dataset.l.length; lId++) {
      const [cleanLemma, , , , bn, en] = dataset.l[lId];
      const count = idx.lemmaOcc[lId]?.length || 0;
      if (!qRaw) {
        scored.push({ id: lId, score: count });
        continue;
      }
      let score = 0;
      const cleanFolded = foldArabicAlif(cleanLemma);
      if (
        qArabic &&
        (cleanLemma === qArabic ||
          cleanLemma === qArabicBare ||
          (qArabicFolded && cleanFolded === qArabicFolded))
      ) {
        score = 1_000_000 + count;
      } else if (
        qArabic &&
        (cleanLemma.startsWith(qArabic) ||
          cleanLemma.startsWith(qArabicBare) ||
          (qArabicFolded && cleanFolded.startsWith(qArabicFolded)))
      ) {
        score = 500_000 + count;
      } else if (
        qArabic &&
        (cleanLemma.includes(qArabicBare || qArabic) ||
          (qArabicFolded && cleanFolded.includes(qArabicFolded)))
      ) {
        score = 200_000 + count;
      } else {
        const trNorm = idx.lemmaSearchTranslit[lId] || "";
        const bnLower = normalizeBengaliAndUnicodeSearch(bn).toLowerCase();
        const enLower = en.toLowerCase();
        if (qLatin.length >= 2 && (trNorm === qLatin || trNorm === `l${qLatin}`)) {
          score = 800_000 + count;
        } else if (qLatin.length >= 2 && trNorm.includes(qLatin)) {
          score = 120_000 + count;
        } else if (qLower && (bnLower.includes(qLower) || enLower.includes(qLower))) {
          score = 80_000 + count;
        }
      }
      if (score > 0) scored.push({ id: lId, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map(({ id }) => {
      const [cleanLemma, displayLemma, rootId, transliteration, meaningBn, meaningEn] =
        dataset.l[id];
      return {
        kind: "lemma",
        lemmaId: id,
        cleanWord: cleanLemma,
        displayArabic: displayLemma,
        rootId,
        formattedRoot: rootId >= 0 ? dataset.r[rootId]?.[1] || "" : "",
        transliteration,
        meaningBn,
        meaningEn,
        occurrencesCount: idx.lemmaOcc[id]?.length || 0,
        uniqueAyahsCount: idx.lemmaUniqueAyahs[id] || 0,
      };
    });
  }

  // Exact surface word form search
  const scored: Array<{ id: number; score: number }> = [];
  for (let fId = 0; fId < dataset.f.length; fId++) {
    const [cleanWord, , , , bn, en] = dataset.f[fId];
    const count = idx.formOcc[fId]?.length || 0;
    if (!qRaw) {
      scored.push({ id: fId, score: count });
      continue;
    }
    let score = 0;
    const cleanFolded = foldArabicAlif(cleanWord);
    if (qArabic && (cleanWord === qArabic || (qArabicFolded && cleanFolded === qArabicFolded))) {
      score = 1_000_000 + count;
    } else if (
      qArabic &&
      (cleanWord.startsWith(qArabic) ||
        cleanWord === qArabicBare ||
        (qArabicFolded && cleanFolded.startsWith(qArabicFolded)))
    ) {
      score = 500_000 + count;
    } else if (
      qArabic &&
      (cleanWord.includes(qArabic) || (qArabicFolded && cleanFolded.includes(qArabicFolded)))
    ) {
      score = 200_000 + count;
    } else {
      const trNorm = idx.formSearchTranslit[fId] || "";
      const bnLower = normalizeBengaliAndUnicodeSearch(bn).toLowerCase();
      if (qLatin.length >= 2 && trNorm === qLatin) {
        score = 800_000 + count;
      } else if (qLatin.length >= 2 && trNorm.includes(qLatin)) {
        score = 120_000 + count;
      } else if (qLower && (bnLower.includes(qLower) || en.toLowerCase().includes(qLower))) {
        score = 80_000 + count;
      }
    }
    if (score > 0) scored.push({ id: fId, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map(({ id }) => {
    const [cleanWord, displayUthmani, lemmaId, transliteration, meaningBn, meaningEn] =
      dataset.f[id];
    const rootId = lemmaId >= 0 ? dataset.l[lemmaId]?.[2] ?? -1 : -1;
    const occ = idx.formOcc[id] || [];
    return {
      kind: "word",
      lemmaId,
      formId: id,
      cleanWord,
      displayArabic: displayUthmani,
      rootId,
      formattedRoot: rootId >= 0 ? dataset.r[rootId]?.[1] || "" : "",
      transliteration,
      meaningBn,
      meaningEn,
      occurrencesCount: occ.length,
      uniqueAyahsCount: countUniqueAyahsFromCodes(occ),
    };
  });
}

export function lookupWordAndRootConcordance(
  dataset: ConcordanceDataset,
  params: {
    cleanWord: string;
    cleanRoot?: string;
    surahNumber?: number;
    ayahNumber?: number;
    wordPosition?: number;
    filterSurah?: number;
  }
): WordConcordanceLookupResult {
  const idx = compileConcordanceIndex(dataset);
  const normalizedWord = cleanArabicForConcordance(params.cleanWord);

  let resolvedFormId = -1;
  let resolvedLemmaId = -1;
  let resolvedRootId = -1;
  let locationResolved: WordConcordanceLookupResult["locationResolved"] = null;

  if (params.surahNumber && params.ayahNumber && params.wordPosition) {
    const aIdx = idx.ayahKeyToIndex.get(`${params.surahNumber}:${params.ayahNumber}`);
    if (aIdx !== undefined) {
      const pairs = dataset.m[aIdx] || [];
      const pairBase = (params.wordPosition - 1) * 2;
      if (pairBase >= 0 && pairBase < pairs.length) {
        resolvedFormId = pairs[pairBase];
        const gId = pairs[pairBase + 1];
        const fTuple = dataset.f[resolvedFormId];
        if (fTuple) {
          resolvedLemmaId = fTuple[2];
          resolvedRootId = resolvedLemmaId >= 0 ? dataset.l[resolvedLemmaId]?.[2] ?? -1 : -1;
          const lTuple = resolvedLemmaId >= 0 ? dataset.l[resolvedLemmaId] : undefined;
          const grammarBn = gId >= 0 ? dataset.g[gId] || "" : "";
          locationResolved = {
            formId: resolvedFormId,
            lemmaId: resolvedLemmaId,
            rootId: resolvedRootId,
            displayUthmani: fTuple[1],
            displayLemma: lTuple?.[1] || fTuple[1],
            transliteration: fTuple[3],
            meaningBn: fTuple[4],
            meaningEn: fTuple[5],
            grammarBn,
            grammarEn: grammarBnToEn(grammarBn),
          };
        }
      }
    }
  }

  // Fallback by cleanRoot if location lookup did not supply rootId
  if (resolvedRootId < 0 && params.cleanRoot) {
    const normalizedRoot = cleanArabicForConcordance(params.cleanRoot);
    resolvedRootId = dataset.r.findIndex((r) => r[0] === normalizedRoot);
  }

  // Fallback by cleanWord if location lookup did not resolve lemma/form
  const wordCodes =
    resolvedFormId >= 0
      ? idx.formOcc[resolvedFormId] || []
      : idx.wordOccByClean.get(normalizedWord) || [];

  if (resolvedLemmaId < 0 && wordCodes.length > 0) {
    const firstCode = wordCodes[0];
    const aIdx = Math.floor(firstCode / 1000);
    const pos = firstCode % 1000;
    const fId = dataset.m[aIdx]?.[(pos - 1) * 2] ?? -1;
    if (fId >= 0 && dataset.f[fId]) {
      resolvedLemmaId = dataset.f[fId][2];
      if (resolvedRootId < 0 && resolvedLemmaId >= 0) {
        resolvedRootId = dataset.l[resolvedLemmaId]?.[2] ?? -1;
      }
    }
  }

  const lemmaCodes = resolvedLemmaId >= 0 ? idx.lemmaOcc[resolvedLemmaId] || [] : [];
  const lemmaTuple = resolvedLemmaId >= 0 ? dataset.l[resolvedLemmaId] : undefined;
  const lemmaInfo: DerivedLemmaSummary | null = lemmaTuple
    ? {
        lemmaId: resolvedLemmaId,
        cleanLemma: lemmaTuple[0],
        displayLemma: lemmaTuple[1],
        rootId: lemmaTuple[2],
        transliteration: lemmaTuple[3],
        meaningBn: lemmaTuple[4],
        meaningEn: lemmaTuple[5],
        occurrencesCount: lemmaCodes.length,
        uniqueAyahsCount: idx.lemmaUniqueAyahs[resolvedLemmaId] || 0,
      }
    : null;

  const lemmaForms =
    resolvedLemmaId >= 0 ? getDerivedFormsForLemma(dataset, resolvedLemmaId) : [];

  let rootInfo: WordConcordanceLookupResult["rootInfo"] = null;
  let rootCodes: number[] = [];
  if (resolvedRootId >= 0 && dataset.r[resolvedRootId]) {
    const [cleanRoot, formattedRoot, primaryMeaningsBn] = dataset.r[resolvedRootId];
    rootInfo = {
      id: resolvedRootId,
      cleanRoot,
      formattedRoot,
      primaryMeaningsBn,
      derivedLemmas: getDerivedLemmasForRoot(dataset, resolvedRootId),
    };
    rootCodes = idx.rootOcc[resolvedRootId] || [];
  }

  return {
    locationResolved,
    wordSummary: buildSummaryFromCodes(dataset, wordCodes, params.filterSurah),
    lemmaSummary: buildSummaryFromCodes(dataset, lemmaCodes, params.filterSurah),
    lemmaInfo,
    lemmaForms,
    rootInfo,
    rootSummary: buildSummaryFromCodes(dataset, rootCodes, params.filterSurah),
  };
}
