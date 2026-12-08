import type { SiteLanguage } from "../../shared/types";
import { toBengaliDigits } from "../../shared/transliteration";

const BN_DIGIT_MAP: Record<string, string> = {
  "০": "0",
  "১": "1",
  "২": "2",
  "৩": "3",
  "৪": "4",
  "৫": "5",
  "৬": "6",
  "৭": "7",
  "৮": "8",
  "৯": "9",
};

export function toAsciiDigits(input: string): string {
  return input.replace(/[০-৯]/g, (d) => BN_DIGIT_MAP[d] ?? d);
}

export function localizeDigits(value: string | number, lang: SiteLanguage): string {
  const raw = String(value);
  return lang === "en" ? toAsciiDigits(raw) : toBengaliDigits(raw);
}
