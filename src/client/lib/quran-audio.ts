export interface QuranReciterOption {
  id: string;
  nameBn: string;
  nameEn: string;
}

export const QURAN_RECITERS: readonly QuranReciterOption[] = [
  {
    id: "Alafasy_128kbps",
    nameBn: "মিশারী রাশিদ আল-আফাসী",
    nameEn: "Mishary Rashid Alafasy",
  },
  {
    id: "Husary_128kbps",
    nameBn: "মাহমুদ খলিল আল-হুসারী",
    nameEn: "Mahmoud Khalil Al-Husary",
  },
  {
    id: "Abdul_Basit_Murattal_192kbps",
    nameBn: "আবদুল বাসিত (মুরাত্তাল)",
    nameEn: "Abdul Basit (Murattal)",
  },
] as const;

export const DEFAULT_RECITER_ID = "Alafasy_128kbps";

/**
 * Builds deterministic primary and fallback Ayah recitation MP3 URLs
 * without requiring extra D1 reads (zero database cost).
 */
export function buildAyahAudioUrls(
  surahNumber: number,
  ayahNumber: number,
  reciterId: string = DEFAULT_RECITER_ID
): string[] {
  const s = Math.min(114, Math.max(1, Math.trunc(surahNumber)));
  const a = Math.max(1, Math.trunc(ayahNumber));
  const sStr = String(s).padStart(3, "0");
  const aStr = String(a).padStart(3, "0");
  const validReciter = QURAN_RECITERS.some((r) => r.id === reciterId)
    ? reciterId
    : DEFAULT_RECITER_ID;

  const primary = `https://everyayah.com/data/${validReciter}/${sStr}${aStr}.mp3`;
  const secondary =
    validReciter === "Alafasy_128kbps"
      ? `https://verses.quran.com/Alafasy/mp3/${sStr}${aStr}.mp3`
      : `https://everyayah.com/data/Alafasy_128kbps/${sStr}${aStr}.mp3`;

  return [primary, secondary];
}
