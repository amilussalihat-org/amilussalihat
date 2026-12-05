import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

/**
 * Normalizes Arabic text by removing diacritics and normalizing alef/ya/ta-marbuta
 * so exact word & root lookup matches reliably across Uthmani spellings.
 */
function cleanArabic(text) {
  return String(text || "")
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED]/g, "")
    .replace(/[ٱإأآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[\s\-\.,/]/g, "")
    .trim();
}

const DEFAULT_REF_DIR =
  "C:/Users/mdkho/.gemini/antigravity/brain/257b7c95-a328-4622-908d-eb95e69b45ee/scratch/ref-quran-explore/public/data/quran";

const refDir = process.argv[2] || DEFAULT_REF_DIR;
const surahsDir = path.join(refDir, "surahs");
const lexiconPath = path.join(refDir, "lexicon.json");
const outPath = path.resolve(process.cwd(), "public/data/quran-concordance.json");

if (!fs.existsSync(surahsDir) || !fs.existsSync(lexiconPath)) {
  console.error(`Reference dataset not found at: ${refDir}`);
  process.exit(1);
}

const lexicon = JSON.parse(fs.readFileSync(lexiconPath, "utf8"));
const lexByRoot = new Map();
for (const entry of lexicon) {
  lexByRoot.set(cleanArabic(entry.root), entry);
}

const rootDict = [];
const rootToId = new Map();
function getRootId(cleanRoot) {
  if (!cleanRoot) return -1;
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

const files = fs
  .readdirSync(surahsDir)
  .filter((f) => /^\d+\.json$/.test(f))
  .sort((a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10));

const ayahs = [];
const ayahWordMeta = [];
const wordOcc = Object.create(null);
const rootOcc = Object.create(null);

let totalWords = 0;
for (const f of files) {
  const surahData = JSON.parse(fs.readFileSync(path.join(surahsDir, f), "utf8"));
  const surahNum = surahData.surah_id || Number.parseInt(f, 10);
  for (const ayah of surahData.ayahs || []) {
    const aIdx = ayahs.length;
    const wArr = (ayah.words || []).filter(
      (w) => w.text_uthmani && !/^[\u06DD۝0-9\u0660-\u0669]+$/.test(w.text_uthmani.trim())
    );
    const arabicVerse = ayah.text_uthmani || wArr.map((w) => w.text_uthmani).join(" ");
    ayahs.push([surahNum, ayah.ayah, arabicVerse]);

    const metaPairs = [];
    for (let i = 0; i < wArr.length; i++) {
      const w = wArr[i];
      const pos = w.position || i + 1;
      const cw = cleanArabic(w.text_uthmani);
      const cr = cleanArabic(w.root || "");
      const rId = getRootId(cr);
      const gId = getGrammarId(w.grammar_bn || "");
      const code = aIdx * 1000 + pos;

      if (!wordOcc[cw]) wordOcc[cw] = [];
      wordOcc[cw].push(code);

      if (rId >= 0) {
        if (!rootOcc[rId]) rootOcc[rId] = [];
        rootOcc[rId].push(code);
      }

      metaPairs.push(rId, gId);
      totalWords += 1;
    }
    ayahWordMeta.push(metaPairs);
  }
}

const payload = {
  v: 1,
  a: ayahs,
  r: rootDict,
  g: grammarDict,
  m: ayahWordMeta,
  wo: wordOcc,
  ro: rootOcc,
};

fs.mkdirSync(path.dirname(outPath), { recursive: true });
const rawJson = JSON.stringify(payload);
fs.writeFileSync(outPath, rawJson, "utf8");
const gz = zlib.gzipSync(Buffer.from(rawJson, "utf8"));

console.log(
  JSON.stringify({
    outPath,
    ayahs: ayahs.length,
    totalWords,
    roots: rootDict.length,
    grammars: grammarDict.length,
    uniqueWords: Object.keys(wordOcc).length,
    rawBytes: Buffer.byteLength(rawJson, "utf8"),
    gzipBytes: gz.length,
  })
);
