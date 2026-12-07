import { toBengaliDigits } from "../../shared/transliteration";
import type {
  ActivityPillar,
  FundCategory,
  PaymentMethod,
  PaymentStatus,
  SiteLanguage,
} from "../../shared/types";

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

export function formatNumber(value: number, lang: SiteLanguage = "bn"): string {
  const rounded = Math.max(0, Math.round(value));
  if (lang === "en") {
    return new Intl.NumberFormat("en-US").format(rounded);
  }
  const formatted = new Intl.NumberFormat("en-IN").format(rounded);
  return toBengaliDigits(formatted);
}

export function formatBdt(amount: number, lang: SiteLanguage = "bn"): string {
  if (lang === "en") {
    return `BDT ${formatNumber(amount, "en")}`;
  }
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

export const PILLAR_LABELS_EN: Record<ActivityPillar, string> = {
  education: "Quran Education & Research",
  service: "Humanitarian & Social Welfare",
  dawah: "Da'wah & Ethical Society",
};

export function getPillarLabel(pillar: ActivityPillar, lang: SiteLanguage = "bn"): string {
  return (lang === "en" ? PILLAR_LABELS_EN[pillar] : PILLAR_LABELS[pillar]) ?? pillar;
}

export const FUND_CATEGORY_LABELS: Record<FundCategory, string> = {
  education: "কুরআন শিক্ষা",
  welfare: "সমাজকল্যাণ",
  dawah: "দাওয়াহ",
  zakat: "যাকাত",
  emergency: "জরুরি ত্রাণ",
  general: "সাধারণ তহবিল",
};

export const FUND_CATEGORY_LABELS_EN: Record<FundCategory, string> = {
  education: "Quran Education",
  welfare: "Social Welfare",
  dawah: "Da'wah",
  zakat: "Zakat",
  emergency: "Emergency Relief",
  general: "General Fund",
};

export function getFundCategoryLabel(cat: FundCategory, lang: SiteLanguage = "bn"): string {
  return (lang === "en" ? FUND_CATEGORY_LABELS_EN[cat] : FUND_CATEGORY_LABELS[cat]) ?? cat;
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  bkash: "বিকাশ (bKash)",
  nagad: "নগদ (Nagad)",
  rocket: "রকেট (Rocket)",
  bangla_qr: "Bangla QR (বাংলা QR)",
  bank: "ব্যাংক ট্রান্সফার",
  pledge: "অনুদান অঙ্গীকার",
};

export const PAYMENT_METHOD_LABELS_EN: Record<PaymentMethod, string> = {
  bkash: "bKash",
  nagad: "Nagad",
  rocket: "Rocket",
  bangla_qr: "Bangla QR",
  bank: "Bank Transfer",
  pledge: "Donation Pledge",
};

export function getPaymentMethodLabel(
  method: PaymentMethod,
  lang: SiteLanguage = "bn"
): string {
  return (lang === "en" ? PAYMENT_METHOD_LABELS_EN[method] : PAYMENT_METHOD_LABELS[method]) ?? method;
}

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  pending: "যাচাই অপেক্ষমাণ",
  verified: "গৃহীত ও যাচাইকৃত",
  rejected: "বাতিল",
};

export const PAYMENT_STATUS_LABELS_EN: Record<PaymentStatus, string> = {
  pending: "Pending Verification",
  verified: "Verified & Received",
  rejected: "Rejected",
};

export function getPaymentStatusLabel(
  status: PaymentStatus,
  lang: SiteLanguage = "bn"
): string {
  return (lang === "en" ? PAYMENT_STATUS_LABELS_EN[status] : PAYMENT_STATUS_LABELS[status]) ?? status;
}
