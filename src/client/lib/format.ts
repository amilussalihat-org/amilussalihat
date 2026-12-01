import { toBengaliDigits } from "../../shared/transliteration";
import type { ActivityPillar, FundCategory, PaymentMethod, PaymentStatus } from "../../shared/types";

export { toBengaliDigits };

const BENGALI_TO_ASCII: Record<string, string> = {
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

export function formatBdt(amount: number): string {
  const formatted = new Intl.NumberFormat("en-IN").format(Math.max(0, Math.round(amount)));
  return `৳ ${toBengaliDigits(formatted)}`;
}

/**
 * Converts Quran verse citations like "2:261", "9:60", or "76:8-9" to a Surah Reader route.
 */
export function toQuranVersePath(quranRef: string): string {
  const ascii = quranRef.replace(/[০-৯]/g, (ch) => BENGALI_TO_ASCII[ch] ?? ch);
  const match = ascii.match(/(\d{1,3})\s*:\s*(\d{1,3})/);
  if (!match) return "/quran";
  return `/surah/${match[1]}?ayah=${match[2]}`;
}

export const PILLAR_LABELS: Record<ActivityPillar, string> = {
  education: "কুরআন শিক্ষা ও গবেষণা",
  service: "মানবকল্যাণ ও সমাজসেবা",
  dawah: "দাওয়াহ ও নৈতিক সমাজ গঠন",
};

export const FUND_CATEGORY_LABELS: Record<FundCategory, string> = {
  education: "কুরআন শিক্ষা",
  welfare: "সমাজকল্যাণ",
  dawah: "দাওয়াহ",
  zakat: "যাকাত",
  emergency: "জরুরি ত্রাণ",
  general: "সাধারণ তহবিল",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  bkash: "বিকাশ (bKash)",
  nagad: "নগদ (Nagad)",
  rocket: "রকেট (Rocket)",
  bank: "ব্যাংক ট্রান্সফার",
  pledge: "অনুদান অঙ্গীকার",
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  pending: "যাচাই অপেক্ষমাণ",
  verified: "গৃহীত ও যাচাইকৃত",
  rejected: "বাতিল",
};
