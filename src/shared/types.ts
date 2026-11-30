export type RevelationPlace = "makkah" | "madinah";
export type MemberRole = "member" | "admin";
export type MembershipTier = "free" | "supporter" | "patron";
export type MembershipStatus = "active" | "pending" | "cancelled" | "suspended";

export interface Surah {
  id: number;
  surah_number: number;
  name_arabic: string;
  name_simple: string;
  name_english: string;
  name_bengali: string;
  revelation_place: RevelationPlace;
  revelation_order: number;
  bismillah_pre: number;
  ayah_count: number;
  summary_bn: string;
  summary_en: string;
  updated_at?: string;
}

export interface AyahWord {
  id: number;
  ayah_id: number;
  surah_number: number;
  ayah_number: number;
  word_position: number;
  arabic_word: string;
  transliteration: string;
  transliteration_bn: string;
  meaning_bn: string;
  meaning_en: string;
  audio_url: string;
  updated_at?: string;
}

export interface Ayah {
  id: number;
  surah_number: number;
  ayah_number: number;
  verse_key: string;
  juz_number: number;
  page_number: number;
  arabic_text: string;
  transliteration: string;
  transliteration_bn: string;
  translation_bn: string;
  translation_en: string;
  tafsir_note_bn: string;
  tafsir_note_en: string;
  updated_at?: string;
  words?: AyahWord[];
}

export interface Article {
  id: number;
  slug: string;
  title: string;
  title_bn: string;
  excerpt: string;
  content: string;
  category: string;
  cover_image: string;
  author_name: string;
  reading_time_minutes: number;
  is_published: number;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Subscriber {
  id: number;
  email: string;
  name: string;
  preferred_language: "bn" | "en" | "both";
  status: "active" | "unsubscribed";
  source: string;
  created_at: string;
  updated_at: string;
}

export interface MemberProfile {
  id: number | null;
  email: string;
  full_name: string;
  role: MemberRole;
  membership_tier: MembershipTier;
  membership_status: MembershipStatus;
  billing_provider?: string | null;
  bio?: string;
  preferred_reading_mode?: string;
  last_login_at?: string | null;
  created_at?: string;
}

export interface MemberBookmark {
  id: number;
  surah_number: number;
  ayah_number: number;
  verse_key: string;
  note: string;
  created_at: string;
}

export interface QuranSearchResult {
  surahs: Surah[];
  ayahs: Array<
    Ayah & {
      surah_name_simple: string;
      surah_name_bengali: string;
      surah_name_arabic: string;
    }
  >;
  articles: Pick<Article, "id" | "slug" | "title" | "title_bn" | "excerpt" | "category" | "published_at">[];
}

export interface ReadingPreferences {
  showWordByWord: boolean;
  showTransliteration: boolean;
  showTransliterationBn: boolean;
  showBengaliTranslation: boolean;
  showEnglishTranslation: boolean;
  showWordMeaningBn: boolean;
  showWordMeaningEn: boolean;
  arabicFontScale: number;
  readingMode: "verse-by-verse" | "mushaf-clean";
}
