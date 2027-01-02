export type SiteLanguage = "bn" | "en";
export type SiteTheme = "light" | "dark";
export type RevelationPlace = "makkah" | "madinah";
export type MemberRole = "member" | "author" | "admin";
export type MembershipTier = "free" | "supporter" | "patron";
export type MembershipStatus = "active" | "pending" | "cancelled" | "suspended";

export type FundCategory =
  | "education"
  | "welfare"
  | "dawah"
  | "zakat"
  | "emergency"
  | "general";
export type ActivityPillar = "education" | "service" | "dawah";
export type ActivityStatus = "ongoing" | "upcoming" | "completed";
export type DonationFrequency = "one_time" | "daily" | "monthly";
export type PaymentMethod = "bkash" | "nagad" | "rocket" | "bangla_qr" | "bank" | "pledge";
export type PaymentStatus = "pending" | "verified" | "rejected";
export type VolunteerRole =
  | "field_relief"
  | "quran_teaching"
  | "dawah_media"
  | "tech_admin"
  | "medical";
export type VolunteerStatus = "pending" | "approved" | "active";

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

export interface TranslationSource {
  slug: string;
  external_resource_id?: number | null;
  language: "bn" | "en";
  name_bn: string;
  name_en: string;
  author_bn: string;
  author_en: string;
  is_default: number;
  is_active: number;
  sort_order: number;
}

export interface AyahTranslation {
  source_slug: string;
  language: "bn" | "en";
  name_bn: string;
  name_en: string;
  author_bn: string;
  author_en: string;
  translation_text: string;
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
  translations?: AyahTranslation[];
}

export interface Article {
  id: number;
  slug: string;
  title: string;
  title_bn: string;
  excerpt: string;
  content: string;
  category: string;
  categories?: string[];
  tags?: string[];
  cover_image: string;
  video_url?: string;
  author_name: string;
  author_member_id?: number | null;
  reading_time_minutes: number;
  is_published: number;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CustomPage {
  id: number;
  slug: string;
  title_bn: string;
  title_en: string;
  content_bn: string;
  content_en: string;
  meta_description_bn: string;
  meta_description_en: string;
  is_published: number;
  show_in_header: number;
  show_in_footer: number;
  sort_order: number;
  author_member_id?: number | null;
  created_at: string;
  updated_at: string;
}

export type CustomPageNavItem = Pick<
  CustomPage,
  "id" | "slug" | "title_bn" | "title_en" | "show_in_header" | "show_in_footer" | "sort_order"
>;

export interface AuthorDirectoryEntry {
  author_member_id: number | null;
  author_name: string;
  bio: string;
  avatar_url: string;
  article_count: number;
  latest_published_at: string;
}

export interface ArticleComment {
  id: number;
  article_id: number;
  author_name: string;
  member_id: number | null;
  body: string;
  status: "approved" | "pending" | "hidden";
  created_at: string;
}

export interface CommentMathChallenge {
  a: number;
  b: number;
  token: string;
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

export interface UserPersonalSettings {
  theme?: SiteTheme;
  lang?: SiteLanguage;
  reciterId?: string;
  readingPrefs?: Partial<ReadingPreferences>;
  updated_at?: string;
}

export interface AuthProvidersStatus {
  googleEnabled: boolean;
  emailResetEnabled: boolean;
  emailProvider: "resend" | "brevo" | "none";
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
  personal_settings?: UserPersonalSettings;
  auth_provider?: "email" | "google" | string;
  avatar_url?: string;
  email_verified?: number;
  has_password?: boolean;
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

export interface DonationFund {
  id: number;
  slug: string;
  title_bn: string;
  title_en: string;
  description_bn: string;
  description_en: string;
  quran_ref: string;
  quran_ayah_ar: string;
  quran_ayah_bn: string;
  category: FundCategory;
  target_amount: number;
  raised_amount: number;
  suggested_amounts: string;
  is_featured: number;
  is_active: number;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
}

export interface SocialActivity {
  id: number;
  slug: string;
  title_bn: string;
  title_en: string;
  pillar: ActivityPillar;
  summary_bn: string;
  details_bn: string;
  quran_ref: string;
  quran_verse_bn: string;
  beneficiary_count: number;
  location_bn: string;
  status: ActivityStatus;
  fund_slug: string;
  is_featured: number;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
}

export interface DonationRecord {
  id: number;
  receipt_no: string;
  fund_id: number;
  fund_slug: string;
  fund_title: string;
  donor_name: string;
  donor_contact: string;
  donor_email: string;
  donor_phone: string;
  amount: number;
  currency: string;
  frequency: DonationFrequency;
  payment_method: PaymentMethod;
  transaction_ref: string;
  payment_status: PaymentStatus;
  note: string;
  member_id: number | null;
  created_at: string;
  updated_at: string;
}

export type { SocialLinksSettings } from "./site-settings";

export interface ArticleTaxonomy {
  id?: number;
  kind: "category" | "tag";
  name: string;
  created_at?: string;
}

export interface VolunteerApplication {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  district: string;
  skills: string;
  role_interest: VolunteerRole;
  availability: string;
  motivation: string;
  status: VolunteerStatus;
  created_at: string;
  updated_at: string;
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
  articles: Array<Pick<Article, "id" | "slug" | "title" | "title_bn" | "excerpt" | "category" | "tags" | "published_at">>;
}

export type TafsirSourceKey = "amilus_tafsir" | "ibn_kathir" | "jalalayn";

export interface ReadingPreferences {
  showArabicText?: boolean;
  showWordByWord: boolean;
  showTransliteration: boolean;
  showTransliterationBn: boolean;
  showBengaliTranslation: boolean;
  showEnglishTranslation: boolean;
  showWordMeaningBn: boolean;
  showWordMeaningEn: boolean;
  showTafsir: boolean;
  selectedTafsirSources: TafsirSourceKey[];
  selectedBnTranslations: string[];
  selectedEnTranslations: string[];
  arabicFontScale: number;
  transliterationFontScale: number;
  translationFontScale: number;
  tafsirFontScale: number;
  readingMode: "verse-by-verse" | "mushaf-clean";
}

export type NotificationKind = "post" | "ayah";
export type NotificationAction = "new" | "edit" | "activity";

export interface SiteNotificationItem {
  id: string;
  kind: NotificationKind;
  action: NotificationAction;
  title_bn: string;
  title_en: string;
  subtitle_bn: string;
  subtitle_en: string;
  excerpt_bn: string;
  excerpt_en: string;
  url: string;
  timestamp: string;
}

export interface NotificationsFeedResponse {
  items: SiteNotificationItem[];
  counts: {
    all: number;
    posts: number;
    ayahs: number;
  };
  syncedAt: string;
}
