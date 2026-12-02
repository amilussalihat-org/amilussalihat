const VOWEL_START = {
  "ā": "আ", "ī": "ঈ", "ū": "ঊ", aa: "আ", ee: "ঈ", oo: "ঊ",
  ai: "আই", ay: "আই", au: "আউ", aw: "আও", a: "আ", i: "ই", u: "উ", e: "এ", o: "ও",
};
const VOWEL_SIGN = {
  "ā": "া", "ī": "ী", "ū": "ূ", aa: "া", ee: "ী", oo: "ূ",
  ai: "াই", ay: "াই", au: "াউ", aw: "াও", a: "া", i: "ি", u: "ু", e: "ে", o: "ো",
};
const CONSONANTS = [
  ["sh", "শ"], ["kh", "খ"], ["gh", "গ"], ["th", "ছ"], ["dh", "য"], ["zh", "য"],
  ["ch", "চ"], ["ph", "ফ"], ["bh", "ভ"], ["b", "ব"], ["t", "ত"], ["ṭ", "ত"],
  ["j", "জ"], ["ḥ", "হ"], ["h", "হ"], ["d", "দ"], ["ḍ", "দ"], ["r", "র"],
  ["z", "য"], ["ẓ", "য"], ["s", "স"], ["ṣ", "স"], ["f", "ফ"], ["q", "ক"],
  ["k", "ক"], ["l", "ল"], ["m", "ম"], ["n", "ন"], ["w", "ওয়"], ["y", "ইয়"],
  ["p", "প"], ["v", "ভ"], ["g", "গ"], ["c", "ক"],
];
const SUN_LETTERS = new Set(["t", "ṭ", "th", "d", "ḍ", "dh", "r", "z", "ẓ", "s", "ṣ", "sh", "n", "l"]);

function isVowelChar(ch) {
  return "aiueoāīū".includes(ch);
}

function convertWord(word) {
  let out = "";
  let i = 0;
  while (i < word.length) {
    const ch = word[i];
    if (/[\u0980-\u09FF]/.test(ch)) { out += ch; i++; continue; }
    if (ch === "-") { out += "-"; i++; continue; }
    if (ch === "'" || ch === "’") { i++; continue; }
    const twoVowel = word.slice(i, i + 2);
    const prevIsConsonant = out.length > 0 && /[\u0995-\u09B9\u09DC-\u09DF\u09CE]/.test(out[out.length - 1]);
    if (VOWEL_SIGN[twoVowel]) {
      out += prevIsConsonant ? VOWEL_SIGN[twoVowel] : VOWEL_START[twoVowel];
      i += 2;
      continue;
    }
    if (VOWEL_SIGN[ch]) {
      out += prevIsConsonant ? VOWEL_SIGN[ch] : VOWEL_START[ch];
      i++;
      continue;
    }
    let matchedCons;
    for (const pair of CONSONANTS) {
      if (word.startsWith(pair[0], i)) { matchedCons = pair; break; }
    }
    if (matchedCons) {
      const [lat, bn] = matchedCons;
      const nextSlice = word.slice(i + lat.length);
      if (lat.length === 1 && nextSlice.startsWith(lat) && !["w", "y"].includes(lat)) {
        out += `${bn}্${bn}`;
        i += lat.length * 2;
        continue;
      }
      if (lat === "y" && nextSlice.startsWith("y")) { out += "ইয়্য"; i += 2; continue; }
      if (lat === "w" && nextSlice.startsWith("w")) { out += "ওউ"; i += 2; continue; }
      if (lat === "w") {
        const afterW = word[i + 1] ?? "";
        if (i === 0 || word[i - 1] === "-") out += isVowelChar(afterW) ? "ওয়" : "ও";
        else if (isVowelChar(afterW)) out += "ওয়";
        else out += "ও";
        i += 1;
        continue;
      }
      if (lat === "y") {
        const afterY = word[i + 1] ?? "";
        if (i === 0 || word[i - 1] === "-") out += isVowelChar(afterY) ? "ইয়" : "ই";
        else if (isVowelChar(afterY)) out += "য়";
        else out += "ই";
        i += 1;
        continue;
      }
      out += bn;
      i += lat.length;
      continue;
    }
    if (/[.,;:!?()]/.test(ch)) out += ch;
    i++;
  }
  return out;
}

export function toBnPronunciation(input) {
  if (!input) return "";
  return input
    .trim()
    .split(/\s+/)
    .map((raw) => {
      let token = raw
        .toLowerCase()
        .replace(/[`’‘]/g, "'")
        .replace(/ʿ/g, "'")
        .replace(/ʾ/g, "'")
        .replace(/ĥ/g, "h")
        .replace(/ġ/g, "gh")
        .replace(/ḫ/g, "kh")
        .replace(/š/g, "sh")
        .replace(/ž/g, "z")
        .replace(/ṯ/g, "th")
        .replace(/ḏ/g, "dh")
        .replace(/īy/g, "iyy")
        .replace(/ūw/g, "uww");
      if (token.startsWith("l-")) {
        const rest = token.slice(2);
        if (rest.startsWith("lah")) {
          token = `ল্লা${rest.slice(2)}`;
        } else {
          const matchedSun = Array.from(SUN_LETTERS).find((s) => rest.startsWith(s));
          if (matchedSun && !rest.startsWith("l")) {
            token = `${matchedSun}-${rest}`;
          }
        }
      } else if (token.startsWith("al-lah")) {
        token = `আল্লা${token.slice(5)}`;
      }
      token = token.replace(/^iyy/, "য়্য").replace(/-iyy/g, "-য়্য");
      return convertWord(token).replace(/^য়্য/, "ইয়্য").replace(/-য়্য/g, "-ইয়্য");
    })
    .filter(Boolean)
    .join(" ");
}

export function stripHtml(html) {
  if (!html) return "";
  return html
    .replace(/<sup\b[^>]*>[\s\S]*?<\/sup>/gi, "")
    .replace(/<sup\b[^>]*>[^<]*$/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\s*\[[০-৯0-9]+\]/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

export function sqlStr(val) {
  return `'${String(val ?? "").replace(/'/g, "''")}'`;
}
