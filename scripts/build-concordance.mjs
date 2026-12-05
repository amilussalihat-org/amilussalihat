import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

/**
 * Normalizes Arabic text by removing diacritics, waqf marks, and tatweel,
 * and unifying alef/ya/ta-marbuta so exact word, lemma, & root searches match cleanly.
 */
function cleanArabic(text) {
  return String(text || "")
    .replace(/[\u0640\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED]/g, "")
    .replace(/[ٱإأآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[\s\-\.,/]/g, "")
    .trim();
}

/**
 * Cleans Quranic Arabic Corpus ASCII annotations from lemma strings.
 */
function cleanLemmaDisplay(raw) {
  return String(raw || "")
    .replace(/\r|\n|\.|2/g, "")
    .replace(/#/g, "\u0654")
    .replace(/\^/g, "\u0653")
    .replace(/\[/g, "\u06E2")
    .replace(/@/g, "\u06DF")
    .replace(/,/g, "\u06E5")
    .trim();
}

/**
 * Strips trailing Quranic stop/waqf marks from surface Uthmani word forms.
 */
function cleanUthmaniWord(raw) {
  return String(raw || "")
    .replace(/[\u06D6-\u06ED]+/g, "")
    .trim();
}

const DEFAULT_REF_DIR =
  "C:/Users/mdkho/.gemini/antigravity/brain/257b7c95-a328-4622-908d-eb95e69b45ee/scratch/ref-quran-explore/public/data/quran";
const DEFAULT_GTAF_JSON =
  "C:/Users/mdkho/.gemini/antigravity/brain/257b7c95-a328-4622-908d-eb95e69b45ee/scratch/gtaf-words.json";

const refDir = process.argv[2] || DEFAULT_REF_DIR;
const gtafJsonPath = process.argv[3] || DEFAULT_GTAF_JSON;
const surahsDir = path.join(refDir, "surahs");
const lexiconPath = path.join(refDir, "lexicon.json");
const outPath = path.resolve(process.cwd(), "public/data/quran-concordance.json");

if (!fs.existsSync(surahsDir) || !fs.existsSync(lexiconPath)) {
  console.error(`Reference dataset not found at: ${refDir}`);
  process.exit(1);
}

let gtafBn = [];
let gtafEn = [];
let gtafTr = [];
if (fs.existsSync(gtafJsonPath)) {
  const parsed = JSON.parse(fs.readFileSync(gtafJsonPath, "utf8"));
  gtafBn = parsed[0] || [];
  gtafEn = parsed[1] || [];
  gtafTr = parsed[2] || [];
}

const lexicon = JSON.parse(fs.readFileSync(lexiconPath, "utf8"));
const lexByRoot = new Map();
for (const entry of lexicon) {
  lexByRoot.set(cleanArabic(entry.root), entry);
}

const rootDict = [];
const rootToId = new Map();
function getRootId(cleanRoot) {
  if (!cleanRoot || cleanRoot === "—") return -1;
  let id = rootToId.get(cleanRoot);
  if (id === undefined) {
    const lx = lexByRoot.get(cleanRoot);
    id = rootDict.length;
    rootDict.push([
      cleanRoot,
      lx?.root_formatted || cleanRoot.split("").join(" "),
      lx?.primary_meanings_bn || "",
    ]);
    rootToId.set(cleanRoot, id);
  }
  return id;
}

const grammarDict = [];
const grammarToId = new Map();
function getGrammarId(grammar) {
  const clean = String(grammar || "").trim();
  if (!clean) return -1;
  let id = grammarToId.get(clean);
  if (id === undefined) {
    id = grammarDict.length;
    grammarDict.push(clean);
    grammarToId.set(clean, id);
  }
  return id;
}

/** Tracks frequency of glosses so canonical lemma/form labels stay clean. */
function bumpCount(map, key) {
  if (!key) return;
  map.set(key, (map.get(key) || 0) + 1);
}

function topKey(map) {
  let best = "";
  let bestCount = -1;
  for (const [k, c] of map.entries()) {
    if (c > bestCount) {
      best = k;
      bestCount = c;
    }
  }
  return best;
}

const lemmaAcc = [];
const lemmaToId = new Map();
function getLemmaId(cleanLemma, displayLemma, rootId) {
  const key = `${displayLemma}\0${rootId}`;
  let id = lemmaToId.get(key);
  if (id === undefined) {
    id = lemmaAcc.length;
    lemmaAcc.push({
      cleanLemma,
      displayLemma,
      rootId,
      tr: new Map(),
      bn: new Map(),
      en: new Map(),
      unprefixedTr: new Map(),
      unprefixedBn: new Map(),
      unprefixedEn: new Map(),
    });
    lemmaToId.set(key, id);
  }
  return id;
}

const formAcc = [];
const formToId = new Map();
function getFormId(cleanWord, displayUthmani, lemmaId, rootId) {
  const key = `${cleanWord}\0${lemmaId}\0${rootId}`;
  let id = formToId.get(key);
  if (id === undefined) {
    id = formAcc.length;
    formAcc.push({
      cleanWord,
      dispCounts: new Map(),
      lemmaId,
      tr: new Map(),
      bn: new Map(),
      en: new Map(),
    });
    formToId.set(key, id);
  }
  bumpCount(formAcc[id].dispCounts, displayUthmani);
  return id;
}

const files = fs
  .readdirSync(surahsDir)
  .filter((f) => /^\d+\.json$/.test(f))
  .sort((a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10));

const ayahs = [];
const ayahWordMeta = [];
let wordIdx = 0;

for (const f of files) {
  const surahData = JSON.parse(fs.readFileSync(path.join(surahsDir, f), "utf8"));
  const surahNum = surahData.surah_id || Number.parseInt(f, 10);
  for (const ayah of surahData.ayahs || []) {
    const wArr = (ayah.words || []).filter(
      (w) => w.text_uthmani && !/^[\u06DD۝0-9\u0660-\u0669]+$/.test(w.text_uthmani.trim())
    );
    const arabicVerse = ayah.text_uthmani || wArr.map((w) => w.text_uthmani).join(" ");
    ayahs.push([surahNum, ayah.ayah, arabicVerse]);

    const metaPairs = [];
    for (let i = 0; i < wArr.length; i++) {
      const w = wArr[i];
      const dispForm = cleanUthmaniWord(w.text_uthmani);
      const cw = cleanArabic(dispForm);
      const rawRoot = String(w.root || "").trim();
      const cr = rawRoot === "—" ? "" : cleanArabic(rawRoot);
      const rId = getRootId(cr);
      const gId = getGrammarId(w.grammar_bn || "");

      const bn = String(gtafBn[wordIdx] || w.translation_bn || "")
        .replace(/^[\s"“”]+|[\s"“”]+$/g, "")
        .trim();
      const en = String(gtafEn[wordIdx] || w.translation_en || "")
        .replace(/^[\s"“”]+|[\s"“”]+$/g, "")
        .trim();
      const tr = String(gtafTr[wordIdx] || w.transliteration || "").trim();
      wordIdx += 1;

      const dispLemma = cleanLemmaDisplay(w.lemma || dispForm) || dispForm;
      const cl = cleanArabic(dispLemma) || cw;
      const lId = getLemmaId(cl, dispLemma, rId);
      const fId = getFormId(cw, dispForm, lId, rId);

      const la = lemmaAcc[lId];
      bumpCount(la.tr, tr);
      bumpCount(la.bn, bn);
      bumpCount(la.en, en);
      if (cw === cl || cw === `ال${cl}`) {
        bumpCount(la.unprefixedTr, tr);
        bumpCount(la.unprefixedBn, bn);
        bumpCount(la.unprefixedEn, en);
      }

      const fa = formAcc[fId];
      bumpCount(fa.tr, tr);
      bumpCount(fa.bn, bn);
      bumpCount(fa.en, en);

      metaPairs.push(fId, gId);
    }
    ayahWordMeta.push(metaPairs);
  }
}

const lemmaDict = lemmaAcc.map((la) => [
  la.cleanLemma,
  la.displayLemma,
  la.rootId,
  topKey(la.unprefixedTr) || topKey(la.tr),
  topKey(la.unprefixedBn) || topKey(la.bn),
  topKey(la.unprefixedEn) || topKey(la.en),
]);

const formDict = formAcc.map((fa) => [
  fa.cleanWord,
  topKey(fa.dispCounts),
  fa.lemmaId,
  topKey(fa.tr),
  topKey(fa.bn),
  topKey(fa.en),
]);

const payload = {
  v: 2,
  a: ayahs,
  r: rootDict,
  g: grammarDict,
  l: lemmaDict,
  f: formDict,
  m: ayahWordMeta,
};

fs.mkdirSync(path.dirname(outPath), { recursive: true });
const rawJson = JSON.stringify(payload);
fs.writeFileSync(outPath, rawJson, "utf8");
const gz = zlib.gzipSync(Buffer.from(rawJson, "utf8"));

console.log(
  JSON.stringify({
    outPath,
    version: payload.v,
    ayahs: ayahs.length,
    totalWords: wordIdx,
    roots: rootDict.length,
    lemmas: lemmaDict.length,
    forms: formDict.length,
    grammars: grammarDict.length,
    rawBytes: Buffer.byteLength(rawJson, "utf8"),
    gzipBytes: gz.length,
  })
);
