import type { PageId } from "./page-copy";

export type PageCopyEntryKind = "button" | "text" | "input";

export interface PageCopyCatalogEntry {
  key: string;
  kind: PageCopyEntryKind;
  bn: string;
  en: string;
}

export interface PageCopyCatalogSection {
  id: PageId;
  titleBn: string;
  titleEn: string;
  descBn: string;
  descEn: string;
  entries: PageCopyCatalogEntry[];
}

export const PAGE_COPY_CATALOG: PageCopyCatalogSection[] = [
  {
    "id": "home",
    "titleBn": "হোম পেইজ",
    "titleEn": "Home Page",
    "descBn": "হোম পেইজের হিরো, দ্রুত অনুদান ফর্ম, ৩টি স্তম্ভ, কার্যক্রম ও তহবিল শিরোনাম, সাদাকা ক্যালকুলেটর এবং বাটনসমূহ",
    "descEn": "Home hero, quick donation form, core pillars, section headings, Sadaqah calculator, and CTA buttons",
    "entries": [
      {
        "key": "অনুগ্রহ করে একটি অনুদান তহবিল নির্বাচন করুন।",
        "kind": "text",
        "bn": "অনুগ্রহ করে একটি অনুদান তহবিল নির্বাচন করুন।",
        "en": "Please select a donation fund."
      },
      {
        "key": "অনুগ্রহ করে সঠিক মোবাইল নম্বর বা ইমেইল ঠিকানা দিন।",
        "kind": "text",
        "bn": "অনুগ্রহ করে সঠিক মোবাইল নম্বর বা ইমেইল ঠিকানা দিন।",
        "en": "Please enter a valid mobile number or email address."
      },
      {
        "key": "সর্বনিম্ন অনুদান ৳১০ বা তার বেশি দিন।",
        "kind": "text",
        "bn": "সর্বনিম্ন অনুদান ৳১০ বা তার বেশি দিন।",
        "en": "Minimum donation amount is BDT 10."
      },
      {
        "key": "বাংলা QR স্ক্যান ও পেমেন্ট শেষে অনুগ্রহ করে সঠিক ট্রানজেকশন আইডি (Transaction ID) দিন।",
        "kind": "text",
        "bn": "বাংলা QR স্ক্যান ও পেমেন্ট শেষে অনুগ্রহ করে সঠিক ট্রানজেকশন আইডি (Transaction ID) দিন।",
        "en": "Please enter the valid Transaction ID after completing your Bangla QR payment."
      },
      {
        "key": "অনুদান নথিভুক্ত করা যায়নি।",
        "kind": "text",
        "bn": "অনুদান নথিভুক্ত করা যায়নি।",
        "en": "Could not record donation."
      },
      {
        "key": "সূরা আন-নাহল ১৬:৯০ • ন্যায়বিচার, অনুগ্রহ ও কুরআনিক সমাজ বিনির্মাণ",
        "kind": "text",
        "bn": "সূরা আন-নাহল ১৬:৯০ • ন্যায়বিচার, অনুগ্রহ ও কুরআনিক সমাজ বিনির্মাণ",
        "en": "Surah An-Nahl 16:90 • Justice, Excellence & Quranic Society Building"
      },
      {
        "key": "আমিলুস সালিহাত — কুরআনের আলোকে সমাজ গঠন ও মানবসেবা",
        "kind": "text",
        "bn": "আমিলুস সালিহাত — কুরআনের আলোকে সমাজ গঠন ও মানবসেবা",
        "en": "Amilus Salihat — Building a Society Guided by the Quran & Compassion"
      },
      {
        "key": "কুরআনুল কারীমের শব্দে শব্দে শিক্ষা ও তাদাব্বুরের মাধ্যমে কুরআন-ভিত্তিক নৈতিক সমাজ গঠনের তাগিদ এবং এতিম, অভাবগ্রস্ত, শিক্ষা ও দুর্যোগ মোকাবিলায় কুরআনের নির্দেশিত খাতে সামাজিক কার্যক্রম পরিচালনার অলাভজনক ডিজিটাল প্ল্যাটফর্ম।",
        "kind": "text",
        "bn": "কুরআনুল কারীমের শব্দে শব্দে শিক্ষা ও তাদাব্বুরের মাধ্যমে কুরআন-ভিত্তিক নৈতিক সমাজ গঠনের তাগিদ এবং এতিম, অভাবগ্রস্ত, শিক্ষা ও দুর্যোগ মোকাবিলায় কুরআনের নির্দেশিত খাতে সামাজিক কার্যক্রম পরিচালনার অলাভজনক ডিজিটাল প্ল্যাটফর্ম।",
        "en": "A non-profit digital platform advancing word-by-word Quran study, Tadabbur, and humanitarian welfare for orphans, education, and disaster relief in strict alignment with Quranic guidance."
      },
      {
        "key": "hero_btn_donate",
        "kind": "button",
        "bn": "এখনই দান করুন",
        "en": "Donate Now"
      },
      {
        "key": "কুরআন অধ্যয়ন (১১৪ সূরা)",
        "kind": "button",
        "bn": "কুরআন অধ্যয়ন (১১৪ সূরা)",
        "en": "Study Al-Quran (114 Surahs)"
      },
      {
        "key": "সামাজিক কার্যক্রমসমূহ",
        "kind": "button",
        "bn": "সামাজিক কার্যক্রমসমূহ",
        "en": "Social Activities"
      },
      {
        "key": "আপনার অনুদান প্রদান করুন (দ্রুত অনুদান ফর্ম)",
        "kind": "text",
        "bn": "আপনার অনুদান প্রদান করুন (দ্রুত অনুদান ফর্ম)",
        "en": "Make Your Contribution (Quick Donation)"
      },
      {
        "key": "মোট সংগৃহীত তহবিল:",
        "kind": "text",
        "bn": "মোট সংগৃহীত তহবিল:",
        "en": "Total Funds Raised:"
      },
      {
        "key": "তহবিল নির্বাচন করুন *",
        "kind": "input",
        "bn": "তহবিল নির্বাচন করুন *",
        "en": "Select Fund *"
      },
      {
        "key": "মোবাইল বা ইমেইল *",
        "kind": "input",
        "bn": "মোবাইল বা ইমেইল *",
        "en": "Mobile or Email *"
      },
      {
        "key": "পরিমাণ (৳) *",
        "kind": "input",
        "bn": "পরিমাণ (৳) *",
        "en": "Amount (BDT) *"
      },
      {
        "key": "মাধ্যম",
        "kind": "input",
        "bn": "মাধ্যম",
        "en": "Method"
      },
      {
        "key": "Bangla QR (বাংলা QR)",
        "kind": "text",
        "bn": "Bangla QR (বাংলা QR)",
        "en": "Bangla QR"
      },
      {
        "key": "অঙ্গীকার",
        "kind": "text",
        "bn": "অঙ্গীকার",
        "en": "Pledge"
      },
      {
        "key": "সংরক্ষণ...",
        "kind": "button",
        "bn": "সংরক্ষণ...",
        "en": "Saving..."
      },
      {
        "key": "quick_donate_confirm",
        "kind": "text",
        "bn": "অনুদান নিশ্চিত করুন",
        "en": "Confirm Donation"
      },
      {
        "key": "quick_donate_submit",
        "kind": "button",
        "bn": "দান করুন",
        "en": "Donate"
      },
      {
        "key": "দ্রুত পরিমাণ:",
        "kind": "button",
        "bn": "দ্রুত পরিমাণ:",
        "en": "Quick amounts:"
      },
      {
        "key": "রশিদ খুঁজুন বা বিস্তারিত ফর্ম দেখুন →",
        "kind": "button",
        "bn": "রশিদ খুঁজুন বা বিস্তারিত ফর্ম দেখুন →",
        "en": "Lookup receipt or open full donation form →"
      },
      {
        "key": "জাযাকাল্লাহু খাইরান! রশিদ",
        "kind": "text",
        "bn": "জাযাকাল্লাহু খাইরান! রশিদ",
        "en": "JazakAllahu Khayran! Receipt"
      },
      {
        "key": "নথিভুক্ত হয়েছে।",
        "kind": "button",
        "bn": "নথিভুক্ত হয়েছে।",
        "en": "has been recorded."
      },
      {
        "key": "রশিদ ও ইতিহাস দেখুন",
        "kind": "button",
        "bn": "রশিদ ও ইতিহাস দেখুন",
        "en": "View Receipt & History"
      },
      {
        "key": "কুরআনের আলোকে, উম্মাহর কল্যাণে",
        "kind": "text",
        "bn": "কুরআনের আলোকে, উম্মাহর কল্যাণে",
        "en": "Guided by the Quran, Serving Humanity"
      },
      {
        "key": "ঈমান ও আমলে সালেহের সমন্বয়ে কুরআন-ভিত্তিক আদর্শ সমাজ গঠনে আমাদের তিনটি মৌলিক কর্মক্ষেত্র",
        "kind": "text",
        "bn": "ঈমান ও আমলে সালেহের সমন্বয়ে কুরআন-ভিত্তিক আদর্শ সমাজ গঠনে আমাদের তিনটি মৌলিক কর্মক্ষেত্র",
        "en": "Three core pillars combining Faith and Righteous Action to build an ethical Quran-centered community"
      },
      {
        "key": "সূরা",
        "kind": "text",
        "bn": "সূরা",
        "en": "Surah"
      },
      {
        "key": "চলমান সামাজিক কার্যক্রমসমূহ",
        "kind": "text",
        "bn": "চলমান সামাজিক কার্যক্রমসমূহ",
        "en": "Ongoing Social Activities"
      },
      {
        "key": "কুরআনের প্রতিটি নির্দেশনা বাস্তবে রূপ দিতে পরিচালিত মাঠপর্যায়ের উদ্যোগসমূহ",
        "kind": "text",
        "bn": "কুরআনের প্রতিটি নির্দেশনা বাস্তবে রূপ দিতে পরিচালিত মাঠপর্যায়ের উদ্যোগসমূহ",
        "en": "Grassroots humanitarian initiatives putting every Quranic principle into compassionate action"
      },
      {
        "key": "সকল কার্যক্রম",
        "kind": "button",
        "bn": "সকল কার্যক্রম",
        "en": "All Activities"
      },
      {
        "key": "অনুদান তহবিলসমূহ — চলুন একসাথে পরিবর্তন আনি",
        "kind": "text",
        "bn": "অনুদান তহবিলসমূহ — চলুন একসাথে পরিবর্তন আনি",
        "en": "Donation Funds — Let's Create Impact Together"
      },
      {
        "key": "আপনার যাকাত, সাদকাহ জারিয়াহ ও সাধারণ অনুদান পৌঁছে দিন সঠিক কুরআনিক খাতে",
        "kind": "text",
        "bn": "আপনার যাকাত, সাদকাহ জারিয়াহ ও সাধারণ অনুদান পৌঁছে দিন সঠিক কুরআনিক খাতে",
        "en": "Direct your Zakat, Sadaqah Jariyah, and general donations to Quran-prescribed welfare causes"
      },
      {
        "key": "সকল তহবিল",
        "kind": "button",
        "bn": "সকল তহবিল",
        "en": "All Funds"
      },
      {
        "key": "নিয়মিত সাদাকা • আল্লাহর নিকট সবচেয়ে প্রিয় নিয়মিত নেক আমল",
        "kind": "text",
        "bn": "নিয়মিত সাদাকা • আল্লাহর নিকট সবচেয়ে প্রিয় নিয়মিত নেক আমল",
        "en": "Daily Sadaqah • The Most Beloved Deeds Are Those Done Consistently"
      },
      {
        "key": "প্রতিদিন সামান্য দান হলেও গড়ে তুলুন স্থায়ী সাদাকায়ে জারিয়া",
        "kind": "text",
        "bn": "প্রতিদিন সামান্য দান হলেও গড়ে তুলুন স্থায়ী সাদাকায়ে জারিয়া",
        "en": "Even a Small Daily Charity Builds Lasting Sadaqah Jariyah"
      },
      {
        "key": "কুরআনে (সূরা হাদীদ ৫৭:১৮ ও বাকারাহ ২:২৬১) দানশীলদের সম্পদ বহু গুণ বৃদ্ধির প্রতিশ্রুতি দেওয়া হয়েছে। আপনার সামর্থ্য অনুযায়ী দৈনিক একটি পরিমাণ বেছে নিয়ে নিয়মিত দাতা হিসেবে যুক্ত হোন।",
        "kind": "text",
        "bn": "কুরআনে (সূরা হাদীদ ৫৭:১৮ ও বাকারাহ ২:২৬১) দানশীলদের সম্পদ বহু গুণ বৃদ্ধির প্রতিশ্রুতি দেওয়া হয়েছে। আপনার সামর্থ্য অনুযায়ী দৈনিক একটি পরিমাণ বেছে নিয়ে নিয়মিত দাতা হিসেবে যুক্ত হোন।",
        "en": "In the Quran (Al-Hadid 57:18 & Al-Baqarah 2:261), Allah promises manifold blessings for sincere givers. Choose a daily amount within your means and build consistent impact."
      },
      {
        "key": "দৈনিক অনুদানের পরিমাণ নির্বাচন করুন:",
        "kind": "text",
        "bn": "দৈনিক অনুদানের পরিমাণ নির্বাচন করুন:",
        "en": "Select Daily Charity Amount:"
      },
      {
        "key": "calc_daily_word",
        "kind": "button",
        "bn": "প্রতিদিন",
        "en": "Giving"
      },
      {
        "key": "দিলে মাসে হয়",
        "kind": "text",
        "bn": "দিলে মাসে হয়",
        "en": "daily reaches"
      },
      {
        "key": "এবং বছরে",
        "kind": "text",
        "bn": "এবং বছরে",
        "en": "monthly &"
      },
      {
        "key": "calc_btn_prefix",
        "kind": "button",
        "bn": "প্রতিদিন",
        "en": "Start Giving"
      },
      {
        "key": "চালু করুন",
        "kind": "button",
        "bn": "চালু করুন",
        "en": "Daily"
      },
      {
        "key": "কুরআনুল কারীম — শব্দে শব্দে অর্থ ও তাদাব্বুর",
        "kind": "text",
        "bn": "কুরআনুল কারীম — শব্দে শব্দে অর্থ ও তাদাব্বুর",
        "en": "The Noble Quran — Word-by-Word Meaning & Tadabbur"
      },
      {
        "key": "সমাজ ও আত্মগঠনের মূল উৎস সরাসরি কুরআনের শব্দার্থ ও তাফসীরসহ অধ্যয়ন করুন",
        "kind": "text",
        "bn": "সমাজ ও আত্মগঠনের মূল উৎস সরাসরি কুরআনের শব্দার্থ ও তাফসীরসহ অধ্যয়ন করুন",
        "en": "Study the original source of personal and social reform directly with word-by-word meanings and translations"
      },
      {
        "key": "সকল ১১৪ সূরা দেখুন",
        "kind": "button",
        "bn": "সকল ১১৪ সূরা দেখুন",
        "en": "Browse All 114 Surahs"
      },
      {
        "key": "সর্বশেষ পঠিত",
        "kind": "text",
        "bn": "সর্বশেষ পঠিত",
        "en": "Last Read"
      },
      {
        "key": "আয়াত",
        "kind": "text",
        "bn": "আয়াত",
        "en": "Ayah"
      },
      {
        "key": "পাঠ চালিয়ে যান",
        "kind": "button",
        "bn": "পাঠ চালিয়ে যান",
        "en": "Continue Reading"
      },
      {
        "key": "আমাদের সাথে যুক্ত হোন",
        "kind": "text",
        "bn": "আমাদের সাথে যুক্ত হোন",
        "en": "Get Involved With Us"
      },
      {
        "key": "নিচের যেকোনো মাধ্যমে আমাদের সাথে যুক্ত হয়ে কুরআন-ভিত্তিক মানবকল্যাণে অংশ নিতে পারেন",
        "kind": "text",
        "bn": "নিচের যেকোনো মাধ্যমে আমাদের সাথে যুক্ত হয়ে কুরআন-ভিত্তিক মানবকল্যাণে অংশ নিতে পারেন",
        "en": "Partner with us through any of the avenues below to advance Quran-inspired humanitarian service"
      },
      {
        "key": "নিয়মিত দাতা (মাসিক / দৈনিক)",
        "kind": "text",
        "bn": "নিয়মিত দাতা (মাসিক / দৈনিক)",
        "en": "Recurring Donor (Monthly / Daily)"
      },
      {
        "key": "নিয়মিত মাসিক বা দৈনিক অনুদানের মাধ্যমে চলমান এতিম ও শিক্ষা প্রকল্প সচল রাখুন।",
        "kind": "text",
        "bn": "নিয়মিত মাসিক বা দৈনিক অনুদানের মাধ্যমে চলমান এতিম ও শিক্ষা প্রকল্প সচল রাখুন।",
        "en": "Sustain ongoing orphan care and Quran literacy projects through recurring monthly or daily charity."
      },
      {
        "key": "যুক্ত হোন",
        "kind": "button",
        "bn": "যুক্ত হোন",
        "en": "Join Now"
      },
      {
        "key": "ব্লগ ও কুরআনিক সমাজ চিন্তা",
        "kind": "text",
        "bn": "ব্লগ ও কুরআনিক সমাজ চিন্তা",
        "en": "Articles & Quranic Reflections"
      },
      {
        "key": "কুরআনের শিক্ষা ও আদর্শ সমাজ বিনির্মাণ বিষয়ে প্রকাশিত সাম্প্রতিক প্রবন্ধসমূহ",
        "kind": "text",
        "bn": "কুরআনের শিক্ষা ও আদর্শ সমাজ বিনির্মাণ বিষয়ে প্রকাশিত সাম্প্রতিক প্রবন্ধসমূহ",
        "en": "Recent articles on Quranic guidance, character, and building a compassionate society"
      },
      {
        "key": "সব প্রবন্ধ দেখুন",
        "kind": "button",
        "bn": "সব প্রবন্ধ দেখুন",
        "en": "View All Articles"
      },
      {
        "key": "মিনিট পাঠ",
        "kind": "text",
        "bn": "মিনিট পাঠ",
        "en": "min read"
      },
      {
        "key": "পড়ুন →",
        "kind": "text",
        "bn": "পড়ুন →",
        "en": "Read →"
      },
      {
        "key": "আমিলুস সালিহাত সমাজকল্যাণ ও কুরআন মিশন",
        "kind": "text",
        "bn": "আমিলুস সালিহাত সমাজকল্যাণ ও কুরআন মিশন",
        "en": "Amilus Salihat Social Welfare & Quran Mission"
      },
      {
        "key": "কুরআনের আদর্শে একটি দয়ালু ও ন্যায়নিষ্ঠ সমাজ গড়তে আজই অংশ নিন",
        "kind": "text",
        "bn": "কুরআনের আদর্শে একটি দয়ালু ও ন্যায়নিষ্ঠ সমাজ গড়তে আজই অংশ নিন",
        "en": "Join Today to Build a Compassionate & Just Society Inspired by the Quran"
      },
      {
        "key": "আপনার যাকাত, সাদকাহ ও স্বেচ্ছাশ্রমের মাধ্যমে প্রতিটি পরিবারে পৌঁছাক কুরআনের আলো ও মানবিক সহমর্মিতা।",
        "kind": "text",
        "bn": "আপনার যাকাত, সাদকাহ ও স্বেচ্ছাশ্রমের মাধ্যমে প্রতিটি পরিবারে পৌঁছাক কুরআনের আলো ও মানবিক সহমর্মিতা।",
        "en": "May the light of the Quran and human compassion reach every household through your Zakat, Sadaqah, and volunteer service."
      },
      {
        "key": "closing_btn_donate",
        "kind": "button",
        "bn": "এখনই দান করুন",
        "en": "Donate Now"
      },
      {
        "key": "স্বেচ্ছাসেবক হোন",
        "kind": "button",
        "bn": "স্বেচ্ছাসেবক হোন",
        "en": "Become a Volunteer"
      },
      {
        "key": "কুরআন শিক্ষা ও গবেষণা",
        "kind": "text",
        "bn": "কুরআন শিক্ষা ও গবেষণা",
        "en": "Quran Literacy & Research"
      },
      {
        "key": "মানবকল্যাণ ও সমাজসেবা",
        "kind": "text",
        "bn": "মানবকল্যাণ ও সমাজসেবা",
        "en": "Humanitarian & Social Welfare"
      },
      {
        "key": "নৈতিক দাওয়াহ ও সমাজ গঠন",
        "kind": "text",
        "bn": "নৈতিক দাওয়াহ ও সমাজ গঠন",
        "en": "Ethical Da'wah & Society"
      },
      {
        "key": "আজীবন ও দাতা সদস্য",
        "kind": "text",
        "bn": "আজীবন ও দাতা সদস্য",
        "en": "Lifetime & Donor Member"
      },
      {
        "key": "স্বেচ্ছাসেবক (Volunteer)",
        "kind": "text",
        "bn": "স্বেচ্ছাসেবক (Volunteer)",
        "en": "Volunteer With Us"
      },
      {
        "key": "কুরআনিক চিন্তা ও দাওয়াহ",
        "kind": "text",
        "bn": "কুরআনিক চিন্তা ও দাওয়াহ",
        "en": "Quranic Reflections & Da'wah"
      },
      {
        "key": "শব্দে শব্দে কুরআন ও তাদাব্বুরের উন্মুক্ত রিডার, শিশু-কিশোর মক্তব ও বিনামূল্যে কুরআন বিতরণ।",
        "kind": "text",
        "bn": "শব্দে শব্দে কুরআন ও তাদাব্বুরের উন্মুক্ত রিডার, শিশু-কিশোর মক্তব ও বিনামূল্যে কুরআন বিতরণ।",
        "en": "Open word-by-word Quran study reader with Tadabbur, youth maktabs, and free printed Mushaf distribution."
      },
      {
        "key": "এতিম, বিধবা, অভাবগ্রস্ত ও দুর্যোগপীড়িত মানুষের মাঝে খাদ্য, চিকিৎসা, বিশুদ্ধ পানি ও স্বাবলম্বীকরণ সেবা।",
        "kind": "text",
        "bn": "এতিম, বিধবা, অভাবগ্রস্ত ও দুর্যোগপীড়িত মানুষের মাঝে খাদ্য, চিকিৎসা, বিশুদ্ধ পানি ও স্বাবলম্বীকরণ সেবা।",
        "en": "Providing food, medical care, clean water, and livelihood empowerment for orphans, widows, and disaster-hit families."
      },
      {
        "key": "ন্যায়বিচার, আমানতদারিতা ও ভ্রাতৃত্বপূর্ণ আদর্শ সমাজ গঠনে কুরআনিক প্রবন্ধ, হালাকা ও পরামর্শ।",
        "kind": "text",
        "bn": "ন্যায়বিচার, আমানতদারিতা ও ভ্রাতৃত্বপূর্ণ আদর্শ সমাজ গঠনে কুরআনিক প্রবন্ধ, হালাকা ও পরামর্শ।",
        "en": "Spreading justice, trustworthiness, and brotherhood through Quranic articles, study circles, and mutual counsel."
      },
      {
        "key": "সদস্য অ্যাকাউন্ট তৈরি করে D1-এ কুরআন বুকমার্ক সংরক্ষণ ও কমিউনিটিতে যোগ দিন।",
        "kind": "text",
        "bn": "সদস্য অ্যাকাউন্ট তৈরি করে D1-এ কুরআন বুকমার্ক সংরক্ষণ ও কমিউনিটিতে যোগ দিন।",
        "en": "Create your member account to save Quran bookmarks, track reflections, and support the mission."
      },
      {
        "key": "ত্রাণ, কুরআন মক্তব, চিকিৎসা সেবা বা আইটি টিমে স্বেচ্ছাসেবক হিসেবে আবেদন করুন।",
        "kind": "text",
        "bn": "ত্রাণ, কুরআন মক্তব, চিকিৎসা সেবা বা আইটি টিমে স্বেচ্ছাসেবক হিসেবে আবেদন করুন।",
        "en": "Apply as a volunteer in emergency relief, maktab teaching, healthcare, or technology support."
      },
      {
        "key": "কুরআন-ভিত্তিক সমাজ গঠনের প্রবন্ধ ও তাফসীর চিন্তা পড়ুন ও সবার মাঝে শেয়ার করুন।",
        "kind": "text",
        "bn": "কুরআন-ভিত্তিক সমাজ গঠনের প্রবন্ধ ও তাফসীর চিন্তা পড়ুন ও সবার মাঝে শেয়ার করুন।",
        "en": "Read and share authentic essays on Quranic society, Tadabbur, and compassionate stewardship."
      },
      {
        "key": "কুরআন পড়ুন",
        "kind": "button",
        "bn": "কুরআন পড়ুন",
        "en": "Read Quran"
      },
      {
        "key": "কার্যক্রম দেখুন",
        "kind": "button",
        "bn": "কার্যক্রম দেখুন",
        "en": "Explore Activities"
      },
      {
        "key": "প্রবন্ধ পড়ুন",
        "kind": "button",
        "bn": "প্রবন্ধ পড়ুন",
        "en": "Read Articles"
      }
    ]
  },
  {
    "id": "header",
    "titleBn": "হেডার ও মোবাইল নেভিগেশন",
    "titleEn": "Header & Mobile Navigation",
    "descBn": "উপরের মেনুবার, মোবাইল সাব-নেভ, নিচের নেভিগেশন বার, এবং মোবাইল ড্রয়ার বাটনসমূহ",
    "descEn": "Top navigation bar, mobile sub-navigation, fixed bottom bar, and drawer sheet controls",
    "entries": [
      {
        "key": "নোটিফিকেশন লোড করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।",
        "kind": "text",
        "bn": "নোটিফিকেশন লোড করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।",
        "en": "Could not load notifications. Please try again."
      },
      {
        "key": "সব তথ্য হালনাগাদ হয়েছে ✓",
        "kind": "text",
        "bn": "সব তথ্য হালনাগাদ হয়েছে ✓",
        "en": "All data synced ✓"
      },
      {
        "key": "সিঙ্ক সম্পন্ন হয়েছে ✓",
        "kind": "text",
        "bn": "সিঙ্ক সম্পন্ন হয়েছে ✓",
        "en": "Sync completed ✓"
      },
      {
        "key": "হোম",
        "kind": "button",
        "bn": "হোম",
        "en": "Home"
      },
      {
        "key": "কুরআন",
        "kind": "button",
        "bn": "কুরআন",
        "en": "Quran"
      },
      {
        "key": "কার্যক্রম",
        "kind": "button",
        "bn": "কার্যক্রম",
        "en": "Activities"
      },
      {
        "key": "তহবিল",
        "kind": "button",
        "bn": "তহবিল",
        "en": "Funds"
      },
      {
        "key": "যুক্ত হোন",
        "kind": "button",
        "bn": "যুক্ত হোন",
        "en": "Join Us"
      },
      {
        "key": "প্রবন্ধ",
        "kind": "button",
        "bn": "প্রবন্ধ",
        "en": "Articles"
      },
      {
        "key": "অ্যাডমিন",
        "kind": "button",
        "bn": "অ্যাডমিন",
        "en": "Admin"
      },
      {
        "key": "কুরআন ও প্রবন্ধ খুঁজুন",
        "kind": "input",
        "bn": "কুরআন ও প্রবন্ধ খুঁজুন",
        "en": "Search Quran and articles"
      },
      {
        "key": "অনুসন্ধান (Ctrl+K)",
        "kind": "input",
        "bn": "অনুসন্ধান (Ctrl+K)",
        "en": "Search (Ctrl+K)"
      },
      {
        "key": "খুঁজুন...",
        "kind": "button",
        "bn": "খুঁজুন...",
        "en": "Search..."
      },
      {
        "key": "নোটিফিকেশন ও আপডেট",
        "kind": "input",
        "bn": "নোটিফিকেশন ও আপডেট",
        "en": "Notifications & Updates"
      },
      {
        "key": "দান করুন",
        "kind": "button",
        "bn": "দান করুন",
        "en": "Donate"
      },
      {
        "key": "প্রোফাইল ও পার্সোনাল সেটিংস",
        "kind": "text",
        "bn": "প্রোফাইল ও পার্সোনাল সেটিংস",
        "en": "My Profile & Settings"
      },
      {
        "key": "যুক্ত হোন ও স্বেচ্ছাসেবা",
        "kind": "text",
        "bn": "যুক্ত হোন ও স্বেচ্ছাসেবা",
        "en": "Get Involved & Volunteer"
      },
      {
        "key": "অ্যাডমিন প্যানেল",
        "kind": "text",
        "bn": "অ্যাডমিন প্যানেল",
        "en": "Admin Panel"
      },
      {
        "key": "সাইন আউট",
        "kind": "button",
        "bn": "সাইন আউট",
        "en": "Sign Out"
      },
      {
        "key": "লগইন করুন",
        "kind": "button",
        "bn": "লগইন করুন",
        "en": "Sign In"
      },
      {
        "key": "লগইন",
        "kind": "text",
        "bn": "লগইন",
        "en": "Sign In"
      },
      {
        "key": "লাইট থিমে ফিরুন",
        "kind": "button",
        "bn": "লাইট থিমে ফিরুন",
        "en": "Switch to Light Theme"
      },
      {
        "key": "ডার্ক থিমে যান",
        "kind": "button",
        "bn": "ডার্ক থিমে যান",
        "en": "Switch to Dark Theme"
      },
      {
        "key": "লাইট মোড",
        "kind": "button",
        "bn": "লাইট মোড",
        "en": "Light Mode"
      },
      {
        "key": "ডার্ক মোড",
        "kind": "input",
        "bn": "ডার্ক মোড",
        "en": "Dark Mode"
      },
      {
        "key": "ডার্ক",
        "kind": "button",
        "bn": "ডার্ক",
        "en": "Dark"
      },
      {
        "key": "লাইট",
        "kind": "button",
        "bn": "লাইট",
        "en": "Light"
      },
      {
        "key": "কুরআন ও সুরা তালিকা",
        "kind": "button",
        "bn": "কুরআন ও সুরা তালিকা",
        "en": "Al-Quran & Surahs"
      },
      {
        "key": "দান করুন ও তহবিল",
        "kind": "button",
        "bn": "দান করুন ও তহবিল",
        "en": "Donate & Funds"
      },
      {
        "key": "দান",
        "kind": "button",
        "bn": "দান",
        "en": "Donate"
      },
      {
        "key": "তথ্য রিফ্রেশ করুন",
        "kind": "button",
        "bn": "তথ্য রিফ্রেশ করুন",
        "en": "Refresh & Sync"
      },
      {
        "key": "সার্ভারের সাথে সিঙ্ক করুন",
        "kind": "button",
        "bn": "সার্ভারের সাথে সিঙ্ক করুন",
        "en": "Sync latest updates"
      },
      {
        "key": "সিঙ্ক",
        "kind": "button",
        "bn": "সিঙ্ক",
        "en": "Sync"
      },
      {
        "key": "আপডেট",
        "kind": "text",
        "bn": "আপডেট",
        "en": "Alerts"
      },
      {
        "key": "সেটিংস",
        "kind": "button",
        "bn": "সেটিংস",
        "en": "Settings"
      },
      {
        "key": "পঠন ও ডিসপ্লে সেটিংস",
        "kind": "input",
        "bn": "পঠন ও ডিসপ্লে সেটিংস",
        "en": "Display & Reader Settings"
      },
      {
        "key": "অনুসন্ধান",
        "kind": "input",
        "bn": "অনুসন্ধান",
        "en": "Search"
      },
      {
        "key": "অনুসন্ধান (কুরআন ও প্রবন্ধ)",
        "kind": "input",
        "bn": "অনুসন্ধান (কুরআন ও প্রবন্ধ)",
        "en": "Search Quran and Articles"
      },
      {
        "key": "খুঁজুন",
        "kind": "button",
        "bn": "খুঁজুন",
        "en": "Search"
      },
      {
        "key": "মেনু",
        "kind": "button",
        "bn": "মেনু",
        "en": "Menu"
      },
      {
        "key": "মেনু (☰)",
        "kind": "input",
        "bn": "মেনু (☰)",
        "en": "Menu (☰)"
      },
      {
        "key": "বন্ধ",
        "kind": "button",
        "bn": "বন্ধ",
        "en": "Close"
      },
      {
        "key": "মেনু বন্ধ করুন",
        "kind": "button",
        "bn": "মেনু বন্ধ করুন",
        "en": "Close menu"
      },
      {
        "key": "এখনই দান করুন",
        "kind": "button",
        "bn": "এখনই দান করুন",
        "en": "Donate Now"
      },
      {
        "key": "সেটিংস ও কুরআন পঠন অপশন",
        "kind": "button",
        "bn": "সেটিংস ও কুরআন পঠন অপশন",
        "en": "Display & Quran Reader Settings"
      },
      {
        "key": "বন্ধ করুন",
        "kind": "button",
        "bn": "বন্ধ করুন",
        "en": "Close settings"
      },
      {
        "key": "কুরআন রিডার পছন্দসমূহ",
        "kind": "button",
        "bn": "কুরআন রিডার পছন্দসমূহ",
        "en": "Quran Reader Options"
      },
      {
        "key": "সব পার্সোনাল সেটিংস",
        "kind": "text",
        "bn": "সব পার্সোনাল সেটিংস",
        "en": "All Personal Settings"
      },
      {
        "key": "ফন্ট সাইজ",
        "kind": "button",
        "bn": "ফন্ট সাইজ",
        "en": "Font Sizes"
      },
      {
        "key": "রিসেট",
        "kind": "button",
        "bn": "রিসেট",
        "en": "Reset"
      },
      {
        "key": "কুরআন রিডারে যান",
        "kind": "button",
        "bn": "কুরআন রিডারে যান",
        "en": "Open Quran Reader"
      },
      {
        "key": "আমার প্রোফাইল ও সেটিংস",
        "kind": "button",
        "bn": "আমার প্রোফাইল ও সেটিংস",
        "en": "My Profile & Settings"
      },
      {
        "key": "কুরআন অধ্যয়ন (১১৪ সূরা)",
        "kind": "button",
        "bn": "কুরআন অধ্যয়ন (১১৪ সূরা)",
        "en": "Study Al-Quran (114 Surahs)"
      },
      {
        "key": "সামাজিক কার্যক্রম",
        "kind": "button",
        "bn": "সামাজিক কার্যক্রম",
        "en": "Social Activities"
      },
      {
        "key": "অনুদান ও তহবিল",
        "kind": "button",
        "bn": "অনুদান ও তহবিল",
        "en": "Donate & Funds"
      },
      {
        "key": "যুক্ত হোন ও সদস্যপদ",
        "kind": "button",
        "bn": "যুক্ত হোন ও সদস্যপদ",
        "en": "Membership & Get Involved"
      },
      {
        "key": "প্রবন্ধ ও দাওয়াহ",
        "kind": "button",
        "bn": "প্রবন্ধ ও দাওয়াহ",
        "en": "Articles & Da'wah"
      },
      {
        "key": "শব্দে শব্দে (WBW)",
        "kind": "button",
        "bn": "শব্দে শব্দে (WBW)",
        "en": "Word-by-Word"
      },
      {
        "key": "বাংলা উচ্চারণ",
        "kind": "button",
        "bn": "বাংলা উচ্চারণ",
        "en": "BN Pronunciation"
      },
      {
        "key": "বাংলা অনুবাদ",
        "kind": "button",
        "bn": "বাংলা অনুবাদ",
        "en": "Bengali Meaning"
      },
      {
        "key": "English অনুবাদ",
        "kind": "button",
        "bn": "English অনুবাদ",
        "en": "English Meaning"
      },
      {
        "key": "তাফসীর (Tafsir)",
        "kind": "button",
        "bn": "তাফসীর (Tafsir)",
        "en": "Show Tafsir"
      },
      {
        "key": "আরবি আয়াত",
        "kind": "button",
        "bn": "আরবি আয়াত",
        "en": "Arabic Ayah"
      },
      {
        "key": "উচ্চারণ",
        "kind": "button",
        "bn": "উচ্চারণ",
        "en": "Transliteration"
      },
      {
        "key": "অনুবাদ",
        "kind": "button",
        "bn": "অনুবাদ",
        "en": "Translation"
      },
      {
        "key": "তাফসীর",
        "kind": "button",
        "bn": "তাফসীর",
        "en": "Tafsir"
      }
    ]
  },
  {
    "id": "footer",
    "titleBn": "ফুটার ও স্ক্রল বাটন",
    "titleEn": "Footer & Scroll Button",
    "descBn": "ফুটারের পরিচিতি, লিঙ্ক শিরোনাম ও লিঙ্ক টেক্সট, নিউজলেটার সাবস্ক্রাইব এবং কপিরাইট/মটো",
    "descEn": "Footer description, link columns, newsletter form, subscribe button, and motto",
    "entries": [
      {
        "key": "পবিত্র কুরআনের আলোকে নৈতিক ও কল্যাণমুখী আদর্শ সমাজ বিনির্মাণ, শব্দে শব্দে কুরআন অধ্যয়ন এবং এতিম-অসহায় ও মানবকল্যাণমূলক সামাজিক কার্যক্রম পরিচালনার একটি অলাভজনক ডিজিটাল প্ল্যাটফর্ম।",
        "kind": "text",
        "bn": "পবিত্র কুরআনের আলোকে নৈতিক ও কল্যাণমুখী আদর্শ সমাজ বিনির্মাণ, শব্দে শব্দে কুরআন অধ্যয়ন এবং এতিম-অসহায় ও মানবকল্যাণমূলক সামাজিক কার্যক্রম পরিচালনার একটি অলাভজনক ডিজিটাল প্ল্যাটফর্ম।",
        "en": "A non-profit digital platform dedicated to building an ethical and compassionate society guided by the Noble Quran through word-by-word Quran literacy, orphan care, and humanitarian social welfare."
      },
      {
        "key": "সোশ্যাল মিডিয়া ও যোগাযোগ",
        "kind": "input",
        "bn": "সোশ্যাল মিডিয়া ও যোগাযোগ",
        "en": "Social Media & Contact"
      },
      {
        "key": "সমাজকল্যাণ ও কার্যক্রম",
        "kind": "text",
        "bn": "সমাজকল্যাণ ও কার্যক্রম",
        "en": "Social Welfare"
      },
      {
        "key": "সামাজিক কার্যক্রম",
        "kind": "button",
        "bn": "সামাজিক কার্যক্রম",
        "en": "Social Activities"
      },
      {
        "key": "অনুদান তহবিলসমূহ",
        "kind": "button",
        "bn": "অনুদান তহবিলসমূহ",
        "en": "Donation Funds"
      },
      {
        "key": "নিয়মিত সাদাকা",
        "kind": "button",
        "bn": "নিয়মিত সাদাকা",
        "en": "Daily Sadaqah"
      },
      {
        "key": "কুরআনিক সমাজ চিন্তা",
        "kind": "button",
        "bn": "কুরআনিক সমাজ চিন্তা",
        "en": "Quranic Reflections"
      },
      {
        "key": "স্বেচ্ছাসেবক আবেদন",
        "kind": "button",
        "bn": "স্বেচ্ছাসেবক আবেদন",
        "en": "Volunteer Application"
      },
      {
        "key": "কুরআন ও প্ল্যাটফর্ম",
        "kind": "text",
        "bn": "কুরআন ও প্ল্যাটফর্ম",
        "en": "Quran & Platform"
      },
      {
        "key": "সকল ১১৪ সূরা",
        "kind": "button",
        "bn": "সকল ১১৪ সূরা",
        "en": "All 114 Surahs"
      },
      {
        "key": "সূরা আল-ফাতিহা (১)",
        "kind": "button",
        "bn": "সূরা আল-ফাতিহা (১)",
        "en": "Surah Al-Fatihah (1)"
      },
      {
        "key": "সূরা আন-নাহল (১৬:৯০)",
        "kind": "button",
        "bn": "সূরা আন-নাহল (১৬:৯০)",
        "en": "Surah An-Nahl (16:90)"
      },
      {
        "key": "সদস্যপদ ও যুক্ত হোন",
        "kind": "button",
        "bn": "সদস্যপদ ও যুক্ত হোন",
        "en": "Membership & Get Involved"
      },
      {
        "key": "অ্যাডমিন ড্যাশবোর্ড",
        "kind": "button",
        "bn": "অ্যাডমিন ড্যাশবোর্ড",
        "en": "Admin Dashboard"
      },
      {
        "key": "নিউজলেটার সাবস্ক্রিপশন",
        "kind": "text",
        "bn": "নিউজলেটার সাবস্ক্রিপশন",
        "en": "Newsletter Subscription"
      },
      {
        "key": "সাপ্তাহিক কুরআনিক রিফ্লেকশন ও নতুন প্রবন্ধের আপডেট সরাসরি ইনবক্সে পেতে ইমেইল দিন।",
        "kind": "text",
        "bn": "সাপ্তাহিক কুরআনিক রিফ্লেকশন ও নতুন প্রবন্ধের আপডেট সরাসরি ইনবক্সে পেতে ইমেইল দিন।",
        "en": "Enter your email to receive weekly Quranic reflections and updates directly in your inbox."
      },
      {
        "key": "আপনার ইমেইল দিন...",
        "kind": "input",
        "bn": "আপনার ইমেইল দিন...",
        "en": "your@email.com"
      },
      {
        "key": "নিউজলেটার ইমেইল",
        "kind": "input",
        "bn": "নিউজলেটার ইমেইল",
        "en": "Newsletter email address"
      },
      {
        "key": "যুক্ত হোন",
        "kind": "button",
        "bn": "যুক্ত হোন",
        "en": "Subscribe"
      },
      {
        "key": "আমিলুস সালিহাত (Amilus Salihat)",
        "kind": "text",
        "bn": "আমিলুস সালিহাত (Amilus Salihat)",
        "en": "Amilus Salihat"
      },
      {
        "key": "copyright_suffix",
        "kind": "text",
        "bn": "All rights reserved.",
        "en": "All rights reserved."
      },
      {
        "key": "footer_motto",
        "kind": "text",
        "bn": "Faith & Righteous Action",
        "en": "Faith & Righteous Action"
      },
      {
        "key": "উপরে ফিরুন",
        "kind": "button",
        "bn": "উপরে ফিরুন",
        "en": "Scroll to top"
      }
    ]
  },
  {
    "id": "quran",
    "titleBn": "কুরআন সূরা তালিকা",
    "titleEn": "Quran Directory",
    "descBn": "১১৪ সূরার সূচিপত্র, সার্চ বক্স, রুট ও মূল শব্দ বাটন এবং সূরা কার্ডের টেক্সটসমূহ",
    "descEn": "114 Surahs directory header, search box, root/lemma explorer buttons, and cards",
    "entries": [
      {
        "key": "কুরআনুল কারীম • শব্দে শব্দে অর্থ ও তাদাব্বুর",
        "kind": "text",
        "bn": "কুরআনুল কারীম • শব্দে শব্দে অর্থ ও তাদাব্বুর",
        "en": "The Noble Quran • Word-by-Word Meanings & Tadabbur"
      },
      {
        "key": "১১৪ সূরা ও শব্দে শব্দে কুরআন অধ্যয়ন",
        "kind": "text",
        "bn": "১১৪ সূরা ও শব্দে শব্দে কুরআন অধ্যয়ন",
        "en": "114 Surahs & Word-by-Word Quran Study"
      },
      {
        "key": "কুরআন-ভিত্তিক জীবন ও সমাজ গঠনের প্রথম ধাপ হলো কুরআনের অর্থ বোঝা। যেকোনো সূরা বা আয়াত খুঁজে শব্দার্থ, বাংলা উচ্চারণ ও অনুবাদ পড়ুন।",
        "kind": "text",
        "bn": "কুরআন-ভিত্তিক জীবন ও সমাজ গঠনের প্রথম ধাপ হলো কুরআনের অর্থ বোঝা। যেকোনো সূরা বা আয়াত খুঁজে শব্দার্থ, বাংলা উচ্চারণ ও অনুবাদ পড়ুন।",
        "en": "Understanding the Quran begins with reading its verses thoughtfully. Search any Surah or ayah to explore word-by-word meanings, transliteration, and multiple translations."
      },
      {
        "key": "সূরার নাম, নম্বর বা আরবি/বাংলা আয়াত লিখুন (যেমন: আল-ফাতিহা, الفاتحة, الحمد, Mulk, 2:261)...",
        "kind": "input",
        "bn": "সূরার নাম, নম্বর বা আরবি/বাংলা আয়াত লিখুন (যেমন: আল-ফাতিহা, الفاتحة, الحمد, Mulk, 2:261)...",
        "en": "Search Surah name, number, Arabic or verse (e.g., Al-Fatihah, الفاتحة, الحمد, Mulk, 2:261)..."
      },
      {
        "key": "মুছুন",
        "kind": "button",
        "bn": "মুছুন",
        "en": "Clear"
      },
      {
        "key": "প্রাপ্ত আয়াতসমূহ",
        "kind": "text",
        "bn": "প্রাপ্ত আয়াতসমূহ",
        "en": "Matching Verses"
      },
      {
        "key": "রুট অনুযায়ী খুঁজুন (১,৬৪২ রুট)",
        "kind": "button",
        "bn": "রুট অনুযায়ী খুঁজুন (১,৬৪২ রুট)",
        "en": "Explore by Root (1,642 Roots)"
      },
      {
        "key": "মূল শব্দ খুঁজুন (৫,০৩৬ শব্দ)",
        "kind": "button",
        "bn": "মূল শব্দ খুঁজুন (৫,০৩৬ শব্দ)",
        "en": "Search Base Word (5,036 Lemmas)"
      },
      {
        "key": "সর্বশেষ পঠিত",
        "kind": "text",
        "bn": "সর্বশেষ পঠিত",
        "en": "Continue Reading"
      },
      {
        "key": "সূরা",
        "kind": "text",
        "bn": "সূরা",
        "en": "Surah"
      },
      {
        "key": "আয়াত",
        "kind": "text",
        "bn": "আয়াত",
        "en": "Ayah"
      },
      {
        "key": "পাঠ চালিয়ে যান",
        "kind": "button",
        "bn": "পাঠ চালিয়ে যান",
        "en": "Continue Reading"
      },
      {
        "key": "সূরাসমূহের তালিকা",
        "kind": "text",
        "bn": "সূরাসমূহের তালিকা",
        "en": "List of Surahs"
      },
      {
        "key": "কোনো সূরা খুঁজে পাওয়া যায়নি। অন্য নাম বা নম্বর দিয়ে চেষ্টা করুন।",
        "kind": "text",
        "bn": "কোনো সূরা খুঁজে পাওয়া যায়নি। অন্য নাম বা নম্বর দিয়ে চেষ্টা করুন।",
        "en": "No Surah matched your search. Try another name or number."
      },
      {
        "key": "মাক্কী",
        "kind": "text",
        "bn": "মাক্কী",
        "en": "Makkan"
      },
      {
        "key": "মাদানী",
        "kind": "text",
        "bn": "মাদানী",
        "en": "Madinan"
      },
      {
        "key": "অফলাইন প্রস্তুত",
        "kind": "text",
        "bn": "অফলাইন প্রস্তুত",
        "en": "Offline Ready"
      },
      {
        "key": "পড়ুন",
        "kind": "text",
        "bn": "পড়ুন",
        "en": "Read"
      },
      {
        "key": "আল-ফাতিহা",
        "kind": "text",
        "bn": "আল-ফাতিহা",
        "en": "Al-Fatihah"
      },
      {
        "key": "আল-বাকারাহ",
        "kind": "text",
        "bn": "আল-বাকারাহ",
        "en": "Al-Baqarah"
      },
      {
        "key": "আন-নাহল",
        "kind": "text",
        "bn": "আন-নাহল",
        "en": "An-Nahl"
      },
      {
        "key": "আল-মুলক",
        "kind": "text",
        "bn": "আল-মুলক",
        "en": "Al-Mulk"
      },
      {
        "key": "আল-ইনসান",
        "kind": "text",
        "bn": "আল-ইনসান",
        "en": "Al-Insan"
      },
      {
        "key": "আল-আসর",
        "kind": "text",
        "bn": "আল-আসর",
        "en": "Al-Asr"
      },
      {
        "key": "আল-মাঊন",
        "kind": "text",
        "bn": "আল-মাঊন",
        "en": "Al-Ma'un"
      },
      {
        "key": "আল-ইখলাস",
        "kind": "text",
        "bn": "আল-ইখলাস",
        "en": "Al-Ikhlas"
      },
      {
        "key": "সকল (১১৪)",
        "kind": "text",
        "bn": "সকল (১১৪)",
        "en": "All (114)"
      }
    ]
  },
  {
    "id": "surah",
    "titleBn": "সূরা ও আয়াত রিডার",
    "titleEn": "Surah & Ayah Reader",
    "descBn": "সূরা টুলবার, অনুবাদ মোড ও সেটিংস বাটন, আয়াত কার্ডের কপি/শেয়ার/প্লে/তাফসীর এবং পপআপ মডালসমূহ",
    "descEn": "Surah reader toolbar, display/mode buttons, Ayah action buttons, and share/embed modals",
    "entries": [
      {
        "key": "এই আয়াতের অডিও এই মুহূর্তে প্লে করা যায়নি।",
        "kind": "text",
        "bn": "এই আয়াতের অডিও এই মুহূর্তে প্লে করা যায়নি।",
        "en": "Unable to load recitation audio for this Ayah right now."
      },
      {
        "key": "অফলাইনে অডিও ফাইল পড়া যায়নি। অনলাইনে এসে সূরাটি আবার ক্যাশ করুন।",
        "kind": "text",
        "bn": "অফলাইনে অডিও ফাইল পড়া যায়নি। অনলাইনে এসে সূরাটি আবার ক্যাশ করুন।",
        "en": "Unable to read offline cached audio. Please re-cache while online."
      },
      {
        "key": "তিলাওয়াত অডিও লোড করতে সমস্যা হয়েছে (নেটওয়ার্ক চেক করুন)।",
        "kind": "text",
        "bn": "তিলাওয়াত অডিও লোড করতে সমস্যা হয়েছে (নেটওয়ার্ক চেক করুন)।",
        "en": "Failed to stream audio. Please check your connection."
      },
      {
        "key": "অফলাইনে আছেন — নতুন অডিও ক্যাশ করতে ইন্টারনেট সংযোগ প্রয়োজন",
        "kind": "text",
        "bn": "অফলাইনে আছেন — নতুন অডিও ক্যাশ করতে ইন্টারনেট সংযোগ প্রয়োজন",
        "en": "Offline: internet connection required to cache new audio"
      },
      {
        "key": "অডিও ক্যাশ ব্যর্থ হয়েছে (ইন্টারনেট সংযোগ পরীক্ষা করুন)",
        "kind": "text",
        "bn": "অডিও ক্যাশ ব্যর্থ হয়েছে (ইন্টারনেট সংযোগ পরীক্ষা করুন)",
        "en": "Failed to cache audio (check internet connection)"
      },
      {
        "key": "সূরাটি অফলাইন প্লেব্যাকের জন্য প্রস্তুত ✓",
        "kind": "text",
        "bn": "সূরাটি অফলাইন প্লেব্যাকের জন্য প্রস্তুত ✓",
        "en": "Surah is ready for offline playback ✓"
      },
      {
        "key": "অডিও ক্যাশ করা যায়নি (নেটওয়ার্ক পরীক্ষা করুন)",
        "kind": "text",
        "bn": "অডিও ক্যাশ করা যায়নি (নেটওয়ার্ক পরীক্ষা করুন)",
        "en": "Unable to cache Surah audio (check connection)"
      },
      {
        "key": "নোট মুছে ফেলা হয়েছে",
        "kind": "text",
        "bn": "নোট মুছে ফেলা হয়েছে",
        "en": "Note removed"
      },
      {
        "key": "সঠিক সূরা বা আয়াত লিখুন (যেমন: বাকারা, ২/২৫৫ বা ২৫৫)",
        "kind": "text",
        "bn": "সঠিক সূরা বা আয়াত লিখুন (যেমন: বাকারা, ২/২৫৫ বা ২৫৫)",
        "en": "Enter a Surah or Ayah (e.g. Baqarah, 2/255, or 255)"
      },
      {
        "key": "উচ্চারণ:",
        "kind": "text",
        "bn": "উচ্চারণ:",
        "en": "Transliteration:"
      },
      {
        "key": "আয়াত সম্পূর্ণ কপি হয়েছে ✓",
        "kind": "text",
        "bn": "আয়াত সম্পূর্ণ কপি হয়েছে ✓",
        "en": "Ayah copied to clipboard ✓"
      },
      {
        "key": "কপি করা যায়নি",
        "kind": "text",
        "bn": "কপি করা যায়নি",
        "en": "Copy failed"
      },
      {
        "key": "তাফসীর সংরক্ষণ করা যায়নি।",
        "kind": "text",
        "bn": "তাফসীর সংরক্ষণ করা যায়নি।",
        "en": "Failed to save Tafsir."
      },
      {
        "key": "অনুবাদ মোড: আমিলুস সালিহাত ✓",
        "kind": "text",
        "bn": "অনুবাদ মোড: আমিলুস সালিহাত ✓",
        "en": "Mode: Amilus Salihat ✓"
      },
      {
        "key": "অনুবাদ মোড: প্রচলিত অনুবাদ ✓",
        "kind": "text",
        "bn": "অনুবাদ মোড: প্রচলিত অনুবাদ ✓",
        "en": "Mode: Traditional Translations ✓"
      },
      {
        "key": "সকল অনুবাদ ও তাফসীর সক্রিয় ✓",
        "kind": "text",
        "bn": "সকল অনুবাদ ও তাফসীর সক্রিয় ✓",
        "en": "All translations & tafsirs active ✓"
      },
      {
        "key": "আমিলুস সালিহাতে পূর্ণ সূরা পড়ুন →",
        "kind": "button",
        "bn": "আমিলুস সালিহাতে পূর্ণ সূরা পড়ুন →",
        "en": "Read full Surah on Amilus Salihat →"
      },
      {
        "key": "সূরা খুঁজুন (১-১১৪)...",
        "kind": "input",
        "bn": "সূরা খুঁজুন (১-১১৪)...",
        "en": "Filter Surahs (1-114)..."
      },
      {
        "key": "১১৪ সূরা তালিকা",
        "kind": "button",
        "bn": "১১৪ সূরা তালিকা",
        "en": "114 Surahs Directory"
      },
      {
        "key": "সূরা খুঁজুন...",
        "kind": "input",
        "bn": "সূরা খুঁজুন...",
        "en": "Filter Surahs..."
      },
      {
        "key": "মোড:",
        "kind": "input",
        "bn": "মোড:",
        "en": "Mode:"
      },
      {
        "key": "অনুবাদ ও তাফসীর মোড",
        "kind": "input",
        "bn": "অনুবাদ ও তাফসীর মোড",
        "en": "Translation Mode"
      },
      {
        "key": "অনুবাদ: আমিলুস সালিহাত",
        "kind": "button",
        "bn": "অনুবাদ: আমিলুস সালিহাত",
        "en": "Mode: Amilus Salihat"
      },
      {
        "key": "অনুবাদ: প্রচলিত",
        "kind": "text",
        "bn": "অনুবাদ: প্রচলিত",
        "en": "Mode: Traditional"
      },
      {
        "key": "সব অনুবাদ ও তাফসীর",
        "kind": "text",
        "bn": "সব অনুবাদ ও তাফসীর",
        "en": "Mode: All Active"
      },
      {
        "key": "সব চালু",
        "kind": "button",
        "bn": "সব চালু",
        "en": "Show All"
      },
      {
        "key": "শুধু মূল পাঠ",
        "kind": "button",
        "bn": "শুধু মূল পাঠ",
        "en": "Essential Only"
      },
      {
        "key": "সেটিংস বন্ধ করুন",
        "kind": "button",
        "bn": "সেটিংস বন্ধ করুন",
        "en": "Close settings"
      },
      {
        "key": "বন্ধ",
        "kind": "button",
        "bn": "বন্ধ",
        "en": "Close"
      },
      {
        "key": "তথ্য দেখুন:",
        "kind": "text",
        "bn": "তথ্য দেখুন:",
        "en": "Show Layers:"
      },
      {
        "key": "পূর্ণ আরবি আয়াত",
        "kind": "text",
        "bn": "পূর্ণ আরবি আয়াত",
        "en": "Full Arabic Ayah"
      },
      {
        "key": "শব্দে শব্দে",
        "kind": "text",
        "bn": "শব্দে শব্দে",
        "en": "Word-by-Word"
      },
      {
        "key": "উচ্চারণ",
        "kind": "text",
        "bn": "উচ্চারণ",
        "en": "Transliteration"
      },
      {
        "key": "আমিলুস সালিহাত (বাং)",
        "kind": "text",
        "bn": "আমিলুস সালিহাত (বাং)",
        "en": "Amilus Salihat (BN)"
      },
      {
        "key": "প্রচলিত বাংলা",
        "kind": "text",
        "bn": "প্রচলিত বাংলা",
        "en": "Literal / Classic BN"
      },
      {
        "key": "আমিলুস সালিহাত (En)",
        "kind": "text",
        "bn": "আমিলুস সালিহাত (En)",
        "en": "Amilus Salihat (En)"
      },
      {
        "key": "তাফসীর",
        "kind": "text",
        "bn": "তাফসীর",
        "en": "Tafsir"
      },
      {
        "key": "আয়াত জাম্প ফরম্যাট:",
        "kind": "text",
        "bn": "আয়াত জাম্প ফরম্যাট:",
        "en": "Jump Format:"
      },
      {
        "key": "অথবা সূরার নাম / আয়াত নং (যেমন: বাকারা, ২৫৫)",
        "kind": "button",
        "bn": "অথবা সূরার নাম / আয়াত নং (যেমন: বাকারা, ২৫৫)",
        "en": "or Surah name / Ayah no. (e.g. Baqarah, 255)"
      },
      {
        "key": "বাংলা অনুবাদসমূহ:",
        "kind": "text",
        "bn": "বাংলা অনুবাদসমূহ:",
        "en": "Bengali Translations:"
      },
      {
        "key": "ডিফল্ট",
        "kind": "button",
        "bn": "ডিফল্ট",
        "en": "Defaults"
      },
      {
        "key": "সব",
        "kind": "button",
        "bn": "সব",
        "en": "All"
      },
      {
        "key": "তাফসীর উৎসসমূহ:",
        "kind": "text",
        "bn": "তাফসীর উৎসসমূহ:",
        "en": "Tafsir Rows:"
      },
      {
        "key": "শব্দার্থ (বাংলা)",
        "kind": "input",
        "bn": "শব্দার্থ (বাংলা)",
        "en": "Word Meaning (BN)"
      },
      {
        "key": "শব্দার্থ (English)",
        "kind": "input",
        "bn": "শব্দার্থ (English)",
        "en": "Word Meaning (EN)"
      },
      {
        "key": "বাংলা উচ্চারণ",
        "kind": "input",
        "bn": "বাংলা উচ্চারণ",
        "en": "Bengali Pronunciation"
      },
      {
        "key": "ইংরেজি উচ্চারণ (Latin)",
        "kind": "input",
        "bn": "ইংরেজি উচ্চারণ (Latin)",
        "en": "Latin Transliteration"
      },
      {
        "key": "তাফসীর দেখান",
        "kind": "text",
        "bn": "তাফসীর দেখান",
        "en": "Show Tafsir"
      },
      {
        "key": "আয়াত ভিউ",
        "kind": "button",
        "bn": "আয়াত ভিউ",
        "en": "Translation View"
      },
      {
        "key": "মুসহাফ ভিউ",
        "kind": "button",
        "bn": "মুসহাফ ভিউ",
        "en": "Mushaf Flow"
      },
      {
        "key": "ফন্ট সাইজ সেটিংস (ছোট / বড়)",
        "kind": "button",
        "bn": "ফন্ট সাইজ সেটিংস (ছোট / বড়)",
        "en": "Font Size Settings"
      },
      {
        "key": "কারী:",
        "kind": "input",
        "bn": "কারী:",
        "en": "Reciter:"
      },
      {
        "key": "কারী নির্বাচন করুন",
        "kind": "input",
        "bn": "কারী নির্বাচন করুন",
        "en": "Select Reciter"
      },
      {
        "key": "পরপর আয়াত প্লে",
        "kind": "input",
        "bn": "পরপর আয়াত প্লে",
        "en": "Auto Next Ayah"
      },
      {
        "key": "আয়াত রিপিট",
        "kind": "text",
        "bn": "আয়াত রিপিট",
        "en": "Repeat Ayah"
      },
      {
        "key": "রুট ও মূল শব্দ খুঁজুন",
        "kind": "button",
        "bn": "রুট ও মূল শব্দ খুঁজুন",
        "en": "Root & Word Search"
      },
      {
        "key": "প্রোফাইল সেটিংস",
        "kind": "button",
        "bn": "প্রোফাইল সেটিংস",
        "en": "Profile Settings"
      },
      {
        "key": "সূরা নং",
        "kind": "text",
        "bn": "সূরা নং",
        "en": "Surah No."
      },
      {
        "key": "মাক্কী",
        "kind": "text",
        "bn": "মাক্কী",
        "en": "Makkan"
      },
      {
        "key": "মাদানী",
        "kind": "text",
        "bn": "মাদানী",
        "en": "Madinan"
      },
      {
        "key": "মোট আয়াত:",
        "kind": "text",
        "bn": "মোট আয়াত:",
        "en": "Total Ayahs:"
      },
      {
        "key": "সূরা তালিকা দেখুন",
        "kind": "button",
        "bn": "সূরা তালিকা দেখুন",
        "en": "Browse 114 Surahs"
      },
      {
        "key": "আয়াত",
        "kind": "text",
        "bn": "আয়াত",
        "en": "Ayahs"
      },
      {
        "key": "২/২৫৫...",
        "kind": "input",
        "bn": "২/২৫৫...",
        "en": "2:255..."
      },
      {
        "key": "সূরার নাম (যেমন: বাকারা) অথবা আয়াত (২/২৫৫, ২ঃ২৫৫, ২:255, 2-255 বা ২৫৫)",
        "kind": "input",
        "bn": "সূরার নাম (যেমন: বাকারা) অথবা আয়াত (২/২৫৫, ২ঃ২৫৫, ২:255, 2-255 বা ২৫৫)",
        "en": "Surah name (e.g. Baqarah) or Ayah (2/255, 2:255, 2-255, or 255)"
      },
      {
        "key": "সূরা বা আয়াতে যান",
        "kind": "input",
        "bn": "সূরা বা আয়াতে যান",
        "en": "Jump to Surah or Ayah"
      },
      {
        "key": "যান",
        "kind": "button",
        "bn": "যান",
        "en": "Go"
      },
      {
        "key": "আয়াত নম্বর নির্বাচন করুন",
        "kind": "input",
        "bn": "আয়াত নম্বর নির্বাচন করুন",
        "en": "Select Ayah Number"
      },
      {
        "key": "আয়াত ১",
        "kind": "text",
        "bn": "আয়াত ১",
        "en": "Ayah 1"
      },
      {
        "key": "টুলবার দেখান",
        "kind": "button",
        "bn": "টুলবার দেখান",
        "en": "Expand Toolbar"
      },
      {
        "key": "পাঠ সেটিংস ও প্রদর্শন অপশন",
        "kind": "input",
        "bn": "পাঠ সেটিংস ও প্রদর্শন অপশন",
        "en": "Reader Settings & Display Options"
      },
      {
        "key": "মোড, তথ্য প্রদর্শন, অনুবাদ, তাফসীর ও ফন্ট সেটিংস",
        "kind": "input",
        "bn": "মোড, তথ্য প্রদর্শন, অনুবাদ, তাফসীর ও ফন্ট সেটিংস",
        "en": "Mode, Layers, Translations, Tafsir & Font Settings"
      },
      {
        "key": "সেটিংস",
        "kind": "text",
        "bn": "সেটিংস",
        "en": "Settings"
      },
      {
        "key": "থামান",
        "kind": "text",
        "bn": "থামান",
        "en": "Pause"
      },
      {
        "key": "শুনুন",
        "kind": "button",
        "bn": "শুনুন",
        "en": "Listen"
      },
      {
        "key": "রিপিট (লুপ) চালু ✓",
        "kind": "button",
        "bn": "রিপিট (লুপ) চালু ✓",
        "en": "Ayah Repeat On ✓"
      },
      {
        "key": "রিপিট বন্ধ",
        "kind": "text",
        "bn": "রিপিট বন্ধ",
        "en": "Ayah Repeat Off"
      },
      {
        "key": "রিপিট / লুপ চালু করুন",
        "kind": "text",
        "bn": "রিপিট / লুপ চালু করুন",
        "en": "Repeat / Loop Ayah"
      },
      {
        "key": "সর্বশেষ অনুবাদ সিঙ্ক সম্পন্ন ✓",
        "kind": "button",
        "bn": "সর্বশেষ অনুবাদ সিঙ্ক সম্পন্ন ✓",
        "en": "Synced latest translations ✓"
      },
      {
        "key": "সিঙ্ক",
        "kind": "button",
        "bn": "সিঙ্ক",
        "en": "Sync"
      },
      {
        "key": "শেয়ার",
        "kind": "button",
        "bn": "শেয়ার",
        "en": "Share"
      },
      {
        "key": "ক্যাশ",
        "kind": "text",
        "bn": "ক্যাশ",
        "en": "Caching"
      },
      {
        "key": "ক্যাশড ✓",
        "kind": "text",
        "bn": "ক্যাশড ✓",
        "en": "Cached ✓"
      },
      {
        "key": "পুনরায় চেষ্টা করুন",
        "kind": "button",
        "bn": "পুনরায় চেষ্টা করুন",
        "en": "Try Again"
      },
      {
        "key": "এই সূরার আয়াতসমূহ এখনো ডাটাবেসে যুক্ত করা হয়নি",
        "kind": "text",
        "bn": "এই সূরার আয়াতসমূহ এখনো ডাটাবেসে যুক্ত করা হয়নি",
        "en": "No verses loaded for this Surah yet"
      },
      {
        "key": "লোকাল ডাটাবেজ সিড করতে npm run db:seed:local চালান অথবা অ্যাডমিন প্যানেল থেকে আয়াত ও অনুবাদ D1-এ যুক্ত করুন।",
        "kind": "text",
        "bn": "লোকাল ডাটাবেজ সিড করতে npm run db:seed:local চালান অথবা অ্যাডমিন প্যানেল থেকে আয়াত ও অনুবাদ D1-এ যুক্ত করুন।",
        "en": "Run npm run db:seed:local or add verses and translations from the Admin Panel."
      },
      {
        "key": "অ্যাডমিন প্যানেলে যান",
        "kind": "button",
        "bn": "অ্যাডমিন প্যানেলে যান",
        "en": "Open Admin Panel"
      },
      {
        "key": "পজ করুন",
        "kind": "button",
        "bn": "পজ করুন",
        "en": "Pause"
      },
      {
        "key": "আয়াতটি শুনুন",
        "kind": "button",
        "bn": "আয়াতটি শুনুন",
        "en": "Play Ayah"
      },
      {
        "key": "অনুবাদ ও শব্দার্থ ভিউয়ে ফিরুন",
        "kind": "button",
        "bn": "অনুবাদ ও শব্দার্থ ভিউয়ে ফিরুন",
        "en": "Back to Translation View"
      },
      {
        "key": "পূর্ববর্তী সূরা",
        "kind": "button",
        "bn": "পূর্ববর্তী সূরা",
        "en": "Previous Surah"
      },
      {
        "key": "পরবর্তী সূরা",
        "kind": "button",
        "bn": "পরবর্তী সূরা",
        "en": "Next Surah"
      },
      {
        "key": "অফলাইন",
        "kind": "text",
        "bn": "অফলাইন",
        "en": "Offline"
      },
      {
        "key": "পূর্ববর্তী আয়াত",
        "kind": "input",
        "bn": "পূর্ববর্তী আয়াত",
        "en": "Previous Ayah"
      },
      {
        "key": "চালু করুন",
        "kind": "button",
        "bn": "চালু করুন",
        "en": "Play"
      },
      {
        "key": "পজ",
        "kind": "button",
        "bn": "পজ",
        "en": "Pause"
      },
      {
        "key": "পরবর্তী আয়াত",
        "kind": "input",
        "bn": "পরবর্তী আয়াত",
        "en": "Next Ayah"
      },
      {
        "key": "আয়াত রিপিট টগল",
        "kind": "button",
        "bn": "আয়াত রিপিট টগল",
        "en": "Toggle Repeat Ayah"
      },
      {
        "key": "প্লেয়ার বন্ধ করুন",
        "kind": "button",
        "bn": "প্লেয়ার বন্ধ করুন",
        "en": "Stop and close player"
      },
      {
        "key": "বন্ধ করুন",
        "kind": "button",
        "bn": "বন্ধ করুন",
        "en": "Close player"
      },
      {
        "key": "উপরে যান",
        "kind": "button",
        "bn": "উপরে যান",
        "en": "Scroll to top"
      },
      {
        "key": "উপরে যান (শীর্ষ)",
        "kind": "button",
        "bn": "উপরে যান (শীর্ষ)",
        "en": "Scroll to top"
      },
      {
        "key": "নিচে যান",
        "kind": "button",
        "bn": "নিচে যান",
        "en": "Scroll to bottom"
      },
      {
        "key": "নিচে যান (শেষ)",
        "kind": "input",
        "bn": "নিচে যান (শেষ)",
        "en": "Scroll to bottom"
      },
      {
        "key": "তাফসীর আমিলুস সালিহাত",
        "kind": "button",
        "bn": "তাফসীর আমিলুস সালিহাত",
        "en": "Tafsir Amilus Salihat"
      },
      {
        "key": "তাফসীর ইবনে কাসীর",
        "kind": "button",
        "bn": "তাফসীর ইবনে কাসীর",
        "en": "Tafsir Ibn Kathir"
      },
      {
        "key": "তাফসীর আল-জালালাইন",
        "kind": "button",
        "bn": "তাফসীর আল-জালালাইন",
        "en": "Tafsir Al-Jalalayn"
      },
      {
        "key": "আরবি আয়াত",
        "kind": "button",
        "bn": "আরবি আয়াত",
        "en": "Arabic Ayah"
      },
      {
        "key": "অনুবাদ",
        "kind": "button",
        "bn": "অনুবাদ",
        "en": "Translation"
      },
      {
        "key": "আমিলুস সালিহাত",
        "kind": "text",
        "bn": "আমিলুস সালিহাত",
        "en": "Amilus Salihat"
      },
      {
        "key": "আমিলুস সালিহাত (বাংলা)",
        "kind": "text",
        "bn": "আমিলুস সালিহাত (বাংলা)",
        "en": "Amilus Salihat (BN)"
      },
      {
        "key": "অনুবাদ লিখুন",
        "kind": "button",
        "bn": "অনুবাদ লিখুন",
        "en": "Add Translation"
      },
      {
        "key": "এই আয়াতের নিজস্ব অনুবাদ পর্যায়ক্রমে যুক্ত করা হচ্ছে...",
        "kind": "text",
        "bn": "এই আয়াতের নিজস্ব অনুবাদ পর্যায়ক্রমে যুক্ত করা হচ্ছে...",
        "en": "Translation for this Ayah is being added progressively..."
      },
      {
        "key": "সংক্ষিপ্ত করুন",
        "kind": "button",
        "bn": "সংক্ষিপ্ত করুন",
        "en": "Show Less"
      },
      {
        "key": "সম্পূর্ণ তাফসীর পড়ুন",
        "kind": "text",
        "bn": "সম্পূর্ণ তাফসীর পড়ুন",
        "en": "Read Full Tafsir"
      },
      {
        "key": "পারা",
        "kind": "text",
        "bn": "পারা",
        "en": "Juz"
      },
      {
        "key": "পৃষ্ঠা",
        "kind": "text",
        "bn": "পৃষ্ঠা",
        "en": "Page"
      },
      {
        "key": "তিলাওয়াত চলছে",
        "kind": "text",
        "bn": "তিলাওয়াত চলছে",
        "en": "Reciting"
      },
      {
        "key": "তিলাওয়াত পজ করুন",
        "kind": "button",
        "bn": "তিলাওয়াত পজ করুন",
        "en": "Pause Ayah"
      },
      {
        "key": "পুনরায় শুনুন",
        "kind": "text",
        "bn": "পুনরায় শুনুন",
        "en": "Resume Ayah"
      },
      {
        "key": "এই আয়াত থেকে শুনুন",
        "kind": "input",
        "bn": "এই আয়াত থেকে শুনুন",
        "en": "Play recitation from this Ayah"
      },
      {
        "key": "বুকমার্ক সরান",
        "kind": "button",
        "bn": "বুকমার্ক সরান",
        "en": "Remove bookmark"
      },
      {
        "key": "বুকমার্ক করুন",
        "kind": "button",
        "bn": "বুকমার্ক করুন",
        "en": "Bookmark Ayah"
      },
      {
        "key": "অফলাইন অডিও সংরক্ষিত আছে (সরাতে ক্লিক করুন)",
        "kind": "button",
        "bn": "অফলাইন অডিও সংরক্ষিত আছে (সরাতে ক্লিক করুন)",
        "en": "Offline audio cached (click to remove)"
      },
      {
        "key": "অফলাইনের জন্য অডিও ক্যাশ করুন",
        "kind": "input",
        "bn": "অফলাইনের জন্য অডিও ক্যাশ করুন",
        "en": "Cache audio for offline playback"
      },
      {
        "key": "অডিও ক্যাশ",
        "kind": "input",
        "bn": "অডিও ক্যাশ",
        "en": "Cache Ayah Audio"
      },
      {
        "key": "আয়াত সম্পূর্ণ কপি করুন",
        "kind": "button",
        "bn": "আয়াত সম্পূর্ণ কপি করুন",
        "en": "Copy Ayah text and translations"
      },
      {
        "key": "কপি করুন",
        "kind": "button",
        "bn": "কপি করুন",
        "en": "Copy Ayah"
      },
      {
        "key": "আয়াত শেয়ার করুন",
        "kind": "button",
        "bn": "আয়াত শেয়ার করুন",
        "en": "Share this Ayah"
      },
      {
        "key": "আয়াত এম্বেড উইজেট কোড",
        "kind": "button",
        "bn": "আয়াত এম্বেড উইজেট কোড",
        "en": "Embed Ayah Widget"
      },
      {
        "key": "এম্বেড কোড",
        "kind": "button",
        "bn": "এম্বেড কোড",
        "en": "Embed Ayah"
      },
      {
        "key": "ব্যক্তিগত নোট যুক্ত করুন",
        "kind": "button",
        "bn": "ব্যক্তিগত নোট যুক্ত করুন",
        "en": "Add personal note"
      },
      {
        "key": "ব্যক্তিগত নোট",
        "kind": "button",
        "bn": "ব্যক্তিগত নোট",
        "en": "Personal note"
      },
      {
        "key": "আরবি পাঠ (পূর্ণ আয়াত)",
        "kind": "text",
        "bn": "আরবি পাঠ (পূর্ণ আয়াত)",
        "en": "Arabic Text (Full Ayah)"
      },
      {
        "key": "শব্দ ও রুট বিশ্লেষণ দেখতে ক্লিক করুন",
        "kind": "text",
        "bn": "শব্দ ও রুট বিশ্লেষণ দেখতে ক্লিক করুন",
        "en": "Click to view word & root occurrences"
      },
      {
        "key": "উচ্চারণ (Transliteration)",
        "kind": "button",
        "bn": "উচ্চারণ (Transliteration)",
        "en": "Transliteration"
      },
      {
        "key": "শব্দে শব্দে অনুবাদ",
        "kind": "text",
        "bn": "শব্দে শব্দে অনুবাদ",
        "en": "Word-by-Word"
      },
      {
        "key": "এই শব্দ ও এর রুট কুরআনের কোন কোন আয়াতে আছে দেখুন",
        "kind": "text",
        "bn": "এই শব্দ ও এর রুট কুরআনের কোন কোন আয়াতে আছে দেখুন",
        "en": "Click to find all Quran Ayahs containing this word & its root"
      },
      {
        "key": "শব্দের উচ্চারণ শুনুন",
        "kind": "input",
        "bn": "শব্দের উচ্চারণ শুনুন",
        "en": "Play word audio"
      },
      {
        "key": "আয়াত শুনুন",
        "kind": "button",
        "bn": "আয়াত শুনুন",
        "en": "Play Ayah"
      },
      {
        "key": "ব্যক্তিগত নোট:",
        "kind": "text",
        "bn": "ব্যক্তিগত নোট:",
        "en": "Personal Note:"
      },
      {
        "key": "সম্পাদনা",
        "kind": "button",
        "bn": "সম্পাদনা",
        "en": "Edit"
      },
      {
        "key": "তাফসীর — আমিলুস সালিহাত",
        "kind": "text",
        "bn": "তাফসীর — আমিলুস সালিহাত",
        "en": "Tafsir — Amilus Salihat"
      },
      {
        "key": "সম্পাদনাযোগ্য",
        "kind": "text",
        "bn": "সম্পাদনাযোগ্য",
        "en": "Editorial"
      },
      {
        "key": "সম্পাদনা করুন",
        "kind": "button",
        "bn": "সম্পাদনা করুন",
        "en": "Edit"
      },
      {
        "key": "বাংলায় আমিলুস সালিহাত তাফসীর লিখুন...",
        "kind": "input",
        "bn": "বাংলায় আমিলুস সালিহাত তাফসীর লিখুন...",
        "en": "Enter Amilus Salihat Tafsir in Bengali..."
      },
      {
        "key": "সংরক্ষণ করুন",
        "kind": "button",
        "bn": "সংরক্ষণ করুন",
        "en": "Save to D1"
      },
      {
        "key": "বাতিল",
        "kind": "button",
        "bn": "বাতিল",
        "en": "Cancel"
      },
      {
        "key": "এই আয়াতের আমিলুস সালিহাত তাফসীর পর্যায়ক্রমে যুক্ত করা হচ্ছে...",
        "kind": "text",
        "bn": "এই আয়াতের আমিলুস সালিহাত তাফসীর পর্যায়ক্রমে যুক্ত করা হচ্ছে...",
        "en": "Amilus Salihat Tafsir for this Ayah is being added progressively..."
      },
      {
        "key": "তাফসীর লোড হচ্ছে...",
        "kind": "text",
        "bn": "তাফসীর লোড হচ্ছে...",
        "en": "Loading tafsir..."
      },
      {
        "key": "এই আয়াতের তাফসীর পাওয়া যায়নি।",
        "kind": "text",
        "bn": "এই আয়াতের তাফসীর পাওয়া যায়নি।",
        "en": "Tafsir unavailable for this Ayah."
      },
      {
        "key": "আরবি লুকান",
        "kind": "button",
        "bn": "আরবি লুকান",
        "en": "Hide Arabic"
      },
      {
        "key": "মূল আরবি দেখুন",
        "kind": "button",
        "bn": "মূল আরবি দেখুন",
        "en": "Show Arabic"
      },
      {
        "key": "আয়াত শেয়ার টেক্সট কপি হয়েছে ✓",
        "kind": "text",
        "bn": "আয়াত শেয়ার টেক্সট কপি হয়েছে ✓",
        "en": "Share text copied ✓"
      },
      {
        "key": "আয়াতের লিংক কপি হয়েছে ✓",
        "kind": "text",
        "bn": "আয়াতের লিংক কপি হয়েছে ✓",
        "en": "Ayah link copied ✓"
      },
      {
        "key": "আয়াত বা সূরা শেয়ার করুন",
        "kind": "button",
        "bn": "আয়াত বা সূরা শেয়ার করুন",
        "en": "Share Ayah or Range"
      },
      {
        "key": "শুরুর আয়াত (From)",
        "kind": "input",
        "bn": "শুরুর আয়াত (From)",
        "en": "From Ayah"
      },
      {
        "key": "শেষ আয়াত (To)",
        "kind": "input",
        "bn": "শেষ আয়াত (To)",
        "en": "To Ayah"
      },
      {
        "key": "আরবি পাঠ",
        "kind": "button",
        "bn": "আরবি পাঠ",
        "en": "Arabic"
      },
      {
        "key": "লিংক কপি হয়েছে",
        "kind": "button",
        "bn": "লিংক কপি হয়েছে",
        "en": "Link Copied"
      },
      {
        "key": "লিংক কপি",
        "kind": "button",
        "bn": "লিংক কপি",
        "en": "Copy Link"
      },
      {
        "key": "কপি হয়েছে",
        "kind": "button",
        "bn": "কপি হয়েছে",
        "en": "Copied"
      },
      {
        "key": "টেক্সট কপি",
        "kind": "button",
        "bn": "টেক্সট কপি",
        "en": "Copy Text"
      },
      {
        "key": "শেয়ার করুন",
        "kind": "button",
        "bn": "শেয়ার করুন",
        "en": "Share"
      },
      {
        "key": "এম্বেড কোড কপি হয়েছে ✓",
        "kind": "text",
        "bn": "এম্বেড কোড কপি হয়েছে ✓",
        "en": "Embed code copied ✓"
      },
      {
        "key": "সেপিয়া / লাইট",
        "kind": "button",
        "bn": "সেপিয়া / লাইট",
        "en": "Light / Cream"
      },
      {
        "key": "ডার্ক",
        "kind": "input",
        "bn": "ডার্ক",
        "en": "Dark"
      },
      {
        "key": "শব্দে শব্দে অর্থ",
        "kind": "button",
        "bn": "শব্দে শব্দে অর্থ",
        "en": "Word-by-Word"
      },
      {
        "key": "নতুন ট্যাবে দেখুন",
        "kind": "button",
        "bn": "নতুন ট্যাবে দেখুন",
        "en": "Preview Tab"
      },
      {
        "key": "কোড কপি হয়েছে",
        "kind": "button",
        "bn": "কোড কপি হয়েছে",
        "en": "Code Copied"
      },
      {
        "key": "কোড কপি করুন",
        "kind": "button",
        "bn": "কোড কপি করুন",
        "en": "Copy Code"
      },
      {
        "key": "এই আয়াত সম্পর্কে আপনার নোট বা শিক্ষা লিখে রাখুন...",
        "kind": "input",
        "bn": "এই আয়াত সম্পর্কে আপনার নোট বা শিক্ষা লিখে রাখুন...",
        "en": "Write your personal note or reflection for this Ayah..."
      },
      {
        "key": "সংরক্ষণ হচ্ছে...",
        "kind": "button",
        "bn": "সংরক্ষণ হচ্ছে...",
        "en": "Saving..."
      },
      {
        "key": "কারী নির্বাচন করুন:",
        "kind": "input",
        "bn": "কারী নির্বাচন করুন:",
        "en": "Select Reciter:"
      },
      {
        "key": "অফলাইনে সেভ হচ্ছে...",
        "kind": "button",
        "bn": "অফলাইনে সেভ হচ্ছে...",
        "en": "Saving Offline..."
      },
      {
        "key": "অফলাইন MP3 প্রস্তুত ✓",
        "kind": "text",
        "bn": "অফলাইন MP3 প্রস্তুত ✓",
        "en": "Offline MP3 Ready ✓"
      },
      {
        "key": "অফলাইনে সেভ করুন",
        "kind": "button",
        "bn": "অফলাইনে সেভ করুন",
        "en": "Save Offline MP3"
      },
      {
        "key": "পূর্ণ সূরা MP3 ডাউনলোড",
        "kind": "button",
        "bn": "পূর্ণ সূরা MP3 ডাউনলোড",
        "en": "Download Full Surah MP3"
      },
      {
        "key": "শব্দে শব্দে হাইলাইটসহ শুনুন",
        "kind": "button",
        "bn": "শব্দে শব্দে হাইলাইটসহ শুনুন",
        "en": "Play With Word Highlight"
      }
    ]
  },
  {
    "id": "activities",
    "titleBn": "সামাজিক কার্যক্রম",
    "titleEn": "Social Activities",
    "descBn": "কার্যক্রম পেইজের শিরোনাম, ফিল্টার বাটন, কার্যক্রম কার্ড এবং স্বেচ্ছাসেবক ব্যানার",
    "descEn": "Activities page headings, pillar filter tabs, activity cards, and volunteer CTA",
    "entries": [
      {
        "key": "কুরআনের আলোকে সামাজিক কার্যক্রম",
        "kind": "text",
        "bn": "কুরআনের আলোকে সামাজিক কার্যক্রম",
        "en": "Quran-Guided Social Programs"
      },
      {
        "key": "আমিলুস সালিহাত-এর চলমান কার্যক্রমসমূহ",
        "kind": "text",
        "bn": "আমিলুস সালিহাত-এর চলমান কার্যক্রমসমূহ",
        "en": "Ongoing Activities of Amilus Salihat"
      },
      {
        "key": "আমাদের প্রতিটি মানবিক, শিক্ষা ও দাওয়াহ প্রকল্প পবিত্র কুরআনের সুস্পষ্ট নির্দেশনা ও নৈতিক ভিত্তির ওপর পরিচালিত—যাতে ব্যক্তি পরিশুদ্ধির পাশাপাশি একটি কল্যাণময় সমাজ গড়ে ওঠে।",
        "kind": "text",
        "bn": "আমাদের প্রতিটি মানবিক, শিক্ষা ও দাওয়াহ প্রকল্প পবিত্র কুরআনের সুস্পষ্ট নির্দেশনা ও নৈতিক ভিত্তির ওপর পরিচালিত—যাতে ব্যক্তি পরিশুদ্ধির পাশাপাশি একটি কল্যাণময় সমাজ গড়ে ওঠে।",
        "en": "Every humanitarian, education, and outreach initiative operates upon clear Quranic guidance and ethical accountability to uplift both individuals and communities."
      },
      {
        "key": "কার্যক্রমে অনুদান দিন",
        "kind": "button",
        "bn": "কার্যক্রমে অনুদান দিন",
        "en": "Support Our Work"
      },
      {
        "key": "সকল কার্যক্রম",
        "kind": "button",
        "bn": "সকল কার্যক্রম",
        "en": "All Programs"
      },
      {
        "key": "এই বিভাগে এখনো কোনো কার্যক্রম যুক্ত হয়নি।",
        "kind": "text",
        "bn": "এই বিভাগে এখনো কোনো কার্যক্রম যুক্ত হয়নি।",
        "en": "No activities found in this pillar yet."
      },
      {
        "key": "সূরা আন-নাহল (১৬:৯০) ও সূরা আল-মায়িদাহ (৫:২)",
        "kind": "text",
        "bn": "সূরা আন-নাহল (১৬:৯০) ও সূরা আল-মায়িদাহ (৫:২)",
        "en": "Surah An-Nahl (16:90) & Surah Al-Ma'idah (5:2)"
      },
      {
        "key": "স্বেচ্ছাসেবক হিসেবে মাঠপর্যায়ে বা কুরআন শিক্ষায় যুক্ত হতে চান?",
        "kind": "text",
        "bn": "স্বেচ্ছাসেবক হিসেবে মাঠপর্যায়ে বা কুরআন শিক্ষায় যুক্ত হতে চান?",
        "en": "Want to volunteer on the field or assist with Quran literacy?"
      },
      {
        "key": "ত্রাণ বিতরণ, মক্তব পাঠদান, কুরআনিক লেখালেখি বা কারিগরি সহযোগিতার মাধ্যমে উম্মাহর সেবায় অংশ নিন।",
        "kind": "text",
        "bn": "ত্রাণ বিতরণ, মক্তব পাঠদান, কুরআনিক লেখালেখি বা কারিগরি সহযোগিতার মাধ্যমে উম্মাহর সেবায় অংশ নিন।",
        "en": "Join our relief efforts, maktab teaching, Islamic writing, or technical volunteer teams to serve the community."
      },
      {
        "key": "স্বেচ্ছাসেবক আবেদন করুন",
        "kind": "button",
        "bn": "স্বেচ্ছাসেবক আবেদন করুন",
        "en": "Apply as Volunteer"
      },
      {
        "key": "কুরআনে দলীল দেখুন",
        "kind": "text",
        "bn": "কুরআনে দলীল দেখুন",
        "en": "View reference in Quran"
      },
      {
        "key": "আয়াত",
        "kind": "text",
        "bn": "আয়াত",
        "en": "Ayah"
      },
      {
        "key": "উপকারভোগী",
        "kind": "text",
        "bn": "উপকারভোগী",
        "en": "beneficiaries"
      },
      {
        "key": "সংক্ষিপ্ত করুন",
        "kind": "button",
        "bn": "সংক্ষিপ্ত করুন",
        "en": "Show Less"
      },
      {
        "key": "বিস্তারিত দেখুন",
        "kind": "button",
        "bn": "বিস্তারিত দেখুন",
        "en": "View Details"
      },
      {
        "key": "সহযোগিতা করুন",
        "kind": "button",
        "bn": "সহযোগিতা করুন",
        "en": "Support Cause"
      },
      {
        "key": "কুরআন শিক্ষা ও গবেষণা",
        "kind": "button",
        "bn": "কুরআন শিক্ষা ও গবেষণা",
        "en": "Quran Education & Research"
      },
      {
        "key": "মানবকল্যাণ ও সমাজসেবা",
        "kind": "button",
        "bn": "মানবকল্যাণ ও সমাজসেবা",
        "en": "Humanitarian & Social Welfare"
      },
      {
        "key": "দাওয়াহ ও নৈতিক সমাজ গঠন",
        "kind": "button",
        "bn": "দাওয়াহ ও নৈতিক সমাজ গঠন",
        "en": "Da'wah & Ethical Society"
      }
    ]
  },
  {
    "id": "donate",
    "titleBn": "অনুদান ও তহবিল",
    "titleEn": "Donate & Funds",
    "descBn": "অনুদান ফর্ম, বাংলা QR নির্দেশনা ও বাটন, রশিদ অনুসন্ধান এবং তহবিল কার্ডসমূহ",
    "descEn": "Donation form steps, Bangla QR card, payment guides, receipt lookup, and fund cards",
    "entries": [
      {
        "key": "অনুগ্রহ করে সর্বনিম্ন ৳১০ বা তার বেশি পূর্ণ সংখ্যা দিন।",
        "kind": "text",
        "bn": "অনুগ্রহ করে সর্বনিম্ন ৳১০ বা তার বেশি পূর্ণ সংখ্যা দিন।",
        "en": "Please enter a whole amount of at least BDT 10."
      },
      {
        "key": "বাংলা QR পেমেন্টের পর অনুগ্রহ করে সঠিক ট্রানজেকশন আইডি (Transaction ID) দিন।",
        "kind": "text",
        "bn": "বাংলা QR পেমেন্টের পর অনুগ্রহ করে সঠিক ট্রানজেকশন আইডি (Transaction ID) দিন।",
        "en": "Please enter the valid Transaction ID after completing your Bangla QR payment."
      },
      {
        "key": "অনুদান সাবমিট করা যায়নি।",
        "kind": "text",
        "bn": "অনুদান সাবমিট করা যায়নি।",
        "en": "Could not submit donation."
      },
      {
        "key": "তথ্য পাওয়া যায়নি।",
        "kind": "text",
        "bn": "তথ্য পাওয়া যায়নি।",
        "en": "No records found."
      },
      {
        "key": "কুরআনের আলোকে দান ও সমাজকল্যাণ তহবিল",
        "kind": "text",
        "bn": "কুরআনের আলোকে দান ও সমাজকল্যাণ তহবিল",
        "en": "Quran-Guided Charity & Welfare Funds"
      },
      {
        "key": "আপনার অনুদান ও সাদাকায়ে জারিয়া প্রদান করুন",
        "kind": "text",
        "bn": "আপনার অনুদান ও সাদাকায়ে জারিয়া প্রদান করুন",
        "en": "Contribute Your Donation & Sadaqah Jariyah"
      },
      {
        "key": "যাকাত, সদকা, এতিম-বিধবা সহায়তা, কুরআন শিক্ষা ও দুর্যোগ ত্রাণে কুরআনের নির্ধারিত খাতে স্বচ্ছতার সাথে অনুদান নথিভুক্ত করুন।",
        "kind": "text",
        "bn": "যাকাত, সদকা, এতিম-বিধবা সহায়তা, কুরআন শিক্ষা ও দুর্যোগ ত্রাণে কুরআনের নির্ধারিত খাতে স্বচ্ছতার সাথে অনুদান নথিভুক্ত করুন।",
        "en": "Transparently contribute Zakat, Sadaqah, orphan care, Quran education, and disaster relief across Quranically designated funds."
      },
      {
        "key": "মোট গৃহীত তহবিল",
        "kind": "text",
        "bn": "মোট গৃহীত তহবিল",
        "en": "Total Raised"
      },
      {
        "key": "জাযাকাল্লাহু খাইরান! অনুদান রশিদ তৈরি হয়েছে",
        "kind": "text",
        "bn": "জাযাকাল্লাহু খাইরান! অনুদান রশিদ তৈরি হয়েছে",
        "en": "JazakAllahu Khayran! Donation Receipt Generated"
      },
      {
        "key": "Cloudflare D1 ডাটাবেসে নিরাপদে সংরক্ষিত হয়েছে",
        "kind": "text",
        "bn": "Cloudflare D1 ডাটাবেসে নিরাপদে সংরক্ষিত হয়েছে",
        "en": "Securely saved to Cloudflare D1 database"
      },
      {
        "key": "রশিদ নম্বর (Receipt)",
        "kind": "text",
        "bn": "রশিদ নম্বর (Receipt)",
        "en": "Receipt Number"
      },
      {
        "key": "কপি হয়েছে",
        "kind": "button",
        "bn": "কপি হয়েছে",
        "en": "Copied"
      },
      {
        "key": "কপি",
        "kind": "button",
        "bn": "কপি",
        "en": "Copy"
      },
      {
        "key": "তহবিল:",
        "kind": "button",
        "bn": "তহবিল:",
        "en": "Fund:"
      },
      {
        "key": "পরিমাণ:",
        "kind": "text",
        "bn": "পরিমাণ:",
        "en": "Amount:"
      },
      {
        "key": "দাতা:",
        "kind": "text",
        "bn": "দাতা:",
        "en": "Donor:"
      },
      {
        "key": "মাধ্যম:",
        "kind": "text",
        "bn": "মাধ্যম:",
        "en": "Method:"
      },
      {
        "key": "স্ট্যাটাস:",
        "kind": "text",
        "bn": "স্ট্যাটাস:",
        "en": "Status:"
      },
      {
        "key": "আরেকটি অনুদান দিন",
        "kind": "button",
        "bn": "আরেকটি অনুদান দিন",
        "en": "Make Another Donation"
      },
      {
        "key": "কার্যক্রম দেখুন",
        "kind": "button",
        "bn": "কার্যক্রম দেখুন",
        "en": "View Activities"
      },
      {
        "key": "১. অনুদান তহবিল নির্বাচন করুন *",
        "kind": "input",
        "bn": "১. অনুদান তহবিল নির্বাচন করুন *",
        "en": "1. Select Donation Fund *"
      },
      {
        "key": "সূরা",
        "kind": "text",
        "bn": "সূরা",
        "en": "Surah"
      },
      {
        "key": "২. অনুদানের ধরন (Frequency)",
        "kind": "input",
        "bn": "২. অনুদানের ধরন (Frequency)",
        "en": "2. Donation Frequency"
      },
      {
        "key": "৩. অনুদানের পরিমাণ (৳) *",
        "kind": "input",
        "bn": "৩. অনুদানের পরিমাণ (৳) *",
        "en": "3. Donation Amount (BDT) *"
      },
      {
        "key": "অন্য পরিমাণ লিখুন",
        "kind": "input",
        "bn": "অন্য পরিমাণ লিখুন",
        "en": "Enter custom amount"
      },
      {
        "key": "অনুদানের পরিমাণ",
        "kind": "input",
        "bn": "অনুদানের পরিমাণ",
        "en": "Donation amount in BDT"
      },
      {
        "key": "দাতার নাম (ঐচ্ছিক)",
        "kind": "input",
        "bn": "দাতার নাম (ঐচ্ছিক)",
        "en": "Donor Name (Optional)"
      },
      {
        "key": "আপনার নাম বা নাম প্রকাশে অনিচ্ছুক",
        "kind": "input",
        "bn": "আপনার নাম বা নাম প্রকাশে অনিচ্ছুক",
        "en": "Your name or remain anonymous"
      },
      {
        "key": "মোবাইল নম্বর / ইমেইল *",
        "kind": "input",
        "bn": "মোবাইল নম্বর / ইমেইল *",
        "en": "Mobile Number / Email *"
      },
      {
        "key": "017XXXXXXXX বা email@example.com",
        "kind": "input",
        "bn": "017XXXXXXXX বা email@example.com",
        "en": "017XXXXXXXX or email@example.com"
      },
      {
        "key": "পেমেন্ট মাধ্যম",
        "kind": "input",
        "bn": "পেমেন্ট মাধ্যম",
        "en": "Payment Method"
      },
      {
        "key": "ট্রানজেকশন আইডি / রেফারেন্স (ঐচ্ছিক)",
        "kind": "input",
        "bn": "ট্রানজেকশন আইডি / রেফারেন্স (ঐচ্ছিক)",
        "en": "Transaction ID / Reference (Optional)"
      },
      {
        "key": "যেমন: TrxID 9X7A...",
        "kind": "input",
        "bn": "যেমন: TrxID 9X7A...",
        "en": "e.g. TrxID 9X7A..."
      },
      {
        "key": "দোয়া বা বিশেষ নোট (ঐচ্ছিক)",
        "kind": "input",
        "bn": "দোয়া বা বিশেষ নোট (ঐচ্ছিক)",
        "en": "Dua or Special Note (Optional)"
      },
      {
        "key": "যেকোনো নির্দেশনা বা সাদাকায়ে জারিয়ার উদ্দেশ্য লিখুন...",
        "kind": "input",
        "bn": "যেকোনো নির্দেশনা বা সাদাকায়ে জারিয়ার উদ্দেশ্য লিখুন...",
        "en": "Write any instructions or intention for this Sadaqah..."
      },
      {
        "key": "সংরক্ষণ হচ্ছে...",
        "kind": "button",
        "bn": "সংরক্ষণ হচ্ছে...",
        "en": "Saving..."
      },
      {
        "key": "অনুদান নিশ্চিত করুন ও রশিদ নিন",
        "kind": "button",
        "bn": "অনুদান নিশ্চিত করুন ও রশিদ নিন",
        "en": "Confirm Donation & Get Receipt"
      },
      {
        "key": "কুরআনিক দলীল ও তহবিল তথ্য",
        "kind": "button",
        "bn": "কুরআনিক দলীল ও তহবিল তথ্য",
        "en": "Quranic Evidence & Fund Details"
      },
      {
        "key": "পড়ুন →",
        "kind": "text",
        "bn": "পড়ুন →",
        "en": "Read →"
      },
      {
        "key": "স্বচ্ছতা ও আমানতদারিতা নীতি",
        "kind": "text",
        "bn": "স্বচ্ছতা ও আমানতদারিতা নীতি",
        "en": "Transparency & Stewardship Policy"
      },
      {
        "key": "প্রতিটি তহবিলের অর্থ কুরআনের নির্ধারিত খাত অনুযায়ী (যাকাতের জন্য ৯:৬০) পৃথকভাবে সংরক্ষণ ও ব্যয় করা হয়।",
        "kind": "text",
        "bn": "প্রতিটি তহবিলের অর্থ কুরআনের নির্ধারিত খাত অনুযায়ী (যাকাতের জন্য ৯:৬০) পৃথকভাবে সংরক্ষণ ও ব্যয় করা হয়।",
        "en": "Every fund is maintained and distributed separately according to Quranic stewardship rules (9:60 for Zakat)."
      },
      {
        "key": "আপনার অনুদানের ইতিহাস ও রশিদ দেখুন",
        "kind": "text",
        "bn": "আপনার অনুদানের ইতিহাস ও রশিদ দেখুন",
        "en": "Check Your Donation History & Receipts"
      },
      {
        "key": "পূর্বে যে মোবাইল নম্বর বা ইমেইল দিয়ে অনুদান দিয়েছেন, সেটি লিখে আপনার রশিদ ও যাচাইয়ের অবস্থা দেখুন।",
        "kind": "text",
        "bn": "পূর্বে যে মোবাইল নম্বর বা ইমেইল দিয়ে অনুদান দিয়েছেন, সেটি লিখে আপনার রশিদ ও যাচাইয়ের অবস্থা দেখুন।",
        "en": "Enter the phone number or email you used previously to look up your receipts and verification status."
      },
      {
        "key": "মোবাইল বা ইমেইল...",
        "kind": "input",
        "bn": "মোবাইল বা ইমেইল...",
        "en": "Phone or email..."
      },
      {
        "key": "দাতার মোবাইল বা ইমেইল",
        "kind": "input",
        "bn": "দাতার মোবাইল বা ইমেইল",
        "en": "Donor phone number or email"
      },
      {
        "key": "খুঁজুন",
        "kind": "button",
        "bn": "খুঁজুন",
        "en": "Search"
      },
      {
        "key": "এই নম্বর বা ইমেইলে এখনো কোনো অনুদান পাওয়া যায়নি।",
        "kind": "text",
        "bn": "এই নম্বর বা ইমেইলে এখনো কোনো অনুদান পাওয়া যায়নি।",
        "en": "No donations found for this phone number or email yet."
      },
      {
        "key": "সকল অনুদান তহবিলসমূহ",
        "kind": "text",
        "bn": "সকল অনুদান তহবিলসমূহ",
        "en": "All Donation Funds"
      },
      {
        "key": "যেকোনো তহবিল নির্বাচন করে সরাসরি দান করতে পারেন।",
        "kind": "text",
        "bn": "যেকোনো তহবিল নির্বাচন করে সরাসরি দান করতে পারেন।",
        "en": "Select any fund below to contribute directly."
      },
      {
        "key": "বিকাশ Send Money / Payment নির্দেশনা: ফর্ম সাবমিট করার পর প্রদত্ত রশিদ নম্বর ও আপনার ট্রানজেকশন আইডি (TrxID) সংরক্ষণ করুন।",
        "kind": "button",
        "bn": "বিকাশ Send Money / Payment নির্দেশনা: ফর্ম সাবমিট করার পর প্রদত্ত রশিদ নম্বর ও আপনার ট্রানজেকশন আইডি (TrxID) সংরক্ষণ করুন।",
        "en": "bKash Transfer Guide: Keep your receipt number and Transaction ID (TrxID) handy after submitting the donation form."
      },
      {
        "key": "নগদ (Nagad) ট্রান্সফার নির্দেশনা: পেমেন্ট শেষে TrxID দিলে অ্যাডমিন দ্রুত যাচাই করে রশিদ আপডেট করবেন।",
        "kind": "button",
        "bn": "নগদ (Nagad) ট্রান্সফার নির্দেশনা: পেমেন্ট শেষে TrxID দিলে অ্যাডমিন দ্রুত যাচাই করে রশিদ আপডেট করবেন।",
        "en": "Nagad Transfer Guide: Submit your TrxID after payment so admins can promptly verify and update your receipt."
      },
      {
        "key": "রকেট (Rocket) ট্রান্সফার নির্দেশনা: আপনার ট্রানজেকশন নম্বরটি নিচে লিখুন অথবা অঙ্গীকার রশিদ রাখুন।",
        "kind": "button",
        "bn": "রকেট (Rocket) ট্রান্সফার নির্দেশনা: আপনার ট্রানজেকশন নম্বরটি নিচে লিখুন অথবা অঙ্গীকার রশিদ রাখুন।",
        "en": "Rocket Transfer Guide: Enter your transaction reference below or submit as a pledged donation receipt."
      },
      {
        "key": "বাংলা QR নির্দেশনা: নিচের Bangla QR কোডটি যেকোনো ব্যাংক বা বিকাশ, নগদ, রকেট ও উপায় অ্যাপ থেকে স্ক্যান করে পেমেন্টের পর ট্রানজেকশন আইডি (Transaction ID) দিন।",
        "kind": "button",
        "bn": "বাংলা QR নির্দেশনা: নিচের Bangla QR কোডটি যেকোনো ব্যাংক বা বিকাশ, নগদ, রকেট ও উপায় অ্যাপ থেকে স্ক্যান করে পেমেন্টের পর ট্রানজেকশন আইডি (Transaction ID) দিন।",
        "en": "Bangla QR Guide: Scan the Bangla QR below using any Bank or MFS app (bKash, Nagad, Rocket, Upay), then enter your Transaction ID."
      },
      {
        "key": "ব্যাংক ট্রান্সফার (ইসলামী ব্যাংকিং): ট্রান্সফার রেফারেন্স বা স্লিপ নম্বর নিচে উল্লেখ করুন।",
        "kind": "button",
        "bn": "ব্যাংক ট্রান্সফার (ইসলামী ব্যাংকিং): ট্রান্সফার রেফারেন্স বা স্লিপ নম্বর নিচে উল্লেখ করুন।",
        "en": "Bank Transfer (Islamic Banking): Mention your bank transfer reference or deposit slip number below."
      },
      {
        "key": "অঙ্গীকার ভিত্তিক দান: এই অপশনে এখনই রশিদ তৈরি হবে এবং আমাদের স্বেচ্ছাসেবক টিম আপনার সাথে যোগাযোগ করবে।",
        "kind": "button",
        "bn": "অঙ্গীকার ভিত্তিক দান: এই অপশনে এখনই রশিদ তৈরি হবে এবং আমাদের স্বেচ্ছাসেবক টিম আপনার সাথে যোগাযোগ করবে।",
        "en": "Pledged Donation: Generates a pledge receipt immediately, and our volunteer coordination team will follow up with you."
      },
      {
        "key": "এককালীন",
        "kind": "button",
        "bn": "এককালীন",
        "en": "One-Time"
      },
      {
        "key": "দৈনিক (নিয়মিত)",
        "kind": "button",
        "bn": "দৈনিক (নিয়মিত)",
        "en": "Daily (Recurring)"
      },
      {
        "key": "মাসিক (নিয়মিত)",
        "kind": "button",
        "bn": "মাসিক (নিয়মিত)",
        "en": "Monthly (Recurring)"
      },
      {
        "key": "কুরআনে আয়াতটি পড়ুন",
        "kind": "text",
        "bn": "কুরআনে আয়াতটি পড়ুন",
        "en": "Read this ayah in the Quran"
      },
      {
        "key": "সংগৃহীত:",
        "kind": "text",
        "bn": "সংগৃহীত:",
        "en": "Raised:"
      },
      {
        "key": "লক্ষ্য:",
        "kind": "text",
        "bn": "লক্ষ্য:",
        "en": "Goal:"
      },
      {
        "key": "নির্বাচিত তহবিল",
        "kind": "button",
        "bn": "নির্বাচিত তহবিল",
        "en": "Selected Fund"
      },
      {
        "key": "এই তহবিলে দান করুন",
        "kind": "button",
        "bn": "এই তহবিলে দান করুন",
        "en": "Donate to This Fund"
      },
      {
        "key": "দান করুন",
        "kind": "button",
        "bn": "দান করুন",
        "en": "Donate"
      },
      {
        "key": "আমিলুস সালিহাত অনুদান তহবিল",
        "kind": "text",
        "bn": "আমিলুস সালিহাত অনুদান তহবিল",
        "en": "Amilus Salihat Donation Fund"
      },
      {
        "key": "বাংলা QR (Bangla QR)",
        "kind": "text",
        "bn": "বাংলা QR (Bangla QR)",
        "en": "Bangla QR Payment"
      },
      {
        "key": "আমিলুস সালিহাত | Amilus Salihat",
        "kind": "text",
        "bn": "আমিলুস সালিহাত | Amilus Salihat",
        "en": "Amilus Salihat Foundation"
      },
      {
        "key": "সকল ব্যাংক ও MFS সমর্থিত",
        "kind": "text",
        "bn": "সকল ব্যাংক ও MFS সমর্থিত",
        "en": "All Banks & MFS Supported"
      },
      {
        "key": "অনুগ্রহ করে প্রথমে একটি অনুদান তহবিল নির্বাচন করুন।",
        "kind": "text",
        "bn": "অনুগ্রহ করে প্রথমে একটি অনুদান তহবিল নির্বাচন করুন।",
        "en": "Please select a donation fund first."
      },
      {
        "key": "ডাইনামিক বাংলা QR তৈরি করতে উপরে কমপক্ষে ৳১০ পরিমাণ দিন।",
        "kind": "text",
        "bn": "ডাইনামিক বাংলা QR তৈরি করতে উপরে কমপক্ষে ৳১০ পরিমাণ দিন।",
        "en": "Enter an amount of at least BDT 10 above to generate the Bangla QR."
      },
      {
        "key": "তৈরি হচ্ছে...",
        "kind": "button",
        "bn": "তৈরি হচ্ছে...",
        "en": "Preparing QR..."
      },
      {
        "key": "QR ডাউনলোড করুন",
        "kind": "button",
        "bn": "QR ডাউনলোড করুন",
        "en": "Download QR"
      },
      {
        "key": "সমর্থিত পেমেন্ট অ্যাপসমূহ",
        "kind": "text",
        "bn": "সমর্থিত পেমেন্ট অ্যাপসমূহ",
        "en": "Supported Payment Apps"
      },
      {
        "key": "যেকোনো ব্যাংক অ্যাপ অথবা বিকাশ, নগদ, রকেট ও উপায় অ্যাপ থেকে 'Scan QR' ব্যবহার করে পেমেন্ট সম্পন্ন করুন।",
        "kind": "text",
        "bn": "যেকোনো ব্যাংক অ্যাপ অথবা বিকাশ, নগদ, রকেট ও উপায় অ্যাপ থেকে 'Scan QR' ব্যবহার করে পেমেন্ট সম্পন্ন করুন।",
        "en": "Scan using any Bank app or bKash, Nagad, Rocket, and Upay app ('Scan QR') to complete your payment."
      },
      {
        "key": "অনুদান নিশ্চিত করার আগে উপরে আপনার সঠিক মোবাইল নম্বর বা ইমেইল দিন।",
        "kind": "text",
        "bn": "অনুদান নিশ্চিত করার আগে উপরে আপনার সঠিক মোবাইল নম্বর বা ইমেইল দিন।",
        "en": "Please enter your mobile number or email above before confirming the donation."
      },
      {
        "key": "ট্রানজেকশন আইডি (Transaction ID) *",
        "kind": "input",
        "bn": "ট্রানজেকশন আইডি (Transaction ID) *",
        "en": "Transaction ID *"
      },
      {
        "key": "যেমন: 9X7A2B4C বা ব্যাংক ট্রানজেকশন রেফারেন্স",
        "kind": "input",
        "bn": "যেমন: 9X7A2B4C বা ব্যাংক ট্রানজেকশন রেফারেন্স",
        "en": "e.g. TrxID 9X7A2B4C or Bank reference"
      },
      {
        "key": "ট্রানজেকশন আইডি যুক্ত হয়েছে — এখন নিচের 'অনুদান নিশ্চিত করুন' বাটনে ক্লিক করুন।",
        "kind": "text",
        "bn": "ট্রানজেকশন আইডি যুক্ত হয়েছে — এখন নিচের 'অনুদান নিশ্চিত করুন' বাটনে ক্লিক করুন।",
        "en": "Transaction ID added — click 'Confirm Donation' below to finish."
      }
    ]
  },
  {
    "id": "articles",
    "titleBn": "প্রবন্ধ ও ব্লগ",
    "titleEn": "Articles & Post Detail",
    "descBn": "ব্লগ তালিকা, বিষয়/ট্যাগ ফিল্টার, শেয়ার বাটন এবং পাঠক মন্তব্য ফর্ম ও বাটনসমূহ",
    "descEn": "Blog list, category/tag filters, social share buttons, and reader comments form",
    "entries": [
      {
        "key": "আমিলুস সালিহাত ব্লগ ও প্রবন্ধ",
        "kind": "text",
        "bn": "আমিলুস সালিহাত ব্লগ ও প্রবন্ধ",
        "en": "Amilus Salihat Blog & Articles"
      },
      {
        "key": "কুরআনিক রিফ্লেকশন ও ইসলামী প্রবন্ধ",
        "kind": "text",
        "bn": "কুরআনিক রিফ্লেকশন ও ইসলামী প্রবন্ধ",
        "en": "Quranic Reflections & Islamic Essays"
      },
      {
        "key": "তাফসীর ভাবনা, শব্দে শব্দে কুরআন শিক্ষার পদ্ধতি এবং দৈনন্দিন আমল বিষয়ে গবেষণামূলক লেখা।",
        "kind": "text",
        "bn": "তাফসীর ভাবনা, শব্দে শব্দে কুরআন শিক্ষার পদ্ধতি এবং দৈনন্দিন আমল বিষয়ে গবেষণামূলক লেখা।",
        "en": "Thoughtful articles on Tadabbur, word-by-word Quran study methods, and practical righteous action."
      },
      {
        "key": "প্রবন্ধ খুঁজুন...",
        "kind": "input",
        "bn": "প্রবন্ধ খুঁজুন...",
        "en": "Search articles..."
      },
      {
        "key": "সকল বিষয়",
        "kind": "button",
        "bn": "সকল বিষয়",
        "en": "All Topics"
      },
      {
        "key": "ট্যাগ:",
        "kind": "button",
        "bn": "ট্যাগ:",
        "en": "Tags:"
      },
      {
        "key": "সব ট্যাগ",
        "kind": "button",
        "bn": "সব ট্যাগ",
        "en": "All Tags"
      },
      {
        "key": "এই বিভাগে এখনো কোনো প্রকাশিত প্রবন্ধ নেই।",
        "kind": "text",
        "bn": "এই বিভাগে এখনো কোনো প্রকাশিত প্রবন্ধ নেই।",
        "en": "No published articles found in this category yet."
      },
      {
        "key": "মিনিট",
        "kind": "text",
        "bn": "মিনিট",
        "en": "min read"
      },
      {
        "key": "অনুগ্রহ করে আপনার নাম লিখুন (কমপক্ষে ২ অক্ষর)।",
        "kind": "text",
        "bn": "অনুগ্রহ করে আপনার নাম লিখুন (কমপক্ষে ২ অক্ষর)।",
        "en": "Please enter your name (min 2 chars)."
      },
      {
        "key": "মন্তব্য কমপক্ষে ৩ অক্ষরের হতে হবে।",
        "kind": "text",
        "bn": "মন্তব্য কমপক্ষে ৩ অক্ষরের হতে হবে।",
        "en": "Comment must be at least 3 characters."
      },
      {
        "key": "স্প্যাম যাচাইয়ের জন্য যোগফলটি লিখুন।",
        "kind": "text",
        "bn": "স্প্যাম যাচাইয়ের জন্য যোগফলটি লিখুন।",
        "en": "Please solve the verification sum."
      },
      {
        "key": "মন্তব্য জমা দেয়া যায়নি। আবার চেষ্টা করুন।",
        "kind": "text",
        "bn": "মন্তব্য জমা দেয়া যায়নি। আবার চেষ্টা করুন।",
        "en": "Could not post comment."
      },
      {
        "key": "আপনার মন্তব্য সফলভাবে প্রকাশিত হয়েছে!",
        "kind": "text",
        "bn": "আপনার মন্তব্য সফলভাবে প্রকাশিত হয়েছে!",
        "en": "Your comment has been published!"
      },
      {
        "key": "নেটওয়ার্ক ত্রুটি — অনুগ্রহ করে আবার চেষ্টা করুন।",
        "kind": "text",
        "bn": "নেটওয়ার্ক ত্রুটি — অনুগ্রহ করে আবার চেষ্টা করুন।",
        "en": "Network error while posting."
      },
      {
        "key": "এই মন্তব্যটি স্থায়ীভাবে মুছে ফেলতে চান?",
        "kind": "text",
        "bn": "এই মন্তব্যটি স্থায়ীভাবে মুছে ফেলতে চান?",
        "en": "Delete this comment permanently?"
      },
      {
        "key": "মন্তব্য মুছতে ব্যর্থ।",
        "kind": "text",
        "bn": "মন্তব্য মুছতে ব্যর্থ।",
        "en": "Delete failed."
      },
      {
        "key": "প্রবন্ধটি পাওয়া যায়নি",
        "kind": "text",
        "bn": "প্রবন্ধটি পাওয়া যায়নি",
        "en": "Article Not Found"
      },
      {
        "key": "প্রবন্ধ তালিকায় ফিরুন",
        "kind": "button",
        "bn": "প্রবন্ধ তালিকায় ফিরুন",
        "en": "Back to Articles"
      },
      {
        "key": "সকল প্রবন্ধে ফিরুন",
        "kind": "button",
        "bn": "সকল প্রবন্ধে ফিরুন",
        "en": "Back to All Articles"
      },
      {
        "key": "প্রবন্ধ সম্পাদনা",
        "kind": "button",
        "bn": "প্রবন্ধ সম্পাদনা",
        "en": "Edit Article"
      },
      {
        "key": "অপ্রকাশিত খসড়া",
        "kind": "text",
        "bn": "অপ্রকাশিত খসড়া",
        "en": "Unpublished Draft"
      },
      {
        "key": "মিনিট পাঠ",
        "kind": "text",
        "bn": "মিনিট পাঠ",
        "en": "min read"
      },
      {
        "key": "প্রবন্ধটি শেয়ার করুন",
        "kind": "input",
        "bn": "প্রবন্ধটি শেয়ার করুন",
        "en": "Share this article"
      },
      {
        "key": "বন্ধু ও পরিবারের মাঝে কল্যাণের বার্তা ছড়িয়ে দিন",
        "kind": "text",
        "bn": "বন্ধু ও পরিবারের মাঝে কল্যাণের বার্তা ছড়িয়ে দিন",
        "en": "Spread beneficial knowledge with others"
      },
      {
        "key": "ফেসবুকে শেয়ার করুন",
        "kind": "text",
        "bn": "ফেসবুকে শেয়ার করুন",
        "en": "Share on Facebook"
      },
      {
        "key": "হোয়াটসঅ্যাপে শেয়ার করুন",
        "kind": "text",
        "bn": "হোয়াটসঅ্যাপে শেয়ার করুন",
        "en": "Share on WhatsApp"
      },
      {
        "key": "টেলিগ্রামে শেয়ার করুন",
        "kind": "text",
        "bn": "টেলিগ্রামে শেয়ার করুন",
        "en": "Share on Telegram"
      },
      {
        "key": "ইমেইলে শেয়ার করুন",
        "kind": "text",
        "bn": "ইমেইলে শেয়ার করুন",
        "en": "Share via Email"
      },
      {
        "key": "লিংক কপি করুন",
        "kind": "button",
        "bn": "লিংক কপি করুন",
        "en": "Copy link"
      },
      {
        "key": "কপি হয়েছে!",
        "kind": "button",
        "bn": "কপি হয়েছে!",
        "en": "Copied!"
      },
      {
        "key": "কপি হয়েছে",
        "kind": "button",
        "bn": "কপি হয়েছে",
        "en": "Copied"
      },
      {
        "key": "লিংক কপি",
        "kind": "button",
        "bn": "লিংক কপি",
        "en": "Copy Link"
      },
      {
        "key": "পাঠক মন্তব্য",
        "kind": "input",
        "bn": "পাঠক মন্তব্য",
        "en": "Visitor Comments"
      },
      {
        "key": "পাঠক মন্তব্য ও মতামত",
        "kind": "text",
        "bn": "পাঠক মন্তব্য ও মতামত",
        "en": "Reader Comments & Discussion"
      },
      {
        "key": "আপনার গঠনমূলক মতামত, প্রশ্ন বা উপলব্ধি শেয়ার করুন",
        "kind": "text",
        "bn": "আপনার গঠনমূলক মতামত, প্রশ্ন বা উপলব্ধি শেয়ার করুন",
        "en": "Share your reflections, questions, or feedback on this post"
      },
      {
        "key": "আপনার নাম *",
        "kind": "input",
        "bn": "আপনার নাম *",
        "en": "Your Name *"
      },
      {
        "key": "যেমন: আব্দুর রহমান",
        "kind": "input",
        "bn": "যেমন: আব্দুর রহমান",
        "en": "e.g. Abdur Rahman"
      },
      {
        "key": "ইমেইল (ঐচ্ছিক — গোপন থাকবে)",
        "kind": "input",
        "bn": "ইমেইল (ঐচ্ছিক — গোপন থাকবে)",
        "en": "Email (Optional — Kept Private)"
      },
      {
        "key": "আপনার মন্তব্য *",
        "kind": "input",
        "bn": "আপনার মন্তব্য *",
        "en": "Your Comment *"
      },
      {
        "key": "পোস্টটি সম্পর্কে আপনার মতামত বা প্রশ্ন লিখুন...",
        "kind": "input",
        "bn": "পোস্টটি সম্পর্কে আপনার মতামত বা প্রশ্ন লিখুন...",
        "en": "Write your comment or reflection about this article..."
      },
      {
        "key": "স্প্যাম যাচাই (যোগফল লিখুন) *",
        "kind": "text",
        "bn": "স্প্যাম যাচাই (যোগফল লিখুন) *",
        "en": "Spam Check (Add the numbers) *"
      },
      {
        "key": "উত্তর",
        "kind": "input",
        "bn": "উত্তর",
        "en": "Sum"
      },
      {
        "key": "দুটি সংখ্যার যোগফল",
        "kind": "input",
        "bn": "দুটি সংখ্যার যোগফল",
        "en": "Sum of the two numbers"
      },
      {
        "key": "নতুন যোগফল আনুন",
        "kind": "button",
        "bn": "নতুন যোগফল আনুন",
        "en": "New numbers"
      },
      {
        "key": "যাচাই লোড হচ্ছে...",
        "kind": "button",
        "bn": "যাচাই লোড হচ্ছে...",
        "en": "Loading verification..."
      },
      {
        "key": "জমা হচ্ছে...",
        "kind": "button",
        "bn": "জমা হচ্ছে...",
        "en": "Posting..."
      },
      {
        "key": "মন্তব্য প্রকাশ করুন",
        "kind": "button",
        "bn": "মন্তব্য প্রকাশ করুন",
        "en": "Post Comment"
      },
      {
        "key": "এখনো কোনো মন্তব্য নেই। প্রথম মন্তব্যটি আপনিই করুন!",
        "kind": "text",
        "bn": "এখনো কোনো মন্তব্য নেই। প্রথম মন্তব্যটি আপনিই করুন!",
        "en": "No comments yet. Be the first reader to share a reflection!"
      },
      {
        "key": "মন্তব্য মুছুন",
        "kind": "input",
        "bn": "মন্তব্য মুছুন",
        "en": "Delete comment"
      },
      {
        "key": "মুছুন",
        "kind": "input",
        "bn": "মুছুন",
        "en": "Delete"
      }
    ]
  },
  {
    "id": "membership",
    "titleBn": "সদস্যপদ ও স্বেচ্ছাসেবা",
    "titleEn": "Membership & Volunteer",
    "descBn": "সদস্য নিবন্ধন, লগইন, স্বেচ্ছাসেবক ফর্ম, নিউজলেটার ও মেম্বারশিপ স্তরের টেক্সট ও বাটন",
    "descEn": "Member auth forms, volunteer registration fields, newsletter, and tier cards",
    "entries": [
      {
        "key": "সাইন-ইন সম্পন্ন করা যায়নি।",
        "kind": "text",
        "bn": "সাইন-ইন সম্পন্ন করা যায়নি।",
        "en": "Authentication failed."
      },
      {
        "key": "আবেদন জমা দেওয়া যায়নি।",
        "kind": "text",
        "bn": "আবেদন জমা দেওয়া যায়নি।",
        "en": "Could not submit volunteer application."
      },
      {
        "key": "আমাদের সাথে যুক্ত হোন • সদস্যপদ ও স্বেচ্ছাসেবা",
        "kind": "text",
        "bn": "আমাদের সাথে যুক্ত হোন • সদস্যপদ ও স্বেচ্ছাসেবা",
        "en": "Join Us • Membership & Volunteering"
      },
      {
        "key": "আমিলুস সালিহাত কমিউনিটি ও স্বেচ্ছাসেবক পোর্টাল",
        "kind": "text",
        "bn": "আমিলুস সালিহাত কমিউনিটি ও স্বেচ্ছাসেবক পোর্টাল",
        "en": "Amilus Salihat Community & Volunteer Portal"
      },
      {
        "key": "সদস্য অ্যাকাউন্ট তৈরি করে কুরআনের আয়াত বুকমার্ক সংরক্ষণ করুন, স্বেচ্ছাসেবক হিসেবে মাঠপর্যায়ে যুক্ত হোন অথবা নিয়মিত দাতা হিসেবে অংশ নিন।",
        "kind": "text",
        "bn": "সদস্য অ্যাকাউন্ট তৈরি করে কুরআনের আয়াত বুকমার্ক সংরক্ষণ করুন, স্বেচ্ছাসেবক হিসেবে মাঠপর্যায়ে যুক্ত হোন অথবা নিয়মিত দাতা হিসেবে অংশ নিন।",
        "en": "Create a member account to save Quran verse bookmarks across devices, volunteer in grassroots welfare efforts, or become a recurring giver."
      },
      {
        "key": "সদস্য ও বুকমার্ক",
        "kind": "button",
        "bn": "সদস্য ও বুকমার্ক",
        "en": "Member & Bookmarks"
      },
      {
        "key": "স্বেচ্ছাসেবক আবেদন",
        "kind": "button",
        "bn": "স্বেচ্ছাসেবক আবেদন",
        "en": "Volunteer Application"
      },
      {
        "key": "নিয়মিত দাতা হোন",
        "kind": "button",
        "bn": "নিয়মিত দাতা হোন",
        "en": "Become Regular Donor"
      },
      {
        "key": "স্বেচ্ছাসেবক নিবন্ধন (Volunteer Registration)",
        "kind": "text",
        "bn": "স্বেচ্ছাসেবক নিবন্ধন (Volunteer Registration)",
        "en": "Volunteer Registration"
      },
      {
        "key": "কুরআনের আলোকে মানবকল্যাণমূলক কাজে অংশ নিতে আপনার তথ্য Cloudflare D1-এ জমা দিন।",
        "kind": "text",
        "bn": "কুরআনের আলোকে মানবকল্যাণমূলক কাজে অংশ নিতে আপনার তথ্য Cloudflare D1-এ জমা দিন।",
        "en": "Submit your details to serve alongside our relief, education, and outreach teams."
      },
      {
        "key": "পূর্ণ নাম *",
        "kind": "input",
        "bn": "পূর্ণ নাম *",
        "en": "Full Name *"
      },
      {
        "key": "আপনার নাম",
        "kind": "input",
        "bn": "আপনার নাম",
        "en": "Your full name"
      },
      {
        "key": "মোবাইল নম্বর *",
        "kind": "input",
        "bn": "মোবাইল নম্বর *",
        "en": "Mobile Number *"
      },
      {
        "key": "ইমেইল *",
        "kind": "input",
        "bn": "ইমেইল *",
        "en": "Email *"
      },
      {
        "key": "জেলা / এলাকা",
        "kind": "input",
        "bn": "জেলা / এলাকা",
        "en": "District / Area"
      },
      {
        "key": "যেমন: ঢাকা / সিলেট",
        "kind": "input",
        "bn": "যেমন: ঢাকা / সিলেট",
        "en": "e.g., Dhaka / Sylhet"
      },
      {
        "key": "কাজের আগ্রহ (Role)",
        "kind": "input",
        "bn": "কাজের আগ্রহ (Role)",
        "en": "Preferred Role"
      },
      {
        "key": "দুর্যোগ ত্রাণ ও মাঠপর্যায়ের সেবা",
        "kind": "text",
        "bn": "দুর্যোগ ত্রাণ ও মাঠপর্যায়ের সেবা",
        "en": "Disaster Relief & Field Service"
      },
      {
        "key": "কুরআন মক্তব ও তিলাওয়াত পাঠদান",
        "kind": "text",
        "bn": "কুরআন মক্তব ও তিলাওয়াত পাঠদান",
        "en": "Quran Maktab & Recitation Teaching"
      },
      {
        "key": "দাওয়াহ, লেখালেখি ও অনুবাদ",
        "kind": "text",
        "bn": "দাওয়াহ, লেখালেখি ও অনুবাদ",
        "en": "Da'wah, Writing & Translation"
      },
      {
        "key": "মেডিকেল ও স্বাস্থ্যসেবা ক্যাম্প",
        "kind": "text",
        "bn": "মেডিকেল ও স্বাস্থ্যসেবা ক্যাম্প",
        "en": "Medical & Health Camp"
      },
      {
        "key": "আইটি, ডিজাইন ও সমন্বয়",
        "kind": "text",
        "bn": "আইটি, ডিজাইন ও সমন্বয়",
        "en": "IT, Design & Coordination"
      },
      {
        "key": "সময় দেওয়ার সুবিধা (Availability)",
        "kind": "input",
        "bn": "সময় দেওয়ার সুবিধা (Availability)",
        "en": "Availability"
      },
      {
        "key": "সপ্তাহান্তে / প্রতিদিন ২ ঘণ্টা",
        "kind": "input",
        "bn": "সপ্তাহান্তে / প্রতিদিন ২ ঘণ্টা",
        "en": "Weekends / 2 hours daily"
      },
      {
        "key": "দক্ষতা বা পূর্ব অভিজ্ঞতা (Skills)",
        "kind": "input",
        "bn": "দক্ষতা বা পূর্ব অভিজ্ঞতা (Skills)",
        "en": "Skills or Experience"
      },
      {
        "key": "যেমন: কুরআন পাঠদান, প্রাথমিক চিকিৎসা, গ্রাফিক্স, ব্যবস্থাপনা",
        "kind": "input",
        "bn": "যেমন: কুরআন পাঠদান, প্রাথমিক চিকিৎসা, গ্রাফিক্স, ব্যবস্থাপনা",
        "en": "e.g., Quran teaching, First Aid, Design, Operations"
      },
      {
        "key": "কেন স্বেচ্ছাসেবক হতে চান? (ঐচ্ছিক)",
        "kind": "input",
        "bn": "কেন স্বেচ্ছাসেবক হতে চান? (ঐচ্ছিক)",
        "en": "Why do you want to volunteer? (Optional)"
      },
      {
        "key": "সংক্ষেপে লিখুন...",
        "kind": "input",
        "bn": "সংক্ষেপে লিখুন...",
        "en": "Write briefly..."
      },
      {
        "key": "সংরক্ষণ হচ্ছে...",
        "kind": "button",
        "bn": "সংরক্ষণ হচ্ছে...",
        "en": "Submitting..."
      },
      {
        "key": "স্বেচ্ছাসেবক আবেদন জমা দিন",
        "kind": "button",
        "bn": "স্বেচ্ছাসেবক আবেদন জমা দিন",
        "en": "Submit Volunteer Application"
      },
      {
        "key": "স্বাগতম,",
        "kind": "text",
        "bn": "স্বাগতম,",
        "en": "Welcome,"
      },
      {
        "key": "প্রোফাইল ও পার্সোনাল সেটিংস",
        "kind": "button",
        "bn": "প্রোফাইল ও পার্সোনাল সেটিংস",
        "en": "My Profile & Personal Settings"
      },
      {
        "key": "অ্যাডমিন প্যানেল",
        "kind": "button",
        "bn": "অ্যাডমিন প্যানেল",
        "en": "Admin Panel"
      },
      {
        "key": "সাইন আউট",
        "kind": "button",
        "bn": "সাইন আউট",
        "en": "Sign Out"
      },
      {
        "key": "পূর্ণ নাম (Full Name)",
        "kind": "input",
        "bn": "পূর্ণ নাম (Full Name)",
        "en": "Full Name"
      },
      {
        "key": "সদস্য স্তর (Membership Tier)",
        "kind": "input",
        "bn": "সদস্য স্তর (Membership Tier)",
        "en": "Membership Tier"
      },
      {
        "key": "সংক্ষিপ্ত পরিচিতি / লক্ষ্য (Study Note / Bio)",
        "kind": "input",
        "bn": "সংক্ষিপ্ত পরিচিতি / লক্ষ্য (Study Note / Bio)",
        "en": "Study Note / Bio"
      },
      {
        "key": "প্রোফাইল সংরক্ষণ করুন",
        "kind": "button",
        "bn": "প্রোফাইল সংরক্ষণ করুন",
        "en": "Save Profile"
      },
      {
        "key": "প্রোফাইল D1-এ আপডেট হয়েছে",
        "kind": "button",
        "bn": "প্রোফাইল D1-এ আপডেট হয়েছে",
        "en": "Profile updated successfully"
      },
      {
        "key": "আপনার সংরক্ষিত আয়াতসমূহ",
        "kind": "text",
        "bn": "আপনার সংরক্ষিত আয়াতসমূহ",
        "en": "Your Saved Bookmarks"
      },
      {
        "key": "এখনো কোনো আয়াত বুকমার্ক করেননি। কুরআন পাঠের সময় যেকোনো আয়াতে বুকমার্ক বাটনে ক্লিক করুন।",
        "kind": "text",
        "bn": "এখনো কোনো আয়াত বুকমার্ক করেননি। কুরআন পাঠের সময় যেকোনো আয়াতে বুকমার্ক বাটনে ক্লিক করুন।",
        "en": "You haven't bookmarked any verses yet. Click Bookmark while reading any Surah."
      },
      {
        "key": "নতুন সদস্য নিবন্ধন (Register)",
        "kind": "button",
        "bn": "নতুন সদস্য নিবন্ধন (Register)",
        "en": "Register New Account"
      },
      {
        "key": "সাইন ইন (Sign In)",
        "kind": "button",
        "bn": "সাইন ইন (Sign In)",
        "en": "Sign In"
      },
      {
        "key": "আপনার নাম লিখুন",
        "kind": "input",
        "bn": "আপনার নাম লিখুন",
        "en": "Enter your full name"
      },
      {
        "key": "ইমেইল (Email Address)",
        "kind": "input",
        "bn": "ইমেইল (Email Address)",
        "en": "Email Address"
      },
      {
        "key": "পাসওয়ার্ড (Password)",
        "kind": "input",
        "bn": "পাসওয়ার্ড (Password)",
        "en": "Password"
      },
      {
        "key": "কমপক্ষে ৮ অক্ষরের পাসওয়ার্ড",
        "kind": "input",
        "bn": "কমপক্ষে ৮ অক্ষরের পাসওয়ার্ড",
        "en": "Minimum 8 characters"
      },
      {
        "key": "সদস্যপদ স্তর নির্বাচন (Membership Tier)",
        "kind": "input",
        "bn": "সদস্যপদ স্তর নির্বাচন (Membership Tier)",
        "en": "Select Membership Tier"
      },
      {
        "key": "সাপ্তাহিক নিউজলেটারেও যুক্ত হতে চাই",
        "kind": "text",
        "bn": "সাপ্তাহিক নিউজলেটারেও যুক্ত হতে চাই",
        "en": "Also subscribe to weekly newsletter"
      },
      {
        "key": "প্রক্রিয়াধীন...",
        "kind": "button",
        "bn": "প্রক্রিয়াধীন...",
        "en": "Processing..."
      },
      {
        "key": "সদস্য অ্যাকাউন্ট তৈরি করুন",
        "kind": "button",
        "bn": "সদস্য অ্যাকাউন্ট তৈরি করুন",
        "en": "Create Member Account"
      },
      {
        "key": "সাইন ইন করুন",
        "kind": "button",
        "bn": "সাইন ইন করুন",
        "en": "Sign In"
      },
      {
        "key": "নিউজলেটার সাবস্ক্রিপশন",
        "kind": "text",
        "bn": "নিউজলেটার সাবস্ক্রিপশন",
        "en": "Newsletter Subscription"
      },
      {
        "key": "প্রতি সপ্তাহে নির্বাচিত কুরআনের আয়াতের শব্দার্থ, তাফসীর ও নতুন প্রবন্ধের নোটিফিকেশন পেতে সাবস্ক্রাইব করুন।",
        "kind": "text",
        "bn": "প্রতি সপ্তাহে নির্বাচিত কুরআনের আয়াতের শব্দার্থ, তাফসীর ও নতুন প্রবন্ধের নোটিফিকেশন পেতে সাবস্ক্রাইব করুন।",
        "en": "Subscribe for weekly word-by-word Quran insights, brief Tafsir reflections, and new essays."
      },
      {
        "key": "নাম (ঐচ্ছিক / Name)",
        "kind": "input",
        "bn": "নাম (ঐচ্ছিক / Name)",
        "en": "Name (Optional)"
      },
      {
        "key": "ইমেইল (Email)",
        "kind": "input",
        "bn": "ইমেইল (Email)",
        "en": "Email"
      },
      {
        "key": "পছন্দের ভাষা (Preferred Language)",
        "kind": "input",
        "bn": "পছন্দের ভাষা (Preferred Language)",
        "en": "Preferred Language"
      },
      {
        "key": "বাংলা ও ইংরেজি উভয়ই (Both)",
        "kind": "text",
        "bn": "বাংলা ও ইংরেজি উভয়ই (Both)",
        "en": "Both Bengali & English"
      },
      {
        "key": "নিউজলেটারে সাবস্ক্রাইব করুন",
        "kind": "button",
        "bn": "নিউজলেটারে সাবস্ক্রাইব করুন",
        "en": "Subscribe to Newsletter"
      },
      {
        "key": "মেম্বারশিপ স্তরসমূহ (Extensible Tiers Architecture)",
        "kind": "text",
        "bn": "মেম্বারশিপ স্তরসমূহ (Extensible Tiers Architecture)",
        "en": "Membership Tiers"
      },
      {
        "key": "ভবিষ্যতে SSLCommerz, bKash বা Stripe পেমেন্ট গেটওয়ে সহজে যুক্ত করার জন্য D1 স্কিমা প্রস্তুত রয়েছে।",
        "kind": "text",
        "bn": "ভবিষ্যতে SSLCommerz, bKash বা Stripe পেমেন্ট গেটওয়ে সহজে যুক্ত করার জন্য D1 স্কিমা প্রস্তুত রয়েছে।",
        "en": "Membership schema is ready for future recurring payment integrations like SSLCommerz, bKash, or Stripe."
      },
      {
        "key": "ফ্রি পাঠক (Free Reader)",
        "kind": "text",
        "bn": "ফ্রি পাঠক (Free Reader)",
        "en": "Free Reader"
      },
      {
        "key": "সহযোগী সদস্য (Supporter)",
        "kind": "text",
        "bn": "সহযোগী সদস্য (Supporter)",
        "en": "Dawah Supporter"
      },
      {
        "key": "পৃষ্ঠপোষক (Patron)",
        "kind": "text",
        "bn": "পৃষ্ঠপোষক (Patron)",
        "en": "Benefactor Patron"
      },
      {
        "key": "চিরতরে ফ্রি",
        "kind": "text",
        "bn": "চিরতরে ফ্রি",
        "en": "Always Free"
      },
      {
        "key": "ঐচ্ছিক সহযোগী স্তর",
        "kind": "text",
        "bn": "ঐচ্ছিক সহযোগী স্তর",
        "en": "Extensible Tier"
      },
      {
        "key": "ঐচ্ছিক পৃষ্ঠপোষক স্তর",
        "kind": "text",
        "bn": "ঐচ্ছিক পৃষ্ঠপোষক স্তর",
        "en": "Extensible Tier"
      },
      {
        "key": "সম্পূর্ণ কুরআন ও শব্দে শব্দে অনুবাদ পাঠ",
        "kind": "text",
        "bn": "সম্পূর্ণ কুরআন ও শব্দে শব্দে অনুবাদ পাঠ",
        "en": "Full Quran reader with word-by-word meanings"
      },
      {
        "key": "ক্লাউড সিঙ্কড আয়াত বুকমার্ক",
        "kind": "text",
        "bn": "ক্লাউড সিঙ্কড আয়াত বুকমার্ক",
        "en": "Cloud-synced verse bookmarks across devices"
      },
      {
        "key": "সাপ্তাহিক বাংলা ও ইংরেজি রিফ্লেকশন নিউজলেটার",
        "kind": "text",
        "bn": "সাপ্তাহিক বাংলা ও ইংরেজি রিফ্লেকশন নিউজলেটার",
        "en": "Weekly English & Bengali reflection newsletter"
      },
      {
        "key": "ফ্রি মেম্বারের সকল সুবিধা",
        "kind": "text",
        "bn": "ফ্রি মেম্বারের সকল সুবিধা",
        "en": "All Free Reader benefits included"
      },
      {
        "key": "গবেষণা ও বাংলা শব্দার্থ মানোন্নয়ন প্রকল্পে সহায়তা",
        "kind": "text",
        "bn": "গবেষণা ও বাংলা শব্দার্থ মানোন্নয়ন প্রকল্পে সহায়তা",
        "en": "Supports Quran research and dictionary improvements"
      },
      {
        "key": "আগামী পেমেন্ট গেটওয়ে / রিকারিং সাপোর্টের জন্য প্রস্তুত",
        "kind": "text",
        "bn": "আগামী পেমেন্ট গেটওয়ে / রিকারিং সাপোর্টের জন্য প্রস্তুত",
        "en": "Ready for upcoming recurring payment integration"
      },
      {
        "key": "সকল প্রিমিয়াম কুরআন স্টাডি টুলস ও অগ্রাধিকার অ্যাক্সেস",
        "kind": "text",
        "bn": "সকল প্রিমিয়াম কুরআন স্টাডি টুলস ও অগ্রাধিকার অ্যাক্সেস",
        "en": "Priority access to advanced study tools"
      },
      {
        "key": "নতুন তাফসীর ও প্রবন্ধ প্রকাশে প্রত্যক্ষ অবদান",
        "kind": "text",
        "bn": "নতুন তাফসীর ও প্রবন্ধ প্রকাশে প্রত্যক্ষ অবদান",
        "en": "Direct sponsorship of new Tafsir notes and essays"
      },
      {
        "key": "SSLCommerz / bKash / Stripe ইন্টিগ্রেশন-রেডি মেটাডাটা",
        "kind": "text",
        "bn": "SSLCommerz / bKash / Stripe ইন্টিগ্রেশন-রেডি মেটাডাটা",
        "en": "Payment gateway metadata ready for recurring support"
      }
    ]
  },
  {
    "id": "profile",
    "titleBn": "প্রোফাইল ও পার্সোনাল সেটিংস",
    "titleEn": "Profile & Settings",
    "descBn": "ব্যক্তিগত থিম, ভাষা, কারী, ফন্ট সাইজ, তাফসীর সেটিংস এবং প্রোফাইল ফর্ম বাটনসমূহ",
    "descEn": "Account theme, language, reciter, font size controls, bookmarks, and profile form",
    "entries": [
      {
        "key": "প্রোফাইল আপডেট করা যায়নি।",
        "kind": "text",
        "bn": "প্রোফাইল আপডেট করা যায়নি।",
        "en": "Could not update profile."
      },
      {
        "key": "আপনার প্রোফাইল ও পার্সোনাল সেটিংস লোড হচ্ছে...",
        "kind": "text",
        "bn": "আপনার প্রোফাইল ও পার্সোনাল সেটিংস লোড হচ্ছে...",
        "en": "Loading your profile & personal settings..."
      },
      {
        "key": "ব্যক্তিগত প্রোফাইল ও পার্সোনাল সেটিংস",
        "kind": "text",
        "bn": "ব্যক্তিগত প্রোফাইল ও পার্সোনাল সেটিংস",
        "en": "Member Profile & Personal Settings"
      },
      {
        "key": "আপনার নিজস্ব থিম, ভাষা, কুরআনের ফন্ট সাইজ, তাফসীর সেটিংস এবং সংরক্ষিত বুকমার্কগুলো কেবল আপনার অ্যাকাউন্টের জন্য সংরক্ষণ করতে অনুগ্রহ করে সাইন-ইন করুন।",
        "kind": "text",
        "bn": "আপনার নিজস্ব থিম, ভাষা, কুরআনের ফন্ট সাইজ, তাফসীর সেটিংস এবং সংরক্ষিত বুকমার্কগুলো কেবল আপনার অ্যাকাউন্টের জন্য সংরক্ষণ করতে অনুগ্রহ করে সাইন-ইন করুন।",
        "en": "Sign in to save and sync your personal theme, language, Quran typography sizes, tafsir choices, and bookmarks exclusively under your account."
      },
      {
        "key": "সাইন ইন করুন",
        "kind": "button",
        "bn": "সাইন ইন করুন",
        "en": "Sign In"
      },
      {
        "key": "নতুন অ্যাকাউন্ট খুলুন",
        "kind": "button",
        "bn": "নতুন অ্যাকাউন্ট খুলুন",
        "en": "Create Account"
      },
      {
        "key": "আপনার অ্যাকাউন্টে সেভ হচ্ছে...",
        "kind": "text",
        "bn": "আপনার অ্যাকাউন্টে সেভ হচ্ছে...",
        "en": "Saving to your account..."
      },
      {
        "key": "সিঙ্ক করতে সমস্যা হয়েছে",
        "kind": "text",
        "bn": "সিঙ্ক করতে সমস্যা হয়েছে",
        "en": "Sync error — retry Save"
      },
      {
        "key": "সেটিংস শুধুমাত্র আপনার অ্যাকাউন্টের জন্য সংরক্ষিত",
        "kind": "text",
        "bn": "সেটিংস শুধুমাত্র আপনার অ্যাকাউন্টের জন্য সংরক্ষিত",
        "en": "Personal settings scoped strictly to your account"
      },
      {
        "key": "অ্যাডমিন প্যানেল",
        "kind": "button",
        "bn": "অ্যাডমিন প্যানেল",
        "en": "Admin Panel"
      },
      {
        "key": "কুরআন পড়ুন",
        "kind": "button",
        "bn": "কুরআন পড়ুন",
        "en": "Read Quran"
      },
      {
        "key": "সাইন আউট",
        "kind": "button",
        "bn": "সাইন আউট",
        "en": "Sign Out"
      },
      {
        "key": "পার্সোনাল থিম, ভাষা ও অডিও সেটিংস",
        "kind": "text",
        "bn": "পার্সোনাল থিম, ভাষা ও অডিও সেটিংস",
        "en": "Personal Theme, Language & Audio"
      },
      {
        "key": "এখান থেকে নির্বাচন করলে লগইন করা অবস্থায় প্রতিবার আপনার নিজস্ব ডিফল্ট চালু হবে।",
        "kind": "text",
        "bn": "এখান থেকে নির্বাচন করলে লগইন করা অবস্থায় প্রতিবার আপনার নিজস্ব ডিফল্ট চালু হবে।",
        "en": "Every time you sign in, these defaults apply automatically for your account alone."
      },
      {
        "key": "ডিফল্ট রিসেট",
        "kind": "button",
        "bn": "ডিফল্ট রিসেট",
        "en": "Reset All"
      },
      {
        "key": "ডিফল্ট থিম (Default Theme)",
        "kind": "text",
        "bn": "ডিফল্ট থিম (Default Theme)",
        "en": "Default Theme"
      },
      {
        "key": "লাইট মোড",
        "kind": "button",
        "bn": "লাইট মোড",
        "en": "Light"
      },
      {
        "key": "ডার্ক মোড",
        "kind": "button",
        "bn": "ডার্ক মোড",
        "en": "Dark"
      },
      {
        "key": "ডিফল্ট ভাষা (Default Language)",
        "kind": "text",
        "bn": "ডিফল্ট ভাষা (Default Language)",
        "en": "Default Language"
      },
      {
        "key": "পছন্দের কারী (Default Reciter)",
        "kind": "text",
        "bn": "পছন্দের কারী (Default Reciter)",
        "en": "Default Reciter"
      },
      {
        "key": "কুরআন ভিউ মোড (Reading Layout)",
        "kind": "text",
        "bn": "কুরআন ভিউ মোড (Reading Layout)",
        "en": "Quran Reading Mode"
      },
      {
        "key": "আয়াত ভিউ",
        "kind": "button",
        "bn": "আয়াত ভিউ",
        "en": "Verse-by-Verse"
      },
      {
        "key": "মুসহাফ ভিউ",
        "kind": "button",
        "bn": "মুসহাফ ভিউ",
        "en": "Mushaf Flow"
      },
      {
        "key": "ফন্ট সাইজ সেটিংস (ব্যক্তিগত)",
        "kind": "text",
        "bn": "ফন্ট সাইজ সেটিংস (ব্যক্তিগত)",
        "en": "Personal Font Size Settings"
      },
      {
        "key": "আরবি আয়াত, উচ্চারণ, অনুবাদ এবং তাফসীরের ফন্ট আপনার চোখের আরাম অনুযায়ী ছোট বা বড় করুন।",
        "kind": "text",
        "bn": "আরবি আয়াত, উচ্চারণ, অনুবাদ এবং তাফসীরের ফন্ট আপনার চোখের আরাম অনুযায়ী ছোট বা বড় করুন।",
        "en": "Adjust Arabic Ayah, Transliteration, Translation, and Tafsir font sizes individually."
      },
      {
        "key": "১০০% ডিফল্ট",
        "kind": "button",
        "bn": "১০০% ডিফল্ট",
        "en": "Reset 100%"
      },
      {
        "key": "লাইভ ফন্ট প্রিভিউ (১:১)",
        "kind": "text",
        "bn": "লাইভ ফন্ট প্রিভিউ (১:১)",
        "en": "Live Font Preview (1:1)"
      },
      {
        "key": "কুরআন প্রদর্শন, অনুবাদ ও তাফসীর সেটিংস",
        "kind": "text",
        "bn": "কুরআন প্রদর্শন, অনুবাদ ও তাফসীর সেটিংস",
        "en": "Quran Display, Translations & Tafsir"
      },
      {
        "key": "তাফসীর উৎসসমূহ (Tafsir Rows):",
        "kind": "text",
        "bn": "তাফসীর উৎসসমূহ (Tafsir Rows):",
        "en": "Preferred Tafsir Sources:"
      },
      {
        "key": "বাংলা অনুবাদ উৎস:",
        "kind": "text",
        "bn": "বাংলা অনুবাদ উৎস:",
        "en": "Bengali Translation Sources:"
      },
      {
        "key": "ইংরেজি অনুবাদ উৎস:",
        "kind": "text",
        "bn": "ইংরেজি অনুবাদ উৎস:",
        "en": "English Translation Sources:"
      },
      {
        "key": "পার্সোনাল সেটিংস সংরক্ষণ করুন",
        "kind": "button",
        "bn": "পার্সোনাল সেটিংস সংরক্ষণ করুন",
        "en": "Save Personal Settings"
      },
      {
        "key": "আপনার ব্যক্তিগত সেটিংস D1-এ সংরক্ষিত হয়েছে",
        "kind": "button",
        "bn": "আপনার ব্যক্তিগত সেটিংস D1-এ সংরক্ষিত হয়েছে",
        "en": "Personal settings saved to your account"
      },
      {
        "key": "সংরক্ষিত আয়াত বুকমার্ক",
        "kind": "text",
        "bn": "সংরক্ষিত আয়াত বুকমার্ক",
        "en": "Saved Quran Bookmarks"
      },
      {
        "key": "বুকমার্ক লোড হচ্ছে...",
        "kind": "text",
        "bn": "বুকমার্ক লোড হচ্ছে...",
        "en": "Loading bookmarks..."
      },
      {
        "key": "এখনো কোনো আয়াত বুকমার্ক করেননি। যেকোনো সূরা পড়ার সময় বুকমার্ক আইকনে ক্লিক করলে এখানে স্থায়িভাবে যুক্ত হবে।",
        "kind": "text",
        "bn": "এখনো কোনো আয়াত বুকমার্ক করেননি। যেকোনো সূরা পড়ার সময় বুকমার্ক আইকনে ক্লিক করলে এখানে স্থায়িভাবে যুক্ত হবে।",
        "en": "No bookmarked Ayahs yet. Click Bookmark on any verse while reading to save it to your account."
      },
      {
        "key": "কুরআন পাঠ শুরু করুন",
        "kind": "text",
        "bn": "কুরআন পাঠ শুরু করুন",
        "en": "Start Reading Quran"
      },
      {
        "key": "সূরা",
        "kind": "text",
        "bn": "সূরা",
        "en": "Surah"
      },
      {
        "key": "আয়াত:",
        "kind": "text",
        "bn": "আয়াত:",
        "en": "Ayah:"
      },
      {
        "key": "অ্যাকাউন্ট তথ্য (Profile Details)",
        "kind": "text",
        "bn": "অ্যাকাউন্ট তথ্য (Profile Details)",
        "en": "Account Profile Details"
      },
      {
        "key": "পূর্ণ নাম (Full Name)",
        "kind": "input",
        "bn": "পূর্ণ নাম (Full Name)",
        "en": "Full Name"
      },
      {
        "key": "সদস্য স্তর (Membership Tier)",
        "kind": "input",
        "bn": "সদস্য স্তর (Membership Tier)",
        "en": "Membership Tier"
      },
      {
        "key": "সংক্ষিপ্ত পরিচিতি / লক্ষ্য (Study Note / Bio)",
        "kind": "input",
        "bn": "সংক্ষিপ্ত পরিচিতি / লক্ষ্য (Study Note / Bio)",
        "en": "Study Note / Bio"
      },
      {
        "key": "আপডেট হচ্ছে...",
        "kind": "button",
        "bn": "আপডেট হচ্ছে...",
        "en": "Updating..."
      },
      {
        "key": "প্রোফাইল সংরক্ষণ করুন",
        "kind": "button",
        "bn": "প্রোফাইল সংরক্ষণ করুন",
        "en": "Update Profile"
      },
      {
        "key": "প্রোফাইল D1-এ আপডেট হয়েছে",
        "kind": "button",
        "bn": "প্রোফাইল D1-এ আপডেট হয়েছে",
        "en": "Profile updated successfully"
      },
      {
        "key": "তাফসীর আমিলুস সালিহাত",
        "kind": "button",
        "bn": "তাফসীর আমিলুস সালিহাত",
        "en": "Tafsir Amilus Salihat"
      },
      {
        "key": "তাফসীর ইবনে কাসীর",
        "kind": "button",
        "bn": "তাফসীর ইবনে কাসীর",
        "en": "Tafsir Ibn Kathir"
      },
      {
        "key": "তাফসীর আল-জালালাইন",
        "kind": "button",
        "bn": "তাফসীর আল-জালালাইন",
        "en": "Tafsir Al-Jalalayn"
      },
      {
        "key": "আমিলুস সালিহাত",
        "kind": "button",
        "bn": "আমিলুস সালিহাত",
        "en": "Amilus Salihat (BN)"
      },
      {
        "key": "তায়সীরুল কুরআন",
        "kind": "button",
        "bn": "তায়সীরুল কুরআন",
        "en": "Taisirul Quran"
      },
      {
        "key": "শায়খ মুজিবুর রহমান",
        "kind": "button",
        "bn": "শায়খ মুজিবুর রহমান",
        "en": "Sheikh Mujibur Rahman"
      },
      {
        "key": "রাওয়াই আল-বায়ান",
        "kind": "button",
        "bn": "রাওয়াই আল-বায়ান",
        "en": "Rawai Al-bayan"
      },
      {
        "key": "ড. আবু বকর যাকারিয়া",
        "kind": "button",
        "bn": "ড. আবু বকর যাকারিয়া",
        "en": "Dr. Abu Bakr Zakaria"
      },
      {
        "key": "আমিলুস সালিহাত (EN)",
        "kind": "button",
        "bn": "আমিলুস সালিহাত (EN)",
        "en": "Amilus Salihat (EN)"
      },
      {
        "key": "সহীহ ইন্টারন্যাশনাল",
        "kind": "button",
        "bn": "সহীহ ইন্টারন্যাশনাল",
        "en": "Saheeh International"
      },
      {
        "key": "আবদেল হালিম",
        "kind": "button",
        "bn": "আবদেল হালিম",
        "en": "M.A.S. Abdel Haleem"
      },
      {
        "key": "মুফতী তাকী উসমানী",
        "kind": "button",
        "bn": "মুফতী তাকী উসমানী",
        "en": "Mufti Taqi Usmani"
      },
      {
        "key": "আবদুল্লাহ ইউসুফ আলী",
        "kind": "button",
        "bn": "আবদুল্লাহ ইউসুফ আলী",
        "en": "A. Yusuf Ali"
      },
      {
        "key": "আরবি আয়াত",
        "kind": "button",
        "bn": "আরবি আয়াত",
        "en": "Arabic Ayah"
      },
      {
        "key": "উচ্চারণ",
        "kind": "button",
        "bn": "উচ্চারণ",
        "en": "Transliteration"
      },
      {
        "key": "অনুবাদ",
        "kind": "button",
        "bn": "অনুবাদ",
        "en": "Translation"
      },
      {
        "key": "তাফসীর",
        "kind": "button",
        "bn": "তাফসীর",
        "en": "Tafsir"
      },
      {
        "key": "পূর্ণ আরবি আয়াত",
        "kind": "button",
        "bn": "পূর্ণ আরবি আয়াত",
        "en": "Full Arabic Ayah"
      },
      {
        "key": "শব্দে শব্দে (WBW)",
        "kind": "button",
        "bn": "শব্দে শব্দে (WBW)",
        "en": "Word-by-Word"
      },
      {
        "key": "শব্দার্থ (বাংলা)",
        "kind": "button",
        "bn": "শব্দার্থ (বাংলা)",
        "en": "Word Meaning BN"
      },
      {
        "key": "শব্দার্থ (English)",
        "kind": "button",
        "bn": "শব্দার্থ (English)",
        "en": "Word Meaning EN"
      },
      {
        "key": "বাংলা উচ্চারণ",
        "kind": "button",
        "bn": "বাংলা উচ্চারণ",
        "en": "BN Pronunciation"
      },
      {
        "key": "English উচ্চারণ",
        "kind": "button",
        "bn": "English উচ্চারণ",
        "en": "Latin Translit."
      },
      {
        "key": "বাংলা অনুবাদ",
        "kind": "button",
        "bn": "বাংলা অনুবাদ",
        "en": "Bengali Meaning"
      },
      {
        "key": "English অনুবাদ",
        "kind": "button",
        "bn": "English অনুবাদ",
        "en": "English Meaning"
      },
      {
        "key": "তাফসীর দেখান",
        "kind": "button",
        "bn": "তাফসীর দেখান",
        "en": "Show Tafsir"
      }
    ]
  },
  {
    "id": "modals",
    "titleBn": "সার্চ ও নোটিফিকেশন মোডাল",
    "titleEn": "Search & Notifications Modals",
    "descBn": "গ্লোবাল সার্চ ও নোটিফিকেশন মডালের শিরোনাম, ফিল্টার এবং বাটন টেক্সটসমূহ",
    "descEn": "Global search modal and notifications popup titles, filters, and buttons",
    "entries": [
      {
        "key": "সূরা, আয়াত (2:255), আরবি (الحمد), বাংলা বা ইংরেজি অর্থ খুঁজুন...",
        "kind": "input",
        "bn": "সূরা, আয়াত (2:255), আরবি (الحمد), বাংলা বা ইংরেজি অর্থ খুঁজুন...",
        "en": "Search Surahs, verses (2:255), Arabic (الحمد), translations, or articles..."
      },
      {
        "key": "রুট অথবা আরবি মূল শব্দ দিয়ে কুরআন খুঁজুন?",
        "kind": "text",
        "bn": "রুট অথবা আরবি মূল শব্দ দিয়ে কুরআন খুঁজুন?",
        "en": "Explore Quran by Arabic Root or Base Word?"
      },
      {
        "key": "রুট অনুসন্ধান",
        "kind": "button",
        "bn": "রুট অনুসন্ধান",
        "en": "By Root"
      },
      {
        "key": "মূল শব্দ খুঁজুন",
        "kind": "button",
        "bn": "মূল শব্দ খুঁজুন",
        "en": "Base Word"
      },
      {
        "key": "দ্রুত অনুসন্ধান টিপস:",
        "kind": "button",
        "bn": "দ্রুত অনুসন্ধান টিপস:",
        "en": "Quick Search Tips:"
      },
      {
        "key": "অনুসন্ধান চলছে...",
        "kind": "button",
        "bn": "অনুসন্ধান চলছে...",
        "en": "Searching..."
      },
      {
        "key": "সূরা সমূহ (Surahs)",
        "kind": "text",
        "bn": "সূরা সমূহ (Surahs)",
        "en": "Surahs"
      },
      {
        "key": "আয়াত সমূহ (Ayahs)",
        "kind": "text",
        "bn": "আয়াত সমূহ (Ayahs)",
        "en": "Ayahs"
      },
      {
        "key": "প্রবন্ধ (Articles)",
        "kind": "text",
        "bn": "প্রবন্ধ (Articles)",
        "en": "Articles"
      },
      {
        "key": "কোনো ফলাফল পাওয়া যায়নি। অন্য শব্দ বা আয়াত নম্বর (যেমন 1:1) দিয়ে চেষ্টা করুন।",
        "kind": "text",
        "bn": "কোনো ফলাফল পাওয়া যায়নি। অন্য শব্দ বা আয়াত নম্বর (যেমন 1:1) দিয়ে চেষ্টা করুন।",
        "en": "No results found. Try another keyword or verse key (e.g. 1:1)."
      },
      {
        "key": "অনুবাদ এডিট",
        "kind": "text",
        "bn": "অনুবাদ এডিট",
        "en": "Translation Edited"
      },
      {
        "key": "নতুন অনুবাদ",
        "kind": "text",
        "bn": "নতুন অনুবাদ",
        "en": "New Translation"
      },
      {
        "key": "কার্যক্রম আপডেট",
        "kind": "text",
        "bn": "কার্যক্রম আপডেট",
        "en": "Welfare Update"
      },
      {
        "key": "পোস্ট আপডেট",
        "kind": "text",
        "bn": "পোস্ট আপডেট",
        "en": "Post Updated"
      },
      {
        "key": "নতুন পোস্ট",
        "kind": "text",
        "bn": "নতুন পোস্ট",
        "en": "New Post"
      },
      {
        "key": "নোটিফিকেশন ও আপডেট",
        "kind": "text",
        "bn": "নোটিফিকেশন ও আপডেট",
        "en": "Notifications & Updates"
      },
      {
        "key": "পোস্ট, কার্যক্রম ও আয়াত অনুবাদ",
        "kind": "text",
        "bn": "পোস্ট, কার্যক্রম ও আয়াত অনুবাদ",
        "en": "Posts, Activities & Ayah Translations"
      },
      {
        "key": "সিঙ্ক",
        "kind": "text",
        "bn": "সিঙ্ক",
        "en": "Synced"
      },
      {
        "key": "সব পড়া হয়েছে চিহ্নিত করুন",
        "kind": "button",
        "bn": "সব পড়া হয়েছে চিহ্নিত করুন",
        "en": "Mark all as read"
      },
      {
        "key": "সব পড়া",
        "kind": "button",
        "bn": "সব পড়া",
        "en": "Mark Read"
      },
      {
        "key": "আপডেট সিঙ্ক করুন",
        "kind": "button",
        "bn": "আপডেট সিঙ্ক করুন",
        "en": "Sync latest updates"
      },
      {
        "key": "সার্ভার থেকে লাইভ সিঙ্ক করুন",
        "kind": "button",
        "bn": "সার্ভার থেকে লাইভ সিঙ্ক করুন",
        "en": "Sync live updates"
      },
      {
        "key": "বন্ধ করুন",
        "kind": "button",
        "bn": "বন্ধ করুন",
        "en": "Close notifications"
      },
      {
        "key": "নোটিফিকেশন ফিল্টার",
        "kind": "input",
        "bn": "নোটিফিকেশন ফিল্টার",
        "en": "Notification filters"
      },
      {
        "key": "আবার চেষ্টা করুন",
        "kind": "button",
        "bn": "আবার চেষ্টা করুন",
        "en": "Try Again"
      },
      {
        "key": "এখনো কোনো আয়াত অনুবাদ আপডেট নেই।",
        "kind": "text",
        "bn": "এখনো কোনো আয়াত অনুবাদ আপডেট নেই।",
        "en": "No recent Ayah translation updates yet."
      },
      {
        "key": "এখনো কোনো পোস্ট বা কার্যক্রম আপডেট নেই।",
        "kind": "text",
        "bn": "এখনো কোনো পোস্ট বা কার্যক্রম আপডেট নেই।",
        "en": "No recent posts or activities yet."
      },
      {
        "key": "কোনো নতুন নোটিফিকেশন পাওয়া যায়নি।",
        "kind": "text",
        "bn": "কোনো নতুন নোটিফিকেশন পাওয়া যায়নি।",
        "en": "No notifications available yet."
      },
      {
        "key": "অপঠিত",
        "kind": "input",
        "bn": "অপঠিত",
        "en": "Unread"
      },
      {
        "key": "সবগুলো",
        "kind": "text",
        "bn": "সবগুলো",
        "en": "All"
      },
      {
        "key": "পোস্ট",
        "kind": "text",
        "bn": "পোস্ট",
        "en": "Posts"
      },
      {
        "key": "আয়াত অনুবাদ",
        "kind": "text",
        "bn": "আয়াত অনুবাদ",
        "en": "Ayah Translations"
      }
    ]
  }
];
