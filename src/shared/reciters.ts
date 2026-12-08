export interface QuranReciterOption {
  id: string;
  qdcReciterId: number;
  nameBn: string;
  nameEn: string;
}

export const QURAN_RECITERS: readonly QuranReciterOption[] = [
  {
    id: "Alafasy_128kbps",
    qdcReciterId: 7,
    nameBn: "মিশারী রাশিদ আল-আফাসী",
    nameEn: "Mishary Rashid Alafasy",
  },
  {
    id: "Husary_128kbps",
    qdcReciterId: 6,
    nameBn: "মাহমুদ খলিল আল-হুসারী",
    nameEn: "Mahmoud Khalil Al-Husary",
  },
  {
    id: "Abdul_Basit_Murattal_192kbps",
    qdcReciterId: 2,
    nameBn: "আবদুল বাসিত (মুরাত্তাল)",
    nameEn: "Abdul Basit (Murattal)",
  },
] as const;

export const DEFAULT_RECITER_ID = "Alafasy_128kbps";
