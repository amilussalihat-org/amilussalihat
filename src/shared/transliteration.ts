/**
 * Utilities for Quranic transliteration, Bengali phonetic pronunciation (উচ্চারণ),
 * Bengali numerals, and clean text normalization.
 */

const BENGALI_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"] as const;
const ARABIC_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"] as const;
const PERSIAN_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"] as const;

export function toBengaliDigits(value: number | string): string {
  return String(value).replace(/\d/g, (d) => BENGALI_DIGITS[Number(d)] ?? d);
}

export function bengaliDigitsToAscii(value: number | string): string {
  return String(value)
    .replace(/[০-৯]/g, (d) => String(BENGALI_DIGITS.indexOf(d as (typeof BENGALI_DIGITS)[number])))
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d as (typeof ARABIC_DIGITS)[number])))
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d as (typeof PERSIAN_DIGITS)[number])));
}

export function toArabicIndicDigits(value: number | string): string {
  return String(value).replace(/\d/g, (d) => ARABIC_DIGITS[Number(d)] ?? d);
}

export function stripHtmlFootnotes(html: string): string {
  if (!html) return "";
  return html
    .replace(/<sup\b[^>]*>[\s\S]*?<\/sup>/gi, "")
    .replace(/<sup\b[^>]*>[^<]*$/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\s*\[[০-৯0-9]+\]/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

const VOWEL_START: Record<string, string> = {
  "ā": "আ",
  "ī": "ঈ",
  "ū": "ঊ",
  "aa": "আ",
  "ee": "ঈ",
  "oo": "ঊ",
  "ai": "আই",
  "ay": "আই",
  "au": "আউ",
  "aw": "আও",
  "a": "আ",
  "i": "ই",
  "u": "উ",
  "e": "এ",
  "o": "ও",
};

const VOWEL_SIGN: Record<string, string> = {
  "ā": "া",
  "ī": "ী",
  "ū": "ূ",
  "aa": "া",
  "ee": "ী",
  "oo": "ূ",
  "ai": "াই",
  "ay": "াই",
  "au": "াউ",
  "aw": "াও",
  "a": "া",
  "i": "ি",
  "u": "ু",
  "e": "ে",
  "o": "ো",
};

const CONSONANTS: Array<[string, string]> = [
  ["sh", "শ"],
  ["kh", "খ"],
  ["gh", "গ"],
  ["th", "ছ"],
  ["dh", "য"],
  ["zh", "য"],
  ["ch", "চ"],
  ["ph", "ফ"],
  ["bh", "ভ"],
  ["b", "ব"],
  ["t", "ত"],
  ["ṭ", "ত"],
  ["j", "জ"],
  ["ḥ", "হ"],
  ["h", "হ"],
  ["d", "দ"],
  ["ḍ", "দ"],
  ["r", "র"],
  ["z", "য"],
  ["ẓ", "য"],
  ["s", "স"],
  ["ṣ", "স"],
  ["f", "ফ"],
  ["q", "ক"],
  ["k", "ক"],
  ["l", "ল"],
  ["m", "ম"],
  ["n", "ন"],
  ["w", "ওয়"],
  ["y", "ইয়"],
  ["p", "প"],
  ["v", "ভ"],
  ["g", "গ"],
  ["c", "ক"],
];

const SUN_LETTERS = new Set([
  "t",
  "ṭ",
  "th",
  "d",
  "ḍ",
  "dh",
  "r",
  "z",
  "ẓ",
  "s",
  "ṣ",
  "sh",
  "n",
  "l",
]);

function normalizeToken(raw: string): string {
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

  // Handle Quran.com assimilated article prefix `l-<sun>` -> assimilated form when appropriate
  if (token.startsWith("l-")) {
    const rest = token.slice(2);
    if (rest.startsWith("lah")) {
      token = `ল্লা${rest.slice(2)}`; // preserves 'h' -> ল্লাহি / ল্লাহু
    } else {
      const matchedSun = Array.from(SUN_LETTERS).find((s) => rest.startsWith(s));
      if (matchedSun && !rest.startsWith("l")) {
        token = `${matchedSun}-${rest}`;
      }
    }
  } else if (token.startsWith("al-lah")) {
    token = `আল্লা${token.slice(5)}`;
  }

  // Smooth 'iyy' -> 'ইয়্য' instead of 'ইইয়্য'
  token = token.replace(/^iyy/, "য়্য").replace(/-iyy/g, "-য়্য");

  return convertWord(token).replace(/^য়্য/, "ইয়্য").replace(/-য়্য/g, "-ইয়্য");
}

function isVowelChar(ch: string): boolean {
  return "aiueoāīū".includes(ch);
}

function convertWord(word: string): string {
  let out = "";
  let i = 0;

  while (i < word.length) {
    const ch = word[i];

    // Preserve already-converted Bengali characters or hyphens
    if (/[\u0980-\u09FF]/.test(ch)) {
      out += ch;
      i++;
      continue;
    }

    if (ch === "-") {
      out += "-";
      i++;
      continue;
    }

    if (ch === "'" || ch === "’") {
      // Glottal stop / ayn: skip if before consonant, keep vowel start if followed by vowel
      i++;
      continue;
    }

    // Check vowel
    const twoVowel = word.slice(i, i + 2);
    const prevIsConsonant =
      out.length > 0 &&
      /[\u0995-\u09B9\u09DC-\u09DF\u09CE]/.test(out[out.length - 1]);

    if (VOWEL_SIGN[twoVowel]) {
      out += prevIsConsonant ? VOWEL_SIGN[twoVowel] : VOWEL_START[twoVowel];
      i += 2;
      continue;
    }

    if (VOWEL_SIGN[ch]) {
      // Short 'a' on a consonant in Bengali is inherent unless initial or explicit long ā,
      // except at start of word or after another vowel.
      if (ch === "a" && prevIsConsonant) {
        // Check for 'a' at start vs inherent vowel; use 'া' for clarity in Arabic phonetic reading
        // except when followed by consonant cluster with hyphen or 'l-' where 'া' is natural.
        out += "া";
      } else {
        out += prevIsConsonant ? VOWEL_SIGN[ch] : VOWEL_START[ch];
      }
      i++;
      continue;
    }

    // Check consonant (digraphs first)
    let matchedCons: [string, string] | undefined;
    for (const pair of CONSONANTS) {
      if (word.startsWith(pair[0], i)) {
        matchedCons = pair;
        break;
      }
    }

    if (matchedCons) {
      const [lat, bn] = matchedCons;
      // Handle gemination (double consonant, e.g., `yy`, `mm`, `ll`, `nn`, `rr`, `bb`, `dd`)
      const nextSlice = word.slice(i + lat.length);
      if (lat.length === 1 && nextSlice.startsWith(lat) && !["w", "y"].includes(lat)) {
        out += `${bn}্${bn}`;
        i += lat.length * 2;
        continue;
      }
      if (lat === "y" && nextSlice.startsWith("y")) {
        out += "ইয়্য";
        i += 2;
        continue;
      }
      if (lat === "w" && nextSlice.startsWith("w")) {
        out += "ওউ";
        i += 2;
        continue;
      }

      // Special case: word-initial `wa-` or `w` before vowel
      if (lat === "w") {
        const afterW = word[i + 1] ?? "";
        if (i === 0 || word[i - 1] === "-") {
          out += isVowelChar(afterW) ? "ওয়" : "ও";
        } else if (isVowelChar(afterW)) {
          out += "ওয়";
        } else {
          out += "ও";
        }
        i += 1;
        continue;
      }

      if (lat === "y") {
        const afterY = word[i + 1] ?? "";
        if (i === 0 || word[i - 1] === "-") {
          out += isVowelChar(afterY) ? "ইয়" : "ই";
        } else if (isVowelChar(afterY)) {
          out += "য়";
        } else {
          out += "ই";
        }
        i += 1;
        continue;
      }

      out += bn;
      i += lat.length;
      continue;
    }

    // Fallback: keep punctuation if meaningful, otherwise skip
    if (/[.,;:!?()]/.test(ch)) {
      out += ch;
    }
    i++;
  }

  return out;
}

/**
 * Converts standard Quranic Latin transliteration (from Quran.com) into
 * readable Bengali phonetic pronunciation (উচ্চারণ).
 */
export function latinToBengaliPronunciation(input: string): string {
  if (!input) return "";
  return input
    .trim()
    .split(/\s+/)
    .map((part) => normalizeToken(part))
    .filter(Boolean)
    .join(" ");
}
