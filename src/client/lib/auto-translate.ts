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

function normalizeLookupKey(text: string): string {
  return text.replace(/\r\n/g, "\n").trim().replace(/\s+/g, " ");
}

/**
 * Exact, instantaneous 0ms Bengali -> English dictionary covering all seeded database content
 * (articles, social activities, donation funds, authors, categories, and locations).
 */
const EXACT_PAIRS: ReadonlyArray<[string, string]> = [
  // Authors & generic names
  ["আমিলুস সালিহাত/Amilus Salihat", "Amilus Salihat"],
  ["আমিলুস সালিহাত সম্পাদকীয়", "Amilus Salihat Editorial"],
  ["আমিলুস সালিহাত সম্পাদকীয়", "Amilus Salihat Editorial"],
  ["আমিলুস সালিহাত গবেষণা দল", "Amilus Salihat Research Team"],
  ["উস্তায তানভীর আহমদ", "Ustadh Tanveer Ahmad"],
  ["ড. মরিয়ম সুলতানা", "Dr. Maryam Sultana"],
  ["নাম প্রকাশে অনিচ্ছুক", "Anonymous Donor"],
  ["প্রযোজ্য নয়", "N/A"],
  ["সারা বাংলাদেশ", "All Bangladesh"],
  ["সারা বাংলাদেশ ও অনলাইন", "All Bangladesh & Online"],
  ["ঢাকা, সিলেট ও উত্তরবঙ্গ", "Dhaka, Sylhet & Northern Bengal"],
  ["দেশব্যাপী মসজিদ ও অনলাইন", "Nationwide Masjids & Online"],
  ["বন্যা ও শীতপ্রবণ অঞ্চল", "Flood & Cold-Prone Regions"],
  ["গ্রাম ও শহরতলী", "Villages & Suburbs"],
  ["উপকূল ও খরাপ্রবণ জেলা", "Coastal & Drought-Prone Districts"],

  // Donation fund ayahs (0005)
  [
    "যারা আল্লাহর পথে নিজেদের সম্পদ ব্যয় করে, তাদের উপমা একটি বীজের মতো যা সাতটি শীষ উৎপন্ন করে। (সূরা বাকারাহ ২:২৬১)",
    "The example of those who spend their wealth in the way of Allah is like a seed that sprouts seven ears. (Surah Al-Baqarah 2:261)",
  ],
  [
    "পাঠ করুন আপনার প্রতিপালকের নামে, যিনি সৃষ্টি করেছেন। (সূরা আলাক ৯৬:১)",
    "Recite in the name of your Lord who created. (Surah Al-Alaq 96:1)",
  ],
  [
    "নিশ্চয় যাকাত হলো ফকির, মিসকিন ও যাকাত কর্মচারীদের জন্য এবং যাদের চিত্ত আকর্ষণ করা প্রয়োজন তাদের জন্য... (সূরা তাওবাহ ৯:৬০)",
    "Zakah expenditures are only for the poor, the needy, those employed to collect it, and those whose hearts are to be reconciled... (Surah At-Tawbah 9:60)",
  ],
  [
    "সম্পদের প্রতি ভালোবাসা থাকা সত্ত্বেও আত্মীয়-স্বজন, এতিম, অভাবগ্রস্ত ও মুসাফিরদের দান করে... (সূরা বাকারাহ ২:১৭৭)",
    "Who gives wealth, in spite of love for it, to relatives, orphans, the needy, and the traveler... (Surah Al-Baqarah 2:177)",
  ],
  [
    "তারা আল্লাহর ভালোবাসায় অভাবগ্রস্ত, এতিম ও বন্দীকে আহার্য দান করে। (সূরা দাহর ৭৬:৮)",
    "And they give food, in spite of love for it, to the needy, the orphan, and the captive. (Surah Al-Insan 76:8)",
  ],
  [
    "সেই অভাবগ্রস্তদের জন্য যারা আল্লাহর পথে আবদ্ধ থাকায় জীবিকার সন্ধানে ঘুরতে পারে না, আত্মসম্মানবোধের কারণে যাচ্ঞা করে না। (সূরা বাকারাহ ২:২৭৩)",
    "For the needy who are restricted in the cause of Allah and cannot travel the land; out of dignity they do not beg persistently. (Surah Al-Baqarah 2:273)",
  ],
  [
    "আপনার প্রতিপালকের পথে আহ্বান করুন প্রজ্ঞা ও সুন্দর উপদেশের মাধ্যমে। (সূরা নাহল ১৬:১২৫)",
    "Invite to the way of your Lord with wisdom and good instruction. (Surah An-Nahl 16:125)",
  ],
  [
    "নিশ্চয় দানশীল পুরুষ ও দানশীল নারী এবং যারা আল্লাহকে উত্তম ঋণ দেয়, তাদের জন্য বহুগুণ বাড়িয়ে দেওয়া হবে। (সূরা হাদীদ ৫৭:১৮)",
    "Indeed, the men and women who give charity and lend Allah a goodly loan will have it multiplied for them. (Surah Al-Hadid 57:18)",
  ],

  // Social activities summaries, details & quran verses (0005)
  [
    "শিশু, কিশোর ও কর্মজীবী মানুষদের শুদ্ধ তিলাওয়াত ও অর্থবোধক কুরআন শেখাতে ডিজিটাল রিডার ও সরাসরি মক্তব পরিচালনা।",
    "Operating digital Quran study tools and neighborhood maktabs to teach accurate recitation and meaningful Quran literacy to children, youth, and working adults.",
  ],
  [
    "কুরআন নাযিল হয়েছে চিন্তা-গবেষণা ও বাস্তবায়নের জন্য। এই কর্মসূচির মাধ্যমে বিনামূল্যে কুরআন মাজীদ, শব্দার্থ বই এবং অনলাইন শব্দে-শব্দে শিক্ষা সবার জন্য উন্মুক্ত রাখা হচ্ছে।",
    "The Quran was revealed for reflection and practice. Through this initiative, free Mushafs, vocabulary booklets, and online word-by-word Quran education remain accessible to all.",
  ],
  [
    "পাঠ করুন আপনার প্রতিপালকের নামে (৯৬:১) ও উত্তমরূপে চিন্তা করুন কুরআনের আয়াতে (৩৮:২৯)।",
    "Recite in the name of your Lord (96:1) and reflect deeply upon the verses of the Quran (38:29).",
  ],
  [
    "পিতৃহীন এতিম শিশু ও অসহায় বিধবাদের প্রতি মাসে খাদ্য, শিক্ষা উপকরণ ও ন্যূনতম চিকিৎসা খরচ পৌঁছে দেওয়া।",
    "Providing monthly food packs, school supplies, and essential healthcare support to fatherless orphans and vulnerable widows.",
  ],
  [
    "কুরআনের সূরা আদ-দোহা (৯৩:৯-১০) ও সূরা মাঊনের (১০৭:১-৩) শিক্ষা অনুযায়ী সমাজের সবচেয়ে অসহায় মানুষদের সম্মানজনক জীবন নিশ্চিতে নিয়মিত তদারকি করা হয়।",
    "Guided by Surah Ad-Duha (93:9-10) and Surah Al-Ma'un (107:1-3), regular care is provided to ensure a dignified life for society's most vulnerable.",
  ],
  [
    "সুতরাং আপনি এতিমের প্রতি কঠোর হবেন না এবং সাহায্যপ্রার্থীকে ধমক দেবেন না। (সূরা দোহা ৯৩:৯-১০)",
    "So as for the orphan, do not oppress him; and as for the petitioner, do not repel him. (Surah Ad-Duha 93:9-10)",
  ],
  [
    "ন্যায়বিচার, সুদমুক্ত লেনদেন, আমানত রক্ষা, প্রতিবেশীর হক এবং সৎকাজে পারস্পরিক সহযোগিতা বিষয়ে সামাজিক সচেতনতা ও পাঠচক্র।",
    "Community awareness circles and study halaqahs focused on justice, riba-free dealings, fulfilling trusts, neighbors' rights, and mutual cooperation in goodness.",
  ],
  [
    "সূরা আল-আসর (১০৩:১-৩) ও সূরা আল-মায়িদাহ (৫:২)-এর আলোকে সমাজে সত্য ও ধৈর্যের পরামর্শ ছড়িয়ে দিতে নিয়মিত আলোচনা ও প্রবন্ধ প্রকাশ।",
    "Regular discussions and publications sharing counsel in truth and patience across communities, inspired by Surah Al-Asr (103:1-3) and Surah Al-Ma'idah (5:2).",
  ],
  [
    "সৎকর্ম ও তাকওয়ার কাজে পরস্পরকে সহযোগিতা করো এবং পাপ ও সীমালঙ্ঘনে সহযোগিতা করো না। (সূরা মায়িদাহ ৫:২)",
    "Cooperate in righteousness and piety, but do not cooperate in sin and aggression. (Surah Al-Ma'idah 5:2)",
  ],
  [
    "বন্যা, নদীভাঙন ও শৈত্যপ্রবাহে ক্ষতিগ্রস্ত পরিবারগুলোর মাঝে শুকনো খাবার, রান্না করা আহার, ওষুধ ও শীতবস্ত্র বিতরণ।",
    "Distributing dry rations, cooked meals, medicines, and winter blankets to families affected by floods, river erosion, and severe cold waves.",
  ],
  [
    "কোনো সংকট এলে আল্লাহর সন্তুষ্টির নিয়তে দ্রুত মানুষের পাশে দাঁড়ানো ঈমানের দাবি (সূরা দাহর ৭৬:৮-৯)। স্বেচ্ছাসেবকদের মাধ্যমে মাঠ পর্যায়ে ত্রাণ পৌঁছানো হয়।",
    "Standing promptly beside people in times of crisis solely for Allah's pleasure is a hallmark of faith (Surah Al-Insan 76:8-9). Volunteers deliver relief directly in the field.",
  ],
  [
    "আমরা তো কেবল আল্লাহর সন্তুষ্টির জন্যই তোমাদের খাদ্য দান করি; কোনো প্রতিদান বা কৃতজ্ঞতা চাই না। (সূরা দাহর ৭৬:৮-৯)",
    "We feed you only seeking the countenance of Allah; we wish neither reward nor gratitude from you. (Surah Al-Insan 76:8-9)",
  ],
  [
    "এককালীন দানের পাশাপাশি কর্মক্ষম অভাবী পরিবারকে সেলাই মেশিন, ক্ষুদ্র ব্যবসা পুঁজি ও কারিগরি দক্ষতা দিয়ে আত্মনির্ভর করা।",
    "Alongside immediate relief, empowering able-bodied low-income families with sewing machines, micro-business capital, and vocational skills for lasting self-reliance.",
  ],
  [
    "যাকাত ও সাধারণ তহবিলের সমন্বয়ে দীর্ঘমেয়াদী পুনর্বাসন, যাতে আজকের গ্রহীতা আগামীতে দাতা হয়ে উঠতে পারে (সূরা বাকারাহ ২:২৭৩)।",
    "Long-term rehabilitation combining Zakat and general welfare funds so today's recipients can become tomorrow's givers (Surah Al-Baqarah 2:273).",
  ],
  [
    "তারা মানুষের কাছে নাছোড়বান্দা হয়ে চায় না; তোমরা যে উত্তম সম্পদ ব্যয় করো আল্লাহ তা সবিশেষ জানেন। (সূরা বাকারাহ ২:২৭৩)",
    "They do not ask people persistently; and whatever good you spend, indeed Allah is fully Knowing of it. (Surah Al-Baqarah 2:273)",
  ],
  [
    "সুপেয় পানির সংকটাপন্ন এলাকায় নলকূপ স্থাপন এবং পরিবেশ রক্ষায় ফলদ ও বনজ বৃক্ষরোপণ অভিযান।",
    "Installing clean drinking water tube-wells in water-scarce areas and leading fruit and forest tree plantation drives to protect the environment.",
  ],
  [
    "সাদকাহ জারিয়াহ ও আল্লাহর সৃষ্টি প্রকৃতির কল্যাণে টেকসই পানীয় জল ও সবুজায়ন প্রকল্প (সূরা বাকারাহ ২:২৬১ ও আনআম ৬:৯৯)।",
    "Sustainable clean water and greening initiatives as Sadaqah Jariyah for the welfare of Allah's creation (Surah Al-Baqarah 2:261 & Al-An'am 6:99).",
  ],
  [
    "আর আল্লাহ তোমাদের জন্য বহু গুণ বৃদ্ধি করে দেন, যাঁর জন্য তিনি ইচ্ছা করেন। (সূরা বাকারাহ ২:২৬১)",
    "And Allah multiplies His reward manifold for whom He wills. (Surah Al-Baqarah 2:261)",
  ],

  // Article 1 (0004)
  [
    `## ঈমান ও আমলে সালেহ: সাফল্যের চিরন্তন সূত্র

পবিত্র কুরআনে অর্ধশতাধিক স্থানে **“আল্লাযীনা আমানূ ওয়া আমিলুস সালিহাত”** (যারা ঈমান এনেছে এবং সৎকর্ম করেছে) বাক্যাংশটি এসেছে। কুরআনুল কারীমের দৃষ্টিতে বিশ্বাস কেবল হৃদয়ের নীরব স্বীকৃতি নয়; বরং তা মানুষের আচরণ, ইবাদত, চরিত্র, ন্যায়বিচার ও সমাজকল্যাণে প্রস্ফুটিত হওয়া প্রয়োজন।

### সূরা আল-আসর: চারটি মূলস্তম্ভ
ইমাম শাফিঈ (রহ.) বলেছিলেন, মানুষ যদি কেবল **সূরা আল-আসর** নিয়েই গভীরভাবে চিন্তা করত, তবে সেটিই তাদের জন্য যথেষ্ট হতো:

1. **ঈমান (Faith):** আল্লাহর একত্ববাদ, ওহী ও আখিরাতের প্রতি দৃঢ় বিশ্বাস।
2. **আমিলুস সালিহাত (Righteous Deeds):** বিশুদ্ধ নিয়তে ও সুন্নাহসম্মতভাবে কৃত সকল সৎকর্ম।
3. **তাওয়াসি বিল হাক্ক (Counsel in Truth):** সত্য, ন্যায় ও হিদায়াতের পথে পরস্পরকে আহ্বান।
4. **তাওয়াসি বিস-সাবর (Counsel in Patience):** আনুগত্যে অবিচলতা ও পরীক্ষায় ধৈর্যধারণ।

---

### দৈনন্দিন জীবনে প্রয়োগ
প্রতিদিন অন্তত একটি আয়াত অর্থসহ ও শাব্দিক বিশ্লেষণসহ পড়া, পরিবারের প্রতি সদাচরণ, আমানত রক্ষা করা এবং গোপনে সদকা করা—এই ছোট অথচ নিয়মিত সৎকর্মগুলোই আমাদের হৃদয়কে জীবন্ত রাখে।`,
    `## Faith and Righteous Action: The Eternal Formula of Success

More than fifty times in the Noble Quran, Allah pairs belief with righteous action in the phrase **"Alladhina amanu wa amilus-salihat"** (those who believe and do righteous deeds). In the Quranic worldview, faith is never a merely silent inner claim—it blossoms into worship, noble character, justice, and compassionate service to humanity.

### Surah Al-Asr: Four Foundational Pillars
Imam Al-Shafi'i (rahimahullah) remarked that if people were to deeply reflect upon **Surah Al-Asr** alone, it would suffice for their guidance:

1. **Iman (Faith):** Firm conviction in the Oneness of Allah, revelation, and the Hereafter.
2. **Amilus Salihat (Righteous Deeds):** All virtuous deeds performed with sincere intention and in accordance with the Sunnah.
3. **Tawasi bil-Haqq (Counsel in Truth):** Mutual encouragement toward truth, justice, and divine guidance.
4. **Tawasi bis-Sabr (Counsel in Patience):** Steadfastness in obedience and patience during trials.

---

### Daily Application
Reading at least one verse every day with its meaning and word-by-word analysis, treating family with kindness, upholding trusts, and giving charity quietly—these small yet consistent deeds keep our hearts spiritually alive.`,
  ],

  // Article 2 (0004)
  [
    `## শব্দে শব্দে কুরআন বোঝার সৌন্দর্য

অনেকেই সম্পূর্ণ কুরআন তিলাওয়াত করেন কিন্তু আরবি না জানার কারণে প্রতিটি আয়াতের ভেতরকার সূক্ষ্ম ব্যঞ্জনা অনুভব করতে পারেন না। **শব্দে শব্দে (Word-by-Word) অধ্যয়ন** এই দূরত্ব ঘুচিয়ে দেয়।

### কেন শব্দার্থ জানা জরুরি?
- পবিত্র কুরআনের প্রায় **৫০% শব্দ** বারবার ফিরে আসে এমন মাত্র ৩০০টির মতো মূল শব্দ থেকে গঠিত।
- সালাতে সূরা ফাতিহা পড়ার সময় যখন আপনি প্রতিটি শব্দ—যেমন *“ইয়্যাকা নাবুদু”* (কেবল আপনারই ইবাদত করি) ও *“ইহদিনাস সিরাতাল মুস্তাকীম”* (আমাদের সরল পথ দেখান)—অন্তরে অনুভব করেন, তখন সালাত পরিণত হয় সরাসরি মুনাজাতে।

### অনুশীলনের সহজ পদ্ধতি
1. আমিলুস সালিহাত রিডারে **Word-by-Word (শব্দার্থ)** এবং **উচ্চারণ** অপশন চালু করুন।
2. প্রতিদিন মাত্র ৫–৭টি নতুন আরবি শব্দের বাংলা ও ইংরেজি অর্থ লক্ষ্য করুন।
3. সপ্তাহ শেষে সূরাটি অনুবাদ ছাড়াই তিলাওয়াত করে দেখুন কতটুকু অর্থ স্বাভাবিকভাবে মনে পড়ছে।`,
    `## The Beauty of Understanding the Quran Word by Word

Many believers recite the entire Quran regularly yet miss the subtle nuances inside each verse because Arabic is not their native language. **Word-by-Word study** bridges that distance directly.

### Why Learning Word Meanings Matters
- Nearly **50% of the Quran's vocabulary** comes from roughly 300 frequently recurring root words.
- When reciting Surah Al-Fatihah in Salah and feeling every phrase in your heart—such as *"Iyyaka na'budu"* (You alone we worship) and *"Ihdinas-siratal-mustaqim"* (Guide us to the straight path)—prayer transforms into an intimate conversation with Allah.

### A Simple Daily Practice
1. Enable **Word-by-Word** and **Transliteration** inside the Amilus Salihat Quran Reader.
2. Observe the English and Bengali meanings of just 5–7 recurring Arabic words every day.
3. At the end of the week, recite the Surah without looking at the translation and notice how naturally the meanings stay with you.`,
  ],

  // Article 3 (0004)
  [
    `## কুরআনের সারসংক্ষেপ: আল-ফাতিহা

সহীহ মুসলিমে বর্ণিত হাদীসে কুদসীতে আল্লাহ তাআলা বলেন, তিনি সালাতকে নিজের ও বান্দার মাঝে দুই ভাগে ভাগ করেছেন। বান্দা যখন বলে **“আলহামদুলিল্লাহি রাব্বিল আলামীন”**, আল্লাহ বলেন, *“আমার বান্দা আমার প্রশংসা করেছে।”*

### প্রশংসা থেকে প্রার্থনার সেতুবন্ধন
- প্রথম তিন আয়াতে আমরা আল্লাহর **রুবুবিয়্যাত (প্রতিপালন)**, **রহমত (করুণা)** এবং **বিচারদিনের মালিকানা** স্বীকার করি।
- পঞ্চম আয়াত *“ইয়্যাকা নাবুদু ওয়া ইয়্যাকা নাসতাঈন”* হলো বান্দার আনুগত্যের শপথ এবং অসহায়ত্বের বিনম্র স্বীকৃতি।
- এরপরই আসে মানবজীবনের সর্বশ্রেষ্ঠ দোয়া: **“ইহদিনাস সিরাতাল মুস্তাকীম”**—সত্য জানা, সত্য মানা ও তার উপর অবিচল থাকার প্রার্থনা।`,
    `## The Essence of the Quran: Al-Fatihah

In a Hadith Qudsi recorded in Sahih Muslim, Allah says that He divided the prayer (Al-Fatihah) into two halves between Himself and His servant. When the servant says **"Alhamdulillahi Rabbil 'Alamin"**, Allah responds: *"My servant has praised Me."*

### Bridging Praise and Supplication
- In the first three verses, we affirm Allah's **Rububiyyah (Lordship)**, **Rahmah (Mercy)**, and **Sovereignty over the Day of Judgment**.
- The fifth verse, *"Iyyaka na'budu wa iyyaka nasta'in"*, is both the servant's pledge of devotion and a humble admission of our total need for Him.
- Immediately after comes the greatest supplication in human life: **"Ihdinas-siratal-mustaqim"**—asking Allah to help us know the truth, follow it, and remain steadfast upon it.`,
  ],

  // Article 4 (0004)
  [
    `## যে সূরা পাঠকারীর জন্য সুপারিশ করে

রাসূলুল্লাহ (সা.) প্রতি রাতে ঘুমানোর পূর্বে **সূরা আল-মুলক** তিলাওয়াত করতেন। এই সূরা আমাদের দৃষ্টিকে আকাশের নিখুঁত স্তরবিন্যাস, পাখির ডানা মেলে ওড়া, এবং জমিনের প্রশান্ত অবস্থানের দিকে ফিরিয়ে দেয়।

### তিনটি গভীর শিক্ষা
- **উদ্দেশ্যমূলক জীবন:** জীবন ও মৃত্যু সৃষ্টি করা হয়েছে পরীক্ষা করার জন্য—কে কর্মে (আমলে) উত্তম।
- **কৃতজ্ঞতার চেতনা:** শ্রবণ, দৃষ্টি ও অন্তর আল্লাহর দেওয়া আমানত; এর সঠিক ব্যবহারই প্রকৃত শোকর।
- **আমানত ও তাওয়াক্কুল:** যিনি পাখিকে শূন্যে ধরে রাখেন, তিনিই রিযিকদাতা ও রক্ষাকারী।`,
    `## The Surah That Intercedes for Its Reader

The Messenger of Allah (peace be upon him) used to recite **Surah Al-Mulk** every night before sleeping. This chapter turns our gaze toward the flawless layering of the skies, birds spreading their wings in flight, and the steady earth beneath our feet.

### Three Profound Lessons
- **Purposeful Living:** Life and death were created as a test to reveal who among us is best in righteous action.
- **Mindful Gratitude:** Hearing, sight, and the heart are sacred trusts from Allah; using them rightly is true gratitude.
- **Trust & Tawakkul:** The One who holds the birds aloft in mid-air is our sole Sustainer and Protector.`,
  ],

  // Article 5 (0004)
  [
    `## নিয়মিত আমলের বরকত

নবী করীম (সা.) বলেছেন, *“আল্লাহর নিকট সর্বাধিক প্রিয় আমল হলো যা নিয়মিত করা হয়, যদিও তা পরিমাণে অল্প হয়।”* (সহীহ বুখারী ও মুসলিম)

### টেকসই রুটিন গড়ার ৩টি ধাপ
1. **ক্ষুদ্র লক্ষ্য নির্ধারণ:** দিনে এক পৃষ্ঠা বা ৫টি আয়াত—যা ব্যস্ততম দিনেও বাদ পড়বে না।
2. **নির্দিষ্ট সময় ও স্থান:** ফজরের পর বা ঘুমানোর আগে একটি স্থির সময় বেছে নেওয়া।
3. **বুকমার্ক ও অগ্রগতি সংরক্ষণ:** আমিলুস সালিহাত মেম্বার অ্যাকাউন্টে আপনার পছন্দের আয়াত বুকমার্ক করে রাখুন, যেন পরের দিন ঠিক সেখান থেকেই শুরু করতে পারেন।`,
    `## The Blessing of Consistent Deeds

The Noble Prophet (peace be upon him) said: *"The most beloved deeds to Allah are those done consistently, even if they are small."* (Sahih al-Bukhari & Muslim)

### 3 Steps to Build a Sustainable Routine
1. **Set Small Goals:** One page or 5 verses a day—something achievable even on your busiest schedule.
2. **Fix a Time and Space:** Choose a calm daily anchor such as after Fajr or right before sleep.
3. **Save Bookmarks & Progress:** Bookmark your favorite verses inside your Amilus Salihat member account so you can resume smoothly every single day.`,
  ],

  // Article 6 (0005)
  [
    `## আদর্শ সমাজের কুরআনিক সংবিধান

পবিত্র কুরআন মানুষকে কেবল ব্যক্তিক ইবাদতে সীমাবদ্ধ রাখেনি; বরং একটি ন্যায়নিষ্ঠ, দয়ালু ও দায়িত্বশীল সমাজ গঠনের সুস্পষ্ট তাগিদ দিয়েছে। সূরা আন-নাহলের ৯০ নং আয়াতে আল্লাহ তাআলা বলেন:

> “নিশ্চয় আল্লাহ ন্যায়বিচার, অনুগ্রহ (ইহসান) ও আত্মীয়-স্বজনকে দানের নির্দেশ দেন...” (সূরা নাহল ১৬:৯০)

### সমাজ গঠনের তিনটি কুরআনিক ভিত্তি
1. **আদল বা ন্যায়বিচার:** প্রতিটি নাগরিক ও পরিবারে হক আদায় করা, আমানত রক্ষা করা এবং দুর্বলের ওপর জুলুম রোধ করা।
2. **ইনফাক বা সম্পদের কল্যাণমুখী প্রবাহ:** এতিম, মিসকিন, বিধবা ও অভাবীদের প্রয়োজনকে নিজের স্বার্থের অংশ মনে করা (সূরা যারিয়াত ৫১:১৯)।
3. **ইলম ও তাদাব্বুর:** কুরআনের অর্থবোধক চর্চা যেন মানুষের চরিত্রকে নম্র, সত্যবাদী ও পরোপকারী করে তোলে।`,
    `## The Quranic Constitution of an Ideal Society

The Noble Quran never confines believers to private devotion alone; rather, it strongly calls for building a just, compassionate, and responsible society. In Surah An-Nahl (16:90), Allah commands:

> "Indeed, Allah orders justice, excellence (Ihsan), and giving to relatives..." (Surah An-Nahl 16:90)

### Three Quranic Pillars of Society Building
1. **Adl (Justice):** Fulfilling rights across every household and community, safeguarding trusts, and preventing oppression of the weak.
2. **Infaq (Welfare Circulation of Wealth):** Viewing the needs of orphans, the poor, widows, and the destitute as a rightful share within our own sustenance (Surah Adh-Dhariyat 51:19).
3. **Ilm & Tadabbur (Knowledge & Reflection):** Engaging thoughtfully with Quranic meanings so our character grows humble, truthful, and helpful to others.`,
  ],

  // Article 7 (0005)
  [
    `## ইনফাক ফি সাবিলিল্লাহ কেন কুরআনে এত গুরুত্ব পেয়েছে?

পবিত্র কুরআনে সালাতের পরই সবচেয়ে বেশি জোর দেওয়া হয়েছে **ইনফাক** বা আল্লাহর পথে মানুষের কল্যাণে ব্যয়ের ওপর। কারণ দান কেবল গরিবের ক্ষুধা মেটায় না, দাতার হৃদয় থেকে কৃপণতা ও অহংকারও দূর করে।

### কুরআনিক দানের তিনটি মূলনীতি
- **খোঁটা ও কষ্ট না দেওয়া (সূরা বাকারাহ ২:২৬২–২৬৪):** যে দানের পর খোঁটা দেওয়া হয় বা গ্রহীতাকে অসম্মান করা হয়, তা দানের সওয়াব নষ্ট করে দেয়।
- **ধারাবাহিকতা ও সামর্থ্য অনুযায়ী দান:** সামর্থ্য বেশি হোক বা কম, নিয়মিত দান সমাজের স্থায়ী কল্যাণমূলক প্রকল্পগুলো সচল রাখে।
- **স্বচ্ছতা ও সুষম বণ্টন:** যাকাত ও সদকা যেন সঠিক খাতে—এতিম, ঋণগ্রস্ত, চিকিৎসা, শিক্ষা ও স্বাবলম্বীকরণে—পৌঁছায় তা নিশ্চিত করা।`,
    `## Why Does the Quran Emphasize Infaq Fi Sabilillah So Strongly?

Right after establishing Salah, the Noble Quran places utmost emphasis on **Infaq**—spending in the way of Allah for human welfare. Charity not only relieves the hunger of the needy, it also purifies the giver's heart from stinginess and pride.

### Three Quranic Principles of Giving
- **No Reminders or Hurtful Words (Al-Baqarah 2:262–264):** Charity followed by reminders of favor or disrespect toward the recipient nullifies its reward.
- **Consistency According to Means:** Whether large or small, regular giving keeps enduring community welfare projects alive.
- **Transparency & Balanced Distribution:** Ensuring Zakat and Sadaqah reach rightful recipients—orphans, debtors, healthcare, education, and self-reliance initiatives.`,
  ],
];

const EXACT_BN_TO_EN = new Map<string, string>(
  EXACT_PAIRS.map(([bn, en]) => [normalizeLookupKey(bn), en])
);

// Populate sentence-by-sentence lookups automatically from seeded content so partial paragraphs/quotes match verbatim too
for (const [bn, en] of EXACT_PAIRS) {
  const bnLines = bn.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const enLines = en.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  if (bnLines.length === enLines.length && bnLines.length > 1) {
    for (let i = 0; i < bnLines.length; i++) {
      const k = normalizeLookupKey(bnLines[i]);
      if (!EXACT_BN_TO_EN.has(k)) {
        EXACT_BN_TO_EN.set(k, enLines[i]);
      }
      // Also strip leading markdown symbols so both HTML paragraphs & markdown nodes match
      const bnClean = normalizeLookupKey(bnLines[i].replace(/^(#{1,6}\s+|[*\->]\s+|\d+\.\s+)/, ""));
      const enClean = enLines[i].replace(/^(#{1,6}\s+|[*\->]\s+|\d+\.\s+)/, "").trim();
      if (bnClean && enClean && !EXACT_BN_TO_EN.has(bnClean)) {
        EXACT_BN_TO_EN.set(bnClean, enClean);
      }
    }
  }
}

/**
 * Phrase/word glossary ordered longest-first for synchronous fallback translation
 * of newly authored Bengali content or custom database entries.
 */
const GLOSSARY_PAIRS: ReadonlyArray<[string, string]> = [
  ["আমিলুস সালিহাত", "Amilus Salihat"],
  ["পবিত্র কুরআন", "the Noble Quran"],
  ["কুরআনুল কারীম", "the Noble Quran"],
  ["আল্লাহ তাআলা", "Allah Almighty"],
  ["আল্লাহর পথে", "in the way of Allah"],
  ["আল্লাহর সন্তুষ্টির জন্য", "for the pleasure of Allah"],
  ["রাসূলুল্লাহ (সা.)", "the Messenger of Allah (peace be upon him)"],
  ["নবী করীম (সা.)", "the Noble Prophet (peace be upon him)"],
  ["সূরা আল-ফাতিহা", "Surah Al-Fatihah"],
  ["সূরা আল-বাকারাহ", "Surah Al-Baqarah"],
  ["সূরা বাকারাহ", "Surah Al-Baqarah"],
  ["সূরা আল-আসর", "Surah Al-Asr"],
  ["সূরা আল-মুলক", "Surah Al-Mulk"],
  ["সাদকাহ জারিয়াহ", "Sadaqah Jariyah"],
  ["সদকায়ে জারিয়াহ", "Sadaqah Jariyah"],
  ["শব্দে শব্দে", "word by word"],
  ["শব্দে-শব্দে", "word-by-word"],
  ["কুরআন শিক্ষা", "Quran education"],
  ["সমাজকল্যাণ", "social welfare"],
  ["মানবকল্যাণ", "humanitarian welfare"],
  ["এতিম ও বিধবা", "orphans and widows"],
  ["এতিম শিশুদের", "orphan children"],
  ["বিনামূল্যে", "free of cost"],
  ["বিশুদ্ধ পানি", "clean water"],
  ["শীতবস্ত্র বিতরণ", "winter blanket distribution"],
  ["জরুরি খাদ্য", "emergency food"],
  ["ত্রাণ সহায়তা", "relief aid"],
  ["চিকিৎসা সহায়তা", "medical assistance"],
  ["শিক্ষা সহায়তা", "education support"],
  ["আত্মনির্ভর", "self-reliant"],
  ["স্বাবলম্বীকরণ", "self-reliance"],
  ["পাঠ করুন", "recite"],
  ["প্রতিপালক", "Lord"],
  ["সৎকর্ম", "righteous deeds"],
  ["ঈমান", "faith"],
  ["সালাত", "Salah"],
  ["যাকাত", "Zakat"],
  ["সদকা", "Sadaqah"],
  ["ইনফাক", "Infaq"],
  ["তাদাব্বুর", "Tadabbur"],
  ["তাফসীর", "Tafsir"],
  ["দাওয়াহ", "Da'wah"],
  ["অনুদান", "donation"],
  ["তহবিল", "fund"],
  ["স্বেচ্ছাসেবক", "volunteer"],
  ["সদস্য", "member"],
  ["উপকারভোগী", "beneficiary"],
  ["পরিবার", "family"],
  ["মানুষ", "people"],
  ["সমাজ", "society"],
  ["বাংলাদেশ", "Bangladesh"],
  ["ঢাকা", "Dhaka"],
  ["সিলেট", "Sylhet"],
  ["চট্টগ্রাম", "Chattogram"],
  ["উত্তরবঙ্গ", "Northern Bengal"],
  ["অনলাইন", "Online"],
  ["নিয়মিত", "regular"],
  ["প্রতিদিন", "daily"],
  ["প্রতি মাসে", "monthly"],
  ["এককালীন", "one-time"],
  ["আয়াত", "verse"],
  ["সূরা", "Surah"],
  ["কুরআন", "Quran"],
  ["আল্লাহ", "Allah"],
  ["এবং", "and"],
  ["ও", "and"],
  ["অথবা", "or"],
  ["কিন্তু", "but"],
  ["তবে", "however"],
  ["জন্য", "for"],
  ["থেকে", "from"],
  ["পর্যন্ত", "until"],
  ["মাধ্যমে", "through"],
  ["সাথে", "with"],
  ["সহ", "with"],
  ["মধ্যে", "among"],
  ["প্রতি", "toward"],
  ["উপর", "upon"],
  ["নিশ্চয়", "indeed"],
  ["সুতরাং", "therefore"],
  ["কেবল", "only"],
  ["সব", "all"],
  ["নতুন", "new"],
  ["প্রবন্ধ", "article"],
  ["কার্যক্রম", "activity"],
  ["প্রকল্প", "project"],
  ["কর্মসূচি", "program"],
  ["উদ্যোগ", "initiative"],
  ["সহায়তা", "support"],
  ["বিতরণ", "distribution"],
  ["দান", "charity"],
  ["শিক্ষা", "education"],
  ["খাদ্য", "food"],
  ["পানি", "water"],
  ["স্বাস্থ্য", "health"],
  ["প্রশিক্ষণ", "training"],
  ["মসজিদ", "masjid"],
  ["মক্তব", "maktab"],
  ["এতিম", "orphan"],
  ["বিধবা", "widow"],
  ["দরিদ্র", "poor"],
  ["অভাবগ্রস্ত", "needy"],
  ["বন্যা", "flood"],
  ["দুর্যোগ", "disaster"],
  ["সেবা", "service"],
  ["ন্যায়বিচার", "justice"],
  ["ধৈর্য", "patience"],
  ["সত্য", "truth"],
  ["শান্তি", "peace"],
  ["কল্যাণ", "welfare"],
  ["আলো", "light"],
  ["জীবন", "life"],
  ["হৃদয়", "heart"],
  ["জ্ঞান", "knowledge"],
  ["অর্থ", "meaning"],
  ["অনুবাদ", "translation"],
  ["উচ্চারণ", "transliteration"],
  ["তিলাওয়াত", "recitation"],
  ["ধন্যবাদ", "thank you"],
  ["স্বাগতম", "welcome"],
  ["শুক্রবার", "Friday"],
  ["সাপ্তাহিক", "weekly"],
  ["সকাল", "morning"],
  ["সন্ধ্যা", "evening"],
  ["রাত", "night"],
  ["নফসে আম্মারা", "Nafs al-Ammarah (the commanding self)"],
  ["নফসে লাউওয়ামা", "Nafs al-Lawwamah (the self-reproaching soul)"],
  ["নফসে লাওয়ামা", "Nafs al-Lawwamah (the self-reproaching soul)"],
  ["নফসে মুতমাইন্না", "Nafs al-Mutmainnah (the tranquil soul)"],
  ["নফস", "self (nafs)"],
  ["ব্যক্তিসত্তা বা নিজে", "Personality or Self"],
  ["ব্যক্তিসত্তা", "personality"],
  ["আত্মশুদ্ধি", "self-purification"],
  ["আত্মসংযম", "self-restraint"],
  ["আত্মসমালোচনা", "self-reflection"],
  ["আত্মা", "soul"],
  ["সত্তা", "self / being"],
  ["নিজেকে", "oneself"],
  ["নিজেদের", "our / their own"],
  ["নিজের", "one's own"],
  ["নিজেই", "oneself"],
  ["নিজে", "self / oneself"],
  ["তাযকিয়া", "tazkiyah (purification)"],
  ["তাজকিয়া", "tazkiyah (purification)"],
  ["তাকওয়া", "taqwa (God-consciousness)"],
  ["ইখলাস", "sincerity (ikhlas)"],
  ["তওবা", "repentance (tawbah)"],
  ["তাওবা", "repentance (tawbah)"],
  ["সবর", "patience (sabr)"],
  ["শোকর", "gratitude (shukr)"],
  ["শুকরিয়া", "gratitude"],
  ["তাওয়াক্কুল", "trust in Allah (tawakkul)"],
  ["দোয়া", "supplication (dua)"],
  ["দুআ", "supplication (dua)"],
  ["যিকির", "remembrance (dhikr)"],
  ["জিকির", "remembrance (dhikr)"],
  ["আখিরাত", "the Hereafter"],
  ["দুনিয়া", "this world (dunya)"],
  ["পৃথিবী", "the world"],
  ["জান্নাত", "Paradise"],
  ["জাহান্নাম", "Hellfire"],
  ["কিয়ামত", "Day of Judgment"],
  ["বিচার দিবস", "Day of Judgment"],
  ["কবর", "the grave"],
  ["নবী", "Prophet"],
  ["রাসূল", "Messenger"],
  ["রাসুল", "Messenger"],
  ["সাহাবা", "Companions"],
  ["সাহাবী", "Companion"],
  ["হাদীস", "Hadith"],
  ["হাদিস", "Hadith"],
  ["সুন্নাহ", "Sunnah"],
  ["সুন্নাত", "Sunnah"],
  ["তাফসীর", "Tafsir"],
  ["তাফসির", "Tafsir"],
  ["শরীয়ত", "Shariah"],
  ["শরিয়ত", "Shariah"],
  ["মুসলিম", "Muslim"],
  ["মুমিন", "believer"],
  ["ইসলামী", "Islamic"],
  ["ইসলামি", "Islamic"],
  ["ইসলামিক", "Islamic"],
  ["উম্মাহ", "Ummah"],
  ["রব", "Lord"],
  ["দীন", "religion (Deen)"],
  ["নেক আমল", "righteous deeds"],
  ["সৎকর্ম", "righteous deeds"],
  ["সৎকাজ", "good deeds"],
  ["সৎ", "righteous"],
  ["পাপ", "sin"],
  ["গুনাহ", "sin"],
  ["সওয়াব", "reward"],
  ["সাওয়াব", "reward"],
  ["নেক", "righteous"],
  ["ভালো-মন্দ", "good and evil"],
  ["ভালো", "good"],
  ["ভাল", "good"],
  ["মন্দ", "evil"],
  ["খারাপ", "bad"],
  ["ন্যায়", "justice"],
  ["অন্যায়", "injustice"],
  ["সত্যিই", "truly"],
  ["সত্য", "truth"],
  ["মিথ্যা", "falsehood"],
  ["সততা", "honesty"],
  ["আমানত", "trust"],
  ["ধৈর্য", "patience"],
  ["ক্ষমা", "forgiveness"],
  ["দয়া", "mercy"],
  ["করুণা", "compassion"],
  ["বিনয়", "humility"],
  ["অহংকার", "arrogance"],
  ["হিংসা", "envy"],
  ["লোভ", "greed"],
  ["ক্রোধ", "anger"],
  ["রাগ", "anger"],
  ["ভয়", "fear"],
  ["ভয়ের", "of fear"],
  ["হালাল", "halal"],
  ["হারাম", "haram"],
  ["ফরজ", "obligatory (fard)"],
  ["ফরয", "obligatory (fard)"],
  ["ওয়াজিব", "wajib"],
  ["নফল", "voluntary (nafl)"],
  ["মসজিদ", "mosque"],
  ["মাদ্রাসা", "madrasa"],
  ["এতিমখানা", "orphanage"],
  // Connectors, pronouns, question words & adverbs
  ["এবং", "and"],
  ["ও", "and"],
  ["আরও", "more"],
  ["আরো", "more"],
  ["আর", "and"],
  ["অথবা", "or"],
  ["নতুবা", "otherwise"],
  ["বা", "or"],
  ["কিন্তু", "but"],
  ["তবে", "however"],
  ["যদিও", "although"],
  ["যদি", "if"],
  ["তবুও", "yet"],
  ["তাও", "even so"],
  ["সুতরাং", "therefore"],
  ["অতএব", "therefore"],
  ["তাই", "therefore"],
  ["কারণে", "because of"],
  ["কারণ", "reason"],
  ["কেননা", "because"],
  ["ফলাফল", "result"],
  ["ফলে", "as a result"],
  ["অর্থাৎ", "that is"],
  ["যেমন", "for example"],
  ["যথা", "such as"],
  ["ইত্যাদি", "etc."],
  ["যেন", "so that"],
  ["যাতে", "so that"],
  ["জন্যে", "for"],
  ["জন্য", "for"],
  ["থেকে", "from"],
  ["হতে", "from"],
  ["দ্বারা", "by"],
  ["দিয়ে", "with"],
  ["কর্তৃক", "by"],
  ["মধ্যে", "in"],
  ["ভেতরে", "inside"],
  ["বাইরে", "outside"],
  ["উপরে", "above"],
  ["উপর", "on"],
  ["নিচে", "below"],
  ["সামনে", "in front"],
  ["পিছনে", "behind"],
  ["পাশে", "beside"],
  ["সাথে", "with"],
  ["সঙ্গে", "with"],
  ["ছাড়া", "without"],
  ["ব্যতীত", "except"],
  ["পর্যন্ত", "until"],
  ["পরে", "after"],
  ["পর", "after"],
  ["আগে", "before"],
  ["পূর্বে", "before"],
  ["প্রতিটি", "every"],
  ["প্রত্যেক", "each"],
  ["প্রতি", "towards"],
  ["দিকে", "towards"],
  ["কাছে", "near"],
  ["বিষয়ে", "about"],
  ["বিষয়বস্তু", "content"],
  ["বিষয়", "topic"],
  ["সম্পর্কে", "about"],
  ["মাধ্যমে", "through"],
  ["সাহায্যে", "with help of"],
  ["ক্ষেত্রে", "in terms of"],
  ["অনুযায়ী", "according to"],
  ["মতো", "like"],
  ["মত", "like"],
  ["আমি", "I"],
  ["আমার", "my"],
  ["আমাকে", "me"],
  ["আমরা", "we"],
  ["আমাদের", "our"],
  ["তুমি", "you"],
  ["তোমার", "your"],
  ["তোমাকে", "you"],
  ["তোমরা", "you"],
  ["তোমাদের", "your"],
  ["আপনি", "you"],
  ["আপনার", "your"],
  ["আপনাকে", "you"],
  ["আপনারা", "you"],
  ["আপনাদের", "your"],
  ["তিনি", "he/she"],
  ["তাঁর", "his/her"],
  ["তার", "his/her"],
  ["তাঁকে", "him/her"],
  ["তাকে", "him/her"],
  ["তাঁরা", "they"],
  ["তারা", "they"],
  ["তাঁদের", "their"],
  ["তাদের", "their"],
  ["সে", "he/she"],
  ["যিনি", "who"],
  ["যাঁর", "whose"],
  ["যার", "whose"],
  ["যারা", "those who"],
  ["যাদের", "whose"],
  ["যা", "what / which"],
  ["এটিই", "this very"],
  ["এটি", "this"],
  ["এটা", "this"],
  ["এই", "this"],
  ["সেই", "that"],
  ["এসব", "these"],
  ["এখানে", "here"],
  ["সেখানে", "there"],
  ["কোথায়", "where"],
  ["কখন", "when"],
  ["কিভাবে", "how"],
  ["কীভাবে", "how"],
  ["কেন", "why"],
  ["কী", "what"],
  ["কি", "what"],
  ["কোনোভাবে", "somehow"],
  ["কোনো", "any"],
  ["কোন", "which"],
  ["সবকিছু", "everything"],
  ["সবাইকে", "everyone"],
  ["সবাই", "everyone"],
  ["সকলের", "everyone's"],
  ["সকলে", "everyone"],
  ["সকল", "all"],
  ["সব", "all"],
  ["অনেকে", "many people"],
  ["অনেক", "many"],
  ["কিছুই", "anything"],
  ["কিছু", "some"],
  ["কেউ", "anyone"],
  ["মোটেও", "not at all"],
  ["নিশ্চয়ই", "certainly"],
  ["অবশ্যই", "certainly"],
  ["কেবলই", "only"],
  ["কেবল", "only"],
  ["শুধু", "only"],
  ["মাত্র", "only"],
  ["এমনকি", "even"],
  ["বিশেষভাবে", "especially"],
  ["বিশেষত", "especially"],
  ["সাধারণত", "generally"],
  ["স্বাভাবিকভাবে", "naturally"],
  ["মূলত", "primarily"],
  ["বাস্তবে", "in reality"],
  ["প্রকৃতপক্ষে", "in fact"],
  ["এখনই", "right now"],
  ["এখনও", "still"],
  ["এখনো", "still"],
  ["এখন", "now"],
  ["তখন", "then"],
  ["আবারও", "once again"],
  ["আবার", "again"],
  ["সবসময়", "always"],
  ["কখনও", "ever"],
  ["কখনো", "ever"],
  ["মাঝে মাঝে", "sometimes"],
  ["বর্তমানে", "currently"],
  ["ভবিষ্যতে", "in future"],
  ["অতীতে", "in past"],
  ["প্রথমে", "at first"],
  ["প্রথম", "first"],
  ["দ্বিতীয়", "second"],
  ["শেষে", "finally"],
  ["শেষ", "end"],
  ["খুব", "very"],
  ["অত্যন্ত", "extremely"],
  ["অধিক", "more"],
  ["কম", "less"],
  ["বেশি", "more"],
  ["বড়", "great / big"],
  ["ছোট", "small"],
  ["নতুন", "new"],
  ["পুরাতন", "old"],
  ["পুরানো", "old"],
  ["সুন্দর", "beautiful"],
  ["চমৎকার", "wonderful"],
  ["গুরুত্বপূর্ণ", "important"],
  ["প্রয়োজনীয়", "necessary"],
  ["জরুরি", "urgent"],
  ["সহজ", "easy"],
  ["কঠিন", "difficult"],
  ["সঠিক", "correct"],
  ["ভুল", "wrong"],
  ["সম্পূর্ণ", "complete"],
  ["পূর্ণ", "full"],
  ["আসল", "real"],
  ["মূল", "main"],
  ["প্রধান", "main"],
  // Common verbs & verb phrases
  ["করা হয়", "is done"],
  ["করতে হবে", "must do"],
  ["করা উচিত", "should do"],
  ["করা দরকার", "needs to be done"],
  ["পাওয়া যায়", "is found"],
  ["আছেন", "are"],
  ["আছে", "is"],
  ["নেই", "is not"],
  ["নাই", "no / not"],
  ["নয়", "is not"],
  ["না", "not"],
  ["হয়", "is"],
  ["হয়েছে", "has become"],
  ["হয়েছিল", "became"],
  ["হচ্ছে", "is becoming"],
  ["হবে", "will be"],
  ["হওয়া", "becoming"],
  ["হয়ে", "being"],
  ["হতে", "to be"],
  ["হলে", "if it is"],
  ["হোক", "may it be"],
  ["করেন", "does"],
  ["করেছেন", "has done"],
  ["করেছে", "has done"],
  ["করেছি", "have done"],
  ["করছে", "is doing"],
  ["করবে", "will do"],
  ["করলে", "if done"],
  ["করুন", "please do"],
  ["করতে", "to do"],
  ["করা", "doing"],
  ["করে", "does"],
  ["করি", "do"],
  ["দেয়", "gives"],
  ["দেওয়া", "giving"],
  ["দিয়েছে", "has given"],
  ["দিন", "day / please give"],
  ["নেয়", "takes"],
  ["নেওয়া", "taking"],
  ["নিয়েছে", "has taken"],
  ["নিয়ে", "with"],
  ["থাকে", "remains"],
  ["থাকা", "staying"],
  ["থাকতে", "to remain"],
  ["থাকবে", "will remain"],
  ["ছিলেন", "was"],
  ["ছিল", "was"],
  ["পারে", "can"],
  ["পারেন", "can"],
  ["পারি", "can"],
  ["পারবে", "will be able"],
  ["পেরেছে", "has managed"],
  ["পারেনি", "could not"],
  ["চাই", "want"],
  ["চায়", "wants"],
  ["চাওয়া", "wanting"],
  ["জানে", "knows"],
  ["জানি", "know"],
  ["জানা", "knowing"],
  ["জানতে", "to know"],
  ["বলেন", "says"],
  ["বলেছেন", "said"],
  ["বলেছে", "has said"],
  ["বলতে", "to say"],
  ["বলা", "saying"],
  ["বলে", "says"],
  ["দেখে", "sees"],
  ["দেখা", "seeing"],
  ["দেখতে", "to see"],
  ["দেখুন", "see"],
  ["এসেছে", "has come"],
  ["আসে", "comes"],
  ["আসা", "coming"],
  ["আসতে", "to come"],
  ["গিয়েছে", "has gone"],
  ["যায়", "goes"],
  ["যাওয়া", "going"],
  ["যেতে", "to go"],
  ["পড়ে", "reads"],
  ["পড়া", "reading"],
  ["পড়তে", "to read"],
  ["পড়ুন", "read"],
  ["লিখুন", "write"],
  ["লিখতে", "to write"],
  ["লিখে", "writes"],
  ["লেখা", "writing"],
  ["পাওয়া", "getting"],
  ["বোঝায়", "means"],
  ["বোঝা", "understanding"],
  ["শেখা", "learning"],
  ["চলে", "goes / continues"],
  ["চলা", "living / walking"],
  ["বাঁচতে", "to live"],
  ["বাঁচা", "living"],
  ["উচিত", "should"],
  ["প্রয়োজন", "need"],
  ["দরকার", "need"],
  ["সম্ভব", "possible"],
  ["অসম্ভব", "impossible"],
  // UI, Editor, Comments & General Nouns
  ["কার্ড শিরোনাম", "Card Title"],
  ["গুরুত্বপূর্ণ পয়েন্ট", "Important Point"],
  ["এখানে কুরআনের আয়াত বা গুরুত্বপূর্ণ উদ্ধৃতি লিখুন...", "Write a Quranic verse or important quote here..."],
  ["এখানে মূল বিষয়বস্তু লিখুন...", "Write the main content here..."],
  ["এখানে লিখুন...", "Write here..."],
  ["টেস্ট পোষ্ট", "Test Post"],
  ["টেস্ট পোস্ট", "Test Post"],
  ["টেস্ট", "Test"],
  ["পোস্ট", "post"],
  ["পোষ্ট", "post"],
  ["আর্টিকেল", "article"],
  ["নিবন্ধ", "article"],
  ["ব্লগ", "blog"],
  ["কমেন্ট", "comment"],
  ["মন্তব্য", "comment"],
  ["পয়েন্ট", "point"],
  ["শিরোনাম", "title"],
  ["উদ্ধৃতি", "quote"],
  ["সংক্ষিপ্ত", "brief"],
  ["বিস্তারিত", "details"],
  ["উদাহরণ", "example"],
  ["প্রশ্ন", "question"],
  ["উত্তর", "answer"],
  ["বার্তা", "message"],
  ["ধন্যবাদ", "Thank you"],
  ["স্বাগতম", "Welcome"],
  ["মাশাআল্লাহ", "MashaAllah"],
  ["সুবহানাল্লাহ", "SubhanAllah"],
  ["আলহামদুলিল্লাহ", "Alhamdulillah"],
  ["জাযাকাল্লাহু খাইরান", "JazakAllahu Khayran"],
  ["জাযাকাল্লাহ", "JazakAllah"],
  ["ইনশাআল্লাহ", "InshaAllah"],
  ["আমীন", "Ameen"],
  ["আমিন", "Ameen"],
  ["শান্তি", "peace"],
  ["হৃদয়", "heart"],
  ["অন্তর", "heart"],
  ["মনে", "in mind"],
  ["মনের", "of mind"],
  ["মন", "mind"],
  ["চিন্তা", "thought"],
  ["ভাবনা", "reflection"],
  ["উপলব্ধি", "realization"],
  ["আচরণ", "behavior"],
  ["চরিত্র", "character"],
  ["অভ্যাস", "habit"],
  ["অবস্থা", "state"],
  ["পর্যায়", "stage"],
  ["ধাপ", "step"],
  ["লক্ষ্য", "goal"],
  ["উদ্দেশ্য", "purpose"],
  ["উপায়", "way"],
  ["সমাধান", "solution"],
  ["সমস্যা", "problem"],
  ["উন্নতি", "progress"],
  ["সফলতা", "success"],
  ["সাফল্য", "success"],
  ["শক্তি", "strength"],
  ["দুর্বলতা", "weakness"],
  ["আলো", "light"],
  ["অন্ধকার", "darkness"],
  ["কল্যাণ", "welfare"],
  ["মঙ্গল", "goodness"],
  ["পথেই", "on the path"],
  ["পথে", "on the path"],
  ["পথের", "of the path"],
  ["পথ", "path"],
  ["ইতিবাচক", "positive"],
  ["নেতিবাচক", "negative"],
  ["মানসিক", "mental"],
  ["আধ্যাত্মিক", "spiritual"],
  ["সামাজিক", "social"],
  ["নৈতিক", "moral"],
  ["পারিবারিক", "family"],
  ["দৈনন্দিন", "daily"],
  ["সংগ্রহ", "collection"],
  ["বণ্টন", "distribution"],
  ["পরিবার", "family"],
  ["শিশু", "child"],
  ["যুবক", "youth"],
  ["নারী", "women"],
  ["পুরুষ", "men"],
  ["পিতা", "father"],
  ["মাতা", "mother"],
  ["ভাই", "brother"],
  ["বোন", "sister"],
  ["বন্ধু", "friend"],
  ["প্রতিবেশী", "neighbor"],
  ["সদস্য", "member"],
  ["স্বেচ্ছাসেবক", "volunteer"],
  ["দাতা", "donor"],
  ["অনুদান", "donation"],
  ["তহবিল", "fund"],
  ["সহায়তা", "assistance"],
  ["সেবা", "service"],
  ["প্রকল্প", "project"],
  ["উদ্যোগ", "initiative"],
  ["কার্যক্রম", "activity"],
  ["কাজ", "work"],
  ["দায়িত্ব", "responsibility"],
  ["অধিকার", "right"],
  ["সম্মান", "respect"],
  ["ভালোবাসা", "love"],
  ["ঐক্য", "unity"],
  ["ভ্রাতৃত্ব", "brotherhood"],
  ["মাস", "month"],
  ["বছর", "year"],
  ["সময়", "time"],
  ["মুহূর্ত", "moment"],
  ["সকাল", "morning"],
  ["সন্ধ্যা", "evening"],
  ["রাত", "night"],
  ["জন", "person"],
  ["জনের", "people's"],
  // Additional vocabulary from custom articles & general Bengali prose
  ["নাফসে আম্মারা", "Nafs al-Ammarah (the commanding self)"],
  ["নাফসে লাউওয়ামা", "Nafs al-Lawwamah (the self-reproaching soul)"],
  ["নাফসে লাওয়ামা", "Nafs al-Lawwamah (the self-reproaching soul)"],
  ["নাফসে মুতমাইন্নাহ", "Nafs al-Mutmainnah (the tranquil soul)"],
  ["নাফসে মুতমাইন্না", "Nafs al-Mutmainnah (the tranquil soul)"],
  ["নাফসকে", "the self (nafs)"],
  ["নাফসের", "of the self (nafs)"],
  ["নাফসে", "in the self (nafs)"],
  ["নাফস", "self (nafs)"],
  ["ব্যক্তিসত্তা বা নিজে", "Personality or Self"],
  ["ভালো-মন্দের", "of good and evil"],
  ["ভাল-মন্দের", "of good and evil"],
  ["সকাল-সন্ধ্যার", "morning and evening"],
  ["লালন-পালন", "nurturing and upbringing"],
  ["মানব-সংকলিত", "human-compiled"],
  ["প্রাপ্তি-অপ্রাপ্তিতে", "in gain and loss"],
  ["বনী-ইসরাঈল", "Bani Israel"],
  ["আশ-শামস", "Ash-Shams"],
  ["আল-বালাদ", "Al-Balad"],
  ["আল-ক্বিয়ামাহ", "Al-Qiyamah"],
  ["আল-ফাজর", "Al-Fajr"],
  ["আর-রাদ", "Ar-Ra'd"],
  ["আল-আহযাব", "Al-Ahzab"],
  ["আল-ইসরা", "Al-Isra"],
  ["আত-তাওবা", "At-Tawbah"],
  ["আত-তওবা", "At-Tawbah"],
  ["আল-ফাতহ", "Al-Fath"],
  ["আত-তালাক", "At-Talaq"],
  ["আল-বাকারা", "Al-Baqarah"],
  ["আল-বাকারাহ", "Al-Baqarah"],
  ["আন-নিসা", "An-Nisa"],
  ["আন-নাজম", "An-Najm"],
  ["আল-হাক্কাহ", "Al-Haqqah"],
  ["ফুসসিলাত", "Fussilat"],
  ["ইউনুস", "Yunus"],
  ["ইউসুফ", "Yusuf"],
  ["ইয়াসীন", "Ya-Sin"],
  ["ইব্রাহীম", "Ibrahim"],
  ["ইনসান", "Al-Insan"],
  ["আল-কাফি", "Al-Kafi"],
  ["সহিহ আল-বুখারি", "Sahih al-Bukhari"],
  ["রব্বুল আলামিন", "Lord of the Worlds (Rabb al-'Alamin)"],
  ["স্ব-পরিচয়", "self-identity"],
  ["বিশেষ দ্রষ্টব্য", "Special Note"],
  ["প্রচলিত অনুবাদ", "Conventional Translation"],
  ["ভাবানুবাদ", "Idiomatic Meaning"],
  ["পাদটীকা", "Footnote"],
  ["উপসংহার", "Conclusion"],
  ["রচয়িতা", "author"],
  ["পরিচয়", "identity"],
  ["উৎস", "source"],
  ["ক্ষুদ্র", "humble / limited"],
  ["চিন্তাভাবনা", "reflections"],
  ["কোনোভাবেই", "by no means"],
  ["চূড়ান্ত", "final"],
  ["অস্বাভাবিক", "unusual"],
  ["চেয়ে", "than"],
  ["অধিকতর", "more"],
  ["গভীর", "deep"],
  ["ব্যাখ্যা", "explanation"],
  ["কিংবা", "or"],
  ["মতামত", "opinion"],
  ["থাকলে", "if there is"],
  ["জানাবেন", "please let us know"],
  ["খাতিরে", "for the sake of"],
  ["সাদরে", "warmly"],
  ["গ্রহণ", "accept"],
  ["করব", "will do"],
  ["তা", "that"],
  ["এর", "its / of this"],
  ["অনুভূতি", "sense / awareness"],
  ["ঢুকিয়ে", "instilled"],
  ["শপথ", "oath / by the"],
  ["ভারসাম্যপূর্ণ", "well-proportioned / balanced"],
  ["অবহিত", "inspired / informed"],
  ["ইলহাম", "inspiration (ilham)"],
  ["পুণ্যের", "of righteousness"],
  ["পুণ্য", "righteousness"],
  ["সফলকাম", "successful"],
  ["পরিশুদ্ধ", "purified"],
  ["ব্যর্থ", "failed"],
  ["কুলুষিত", "corrupted"],
  ["দুটি", "two"],
  ["দেখিয়েছি", "have shown"],
  ["কৃতজ্ঞ", "grateful"],
  ["অকৃতজ্ঞ", "ungrateful"],
  ["লড়াই", "struggle"],
  ["তিনটি", "three"],
  ["নির্দেশকারী", "commanding"],
  ["কুপ্রবৃত্তির", "of base desires"],
  ["প্রবৃত্তির", "of desires"],
  ["প্রবৃত্তি", "desire"],
  ["অনুগ্রহ", "grace"],
  ["আশ্রয়", "refuge"],
  ["অপরিহার্য", "essential"],
  ["তাৎক্ষণিক", "immediate"],
  ["শারীরিক", "physical"],
  ["জাগতিক", "worldly"],
  ["সুখ", "pleasure"],
  ["অনুশোচনাশীল", "self-reproaching"],
  ["লজ্জিত", "ashamed"],
  ["ধিক্কার", "self-reproach"],
  ["নিশ্চিন্ত", "tranquil"],
  ["সন্তুষ্টচিত্তে", "well-pleased"],
  ["সন্তুষ্ট", "pleased"],
  ["শামিল", "join"],
  ["বান্দাদের", "servants"],
  ["দুশ্চিন্তা", "anxiety"],
  ["অন্তরসমূহ", "hearts"],
  ["অস্থিরতা", "restlessness"],
  ["আরোগ্য", "healing"],
  ["উপশম", "relief"],
  ["প্রশান্তি", "tranquility"],
  ["সাকীনা", "serenity (Sakinah)"],
  ["তাকদীরের", "of divine decree"],
  ["সন্তুষ্টি", "contentment"],
  ["ভরসা", "reliance"],
  ["সৎসঙ্গ", "righteous company"],
  ["কৃতজ্ঞতা", "gratitude"],
  ["উপস্থাপন", "presentation"],
  ["সৌন্দর্য", "beauty"],
  ["বনাম", "vs."],
  ["বাস্তব", "real / practical"],
  ["সত্যতা", "authenticity / truth"],
  ["গবেষণা", "research"],
  ["পর্যবেক্ষণ", "observation"],
  ["প্রমাণ", "proof"],
  ["যুক্তি", "reason / logic"],
  ["সংশয়", "doubt"],
  ["সন্দেহ", "doubt"],
  ["অধ্যায়", "chapter"],
  ["অনুরূপ", "like it"],
  ["উচ্চারণ", "pronunciation"],
  ["মানদণ্ড", "criterion"],
  ["ঐশী", "divine"],
  ["সাহিত্যিক", "literary"],
  ["বাস্তবমুখী", "practical"],
  ["চ্যালেঞ্জ", "challenge"],
  ["নিরিখে", "in light of"],
  ["সার্বিক", "comprehensive"],
  ["কার্যকারিতা", "effectiveness"],
  ["বুদ্ধিবৃত্তিক", "intellectual"],
  ["অনুসন্ধান", "inquiry"],
  ["অসংখ্য", "countless"],
  ["গ্রন্থ", "book"],
  ["রচিত", "authored"],
  ["ওহি", "revelation (Wahy)"],
  ["সুবিচার", "justice"],
  ["সমতা", "equity"],
  ["সর্বজনীন", "universal"],
  ["মানবকল্যাণ", "human welfare"],
  ["কার্যকারণ", "causality"],
  ["সুসংগত", "coherent"],
  ["জীবনব্যবস্থা", "way of life"],
  ["অভ্যন্তরীণ", "internal"],
  ["অসংগতিহীনতা", "non-contradiction"],
  ["অর্থসহ", "with meaning"],
  ["মুক্ত", "free"],
];

export const SURAH_NAME_BN_TO_SIMPLE: Record<number, string> = {
  1: "Al-Fatihah", 2: "Al-Baqarah", 3: "Ali 'Imran", 4: "An-Nisa", 5: "Al-Ma'idah",
  6: "Al-An'am", 7: "Al-A'raf", 8: "Al-Anfal", 9: "At-Tawbah", 10: "Yunus",
  11: "Hud", 12: "Yusuf", 13: "Ar-Ra'd", 14: "Ibrahim", 15: "Al-Hijr",
  16: "An-Nahl", 17: "Al-Isra", 18: "Al-Kahf", 19: "Maryam", 20: "Taha",
  21: "Al-Anbya", 22: "Al-Hajj", 23: "Al-Mu'minun", 24: "An-Nur", 25: "Al-Furqan",
  26: "Ash-Shu'ara", 27: "An-Naml", 28: "Al-Qasas", 29: "Al-'Ankabut", 30: "Ar-Rum",
  31: "Luqman", 32: "As-Sajdah", 33: "Al-Ahzab", 34: "Saba", 35: "Fatir",
  36: "Ya-Sin", 37: "As-Saffat", 38: "Sad", 39: "Az-Zumar", 40: "Ghafir",
  41: "Fussilat", 42: "Ash-Shuraa", 43: "Az-Zukhruf", 44: "Ad-Dukhan", 45: "Al-Jathiyah",
  46: "Al-Ahqaf", 47: "Muhammad", 48: "Al-Fath", 49: "Al-Hujurat", 50: "Qaf",
  51: "Adh-Dhariyat", 52: "At-Tur", 53: "An-Najm", 54: "Al-Qamar", 55: "Ar-Rahman",
  56: "Al-Waqi'ah", 57: "Al-Hadid", 58: "Al-Mujadila", 59: "Al-Hashr", 60: "Al-Mumtahanah",
  61: "As-Saf", 62: "Al-Jumu'ah", 63: "Al-Munafiqun", 64: "At-Taghabun", 65: "At-Talaq",
  66: "At-Tahrim", 67: "Al-Mulk", 68: "Al-Qalam", 69: "Al-Haqqah", 70: "Al-Ma'arij",
  71: "Nuh", 72: "Al-Jinn", 73: "Al-Muzzammil", 74: "Al-Muddaththir", 75: "Al-Qiyamah",
  76: "Al-Insan", 77: "Al-Mursalat", 78: "An-Naba", 79: "An-Nazi'at", 80: "'Abasa",
  81: "At-Takwir", 82: "Al-Infitar", 83: "Al-Mutaffifin", 84: "Al-Inshiqaq", 85: "Al-Buruj",
  86: "At-Tariq", 87: "Al-A'la", 88: "Al-Ghashiyah", 89: "Al-Fajr", 90: "Al-Balad",
  91: "Ash-Shams", 92: "Al-Layl", 93: "Ad-Duhaa", 94: "Ash-Sharh", 95: "At-Tin",
  96: "Al-'Alaq", 97: "Al-Qadr", 98: "Al-Bayyinah", 99: "Az-Zalzalah", 100: "Al-'Adiyat",
  101: "Al-Qari'ah", 102: "At-Takathur", 103: "Al-'Asr", 104: "Al-Humazah", 105: "Al-Fil",
  106: "Quraysh", 107: "Al-Ma'un", 108: "Al-Kawthar", 109: "Al-Kafirun", 110: "An-Nasr",
  111: "Al-Masad", 112: "Al-Ikhlas", 113: "Al-Falaq", 114: "An-Nas",
};

/**
 * Resolves a stored last-read Surah name cleanly into English when lang === "en",
 * without risking false matches of short Surah meanings (e.g. "নারী", "সময়", "আলো") in prose.
 */
export function translateSurahNameBnToEn(surahNumber: number, nameBn: string): string {
  const mapped = SURAH_NAME_BN_TO_SIMPLE[surahNumber];
  if (mapped) return mapped;
  return instantTranslateBnToEn(nameBn);
}

function cleanTranslationKey(str: string): string {
  return toAsciiDigits(str)
    .normalize("NFC")
    .replace(/&nbsp;|&#160;|\u00a0/gi, " ")
    .replace(/[\u200B-\u200F\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const CUSTOM_SEGMENT_EXACT_PAIRS: Array<[string, string]> = [
  // Category & Custom Post Metadata
  ["Nafs (নাফস)", "Nafs (Self)"],
  ["Nafs (ব্যক্তিসত্তা বা নিজে) (Personality or Self)", "Nafs (Personality or Self)"],
  ["Nafs (ব্যক্তিসত্তা বা নিজে)", "Nafs (Personality or Self)"],
  ["নির্দেশকারী ব্যক্তিসত্তা", "the commanding self"],
  ["অনুশোচনাশীল ব্যক্তিসত্তা", "the self-reproaching soul"],
  ["নিশ্চিন্ত ব্যক্তিসত্তা", "the tranquil soul"],
  [
    "গুরুত্বপূর্ণ পয়েন্ট কুরআন নিয়ে আমাদের ক্ষুদ্র উপলব্ধি ও চিন্তাভাবনা কোনোভাবেই চূড়ান্ত নয়। আমি মানুষ, তাই বোঝার ক্ষেত্রে ভুল থাকা অস্বাভাবিক নয়। এর চেয়ে অধিকতর সঠিক, গভীর বা সুন্দর কোনো ব্যাখ্যা কিংবা মতামত আপনাদের...",
    "Important Point: Our humble reflections and understanding of the Quran are by no means final. I am human, so it is natural to have limitations in understanding. If you know of any deeper or clearer explanation, please share it...",
  ],
  // personality-or-self segments
  [
    "কুরআন নিয়ে আমাদের ক্ষুদ্র উপলব্ধি ও চিন্তাভাবনা কোনোভাবেই চূড়ান্ত নয়।",
    "Our humble reflections and understanding of the Quran are by no means final.",
  ],
  [
    "আমি মানুষ, তাই বোঝার ক্ষেত্রে ভুল থাকা অস্বাভাবিক নয়।",
    "I am human, so making mistakes in understanding is not unusual.",
  ],
  [
    "এর চেয়ে অধিকতর সঠিক, গভীর বা সুন্দর কোনো ব্যাখ্যা কিংবা মতামত আপনাদের জানা থাকলে অবশ্যই জানাবেন।",
    "If you know of a more accurate, deeper, or clearer explanation or perspective, please do let us know.",
  ],
  [
    "সত্য ও কল্যাণের খাতিরে তা সাদরে গ্রহণ করব, ইনশাআল্লাহ।",
    "For the sake of truth and goodness, we will gladly accept it, InshaAllah.",
  ],
  [
    "নাফসে ভালো-মন্দের অনুভূতি ঢুকিয়ে দেওয়া",
    "Instilling Awareness of Right and Wrong into the Self (Nafs)",
  ],
  [
    "1. (১) আর শপথ নাফসের, (২) এবং যিনি নাফসকে ভারসাম্যপূর্ণ করেছেন (তাঁরও শপথ)। (সূরা আশ-শামস ৯১, আয়াত ৭)",
    "1. By the soul (nafs) and Him who proportioned it. (Surah Ash-Shams 91:7)",
  ],
  [
    "2. (১) তখন নাফসকে অবহিত করেছেন (অর্থাৎ ইলহাম করেছেন) নাফসের পাপ ও নাফসের পুণ্যের। (সূরা আশ-শামস ৯১, আয়াত ৮)",
    "2. And inspired it with discernment of its wickedness and its righteousness. (Surah Ash-Shams 91:8)",
  ],
  [
    "3. (১) অবশ্যই সফলকাম হয়েছে সে, যে তাকে পরিশুদ্ধ করেছে। (সূরা আশ-শামস ৯১, আয়াত ৯)",
    "3. He has certainly succeeded who purifies it. (Surah Ash-Shams 91:9)",
  ],
  [
    "4. (১) এবং অবশ্যই ব্যর্থ হয়েছে সে, যে তাকে কুলুষিত করেছে। (সূরা আশ-শামস ৯১, আয়াত ১০)",
    "4. And he has failed who corrupts it. (Surah Ash-Shams 91:10)",
  ],
  [
    "5. (১) এবং আমরা তাকে দুটি পথ দেখিয়েছি (ভালো ও মন্দ পথ দেখিয়েছে)। (সূরা আল-বালাদ ৯০, আয়াত ১০)",
    "5. And We have shown him the two ways (of good and evil). (Surah Al-Balad 90:10)",
  ],
  [
    "6. (১) নিশ্চয়ই আমরা তাকে পথ দেখিয়েছি, হয়তো কৃতজ্ঞ হবে নয়তো অকৃতজ্ঞ হবে। (সূরা ইনসান ৭৬, আয়াত ৩)",
    "6. Indeed, We guided him to the way, be he grateful or ungrateful. (Surah Al-Insan 76:3)",
  ],
  [
    "মানুষের ভেতরে পাপ ও পুণ্যের মধ্যে (অর্থাৎ ফুযূর এবং তাকওয়ার মধ্যে) যে সার্বক্ষণিক লড়াই চলে, সেই লড়াইয়ের ফলাফলের ওপর ভিত্তি করে একই নাফস জীবনের বিভিন্ন পর্যায়ে তিনটি অবস্থার মধ্য দিয়ে যায়।",
    "Based on the constant inner struggle between sin and righteousness (fujur and taqwa), the same self (nafs) passes through three states at different stages of life.",
  ],
  [
    "১. নাফসে আম্মারা (নির্দেশকারী ব্যক্তিসত্তা)",
    "1. Nafs al-Ammarah (The Commanding Self)",
  ],
  [
    "3. (১) আর (ইউসুফ নবী বলল) আমি নির্দোষ মনে করি না নাফসকে, (২) নিশ্চয়ই নাফস অবশ্যই নির্দেশ করে মন্দের দিকে, এছাড়া আমার রব যাকে রহমত করেন (সেটা ভিন্ন কথা), (৩) নিশ্চয়ই আমার রব অতি ক্ষমাশীল পরম দয়ালু। (সূরা ইউসুফ ১২, আয়াত ৫৩)",
    "3. And [Prophet Yusuf said:] I do not acquit myself; indeed, the soul (nafs) is a persistent enjoiner of evil, except those upon which my Lord has mercy. Indeed, my Lord is Forgiving and Merciful. (Surah Yusuf 12:53)",
  ],
  [
    "মানুষ যতই সচেতন হোক না কেন, কুপ্রবৃত্তির তাড়না থেকে বাঁচতে হলে আল্লাহর অনুগ্রহ, আত্মসংযম এবং তাঁর ক্ষমা ও দয়ার আশ্রয় অপরিহার্য। এই অবস্থায় নাফস মানুষকে নির্দ্বিধায় পাপের দিকে ধাবিত করে। ভালো-মন্দের বিচার না করে তাৎক্ষণিক শারীরিক ও জাগতিক সুখ খোঁজে।",
    "No matter how mindful a person is, Allah's grace, self-restraint, and His forgiveness and mercy are essential to resist base impulses. In this state, the nafs drives a person recklessly toward sin, chasing immediate physical and worldly pleasure without weighing right from wrong.",
  ],
  [
    "২. নাফসে লাউওয়ামা (অনুশোচনাশীল ব্যক্তিসত্তা)",
    "2. Nafs al-Lawwamah (The Self-Reproaching Soul)",
  ],
  [
    "4. (১) এবং না, আমি শপথ করছি অনুশোচনাশীল নাফসের। (সূরা আল-ক্বিয়ামাহ ৭৫, আয়াত ২)",
    "4. And I swear by the self-reproaching soul (nafs al-lawwamah). (Surah Al-Qiyamah 75:2)",
  ],
  [
    "পাপ ও পুণ্যের মধ্যকার অবস্থান। নাফস কুপ্রবৃত্তির তাড়নায় কোনো পাপ করে ফেললে ভেতরের পুণ্য তাকে তাড়া দেয়। ফলে সে লজ্জিত হয়, নিজেকে ধিক্কার দেয় এবং আল্লাহর কাছে অনুশোচনা করে তওবা করে।",
    "This is the stage between sin and righteousness. When the self slips into sin under desire, its inner conscience pricks it—leading to remorse, self-reproach, and sincere repentance to Allah.",
  ],
  [
    "5. (১) মানুষ কি মনে করে যে, আমরা তার হাড়গুলো কখনো একত্র করব না? (সূরা আল-ক্বিয়ামাহ ৭৫, আয়াত ৩)",
    "5. Does man think that We will not assemble his bones? (Surah Al-Qiyamah 75:3)",
  ],
  [
    "6. (১) হ্যাঁ, আমি সক্ষম (এই বিষয়ের) উপরে যে, আমি তার আঙ্গুলের অগ্রভাগ পর্যন্ত (পুনরায়) নিখুঁতভাবে সাজিয়ে দেব। (সূরা আল-ক্বিয়ামাহ ৭৫, আয়াত ৪)",
    "6. Yes, We are Able even to proportion his very fingertips perfectly. (Surah Al-Qiyamah 75:4)",
  ],
  [
    "7. (১) বরং মানুষ চায় তার সামনের দিনগুলোতে দুষ্কর্ম করে যেতে। (সূরা আল-ক্বিয়ামাহ ৭৫, আয়াত ৫)",
    "7. Yet man wishes to continue in wrongdoing in the days ahead of him. (Surah Al-Qiyamah 75:5)",
  ],
  [
    "৩. নাফসে মুতমাইন্নাহ (নিশ্চিন্ত ব্যক্তিসত্তা)",
    "3. Nafs al-Mutmainnah (The Tranquil Soul)",
  ],
  ["8. (১) ওহে", "8. (1) O"],
  ["নিশ্চিন্ত নাফস", "tranquil soul (nafs)"],
  ["। (সূরা আল-ফাজর ৮৯, আয়াত ২৭)", ". (Surah Al-Fajr 89:27)"],
  [
    "9. (১) তুমি ফিরে আস তোমার রবের দিকে সন্তুষ্টচিত্তে, সন্তোষভাজন হয়ে। (সূরা আল-ফাজর ৮৯, আয়াত ২৮)",
    "9. Return to your Lord, well-pleased and pleasing [to Him]. (Surah Al-Fajr 89:28)",
  ],
  [
    "10. (১) ফলে শামিল হও আমার (নেক) বান্দাদের মধ্যে। (সূরা আল-ফাজর ৮৯, আয়াত ২৯)",
    "10. So enter among My [righteous] servants. (Surah Al-Fajr 89:29)",
  ],
  [
    "11. (১) আর আমার জান্নাতে প্রবেশ কর। (সূরা আল-ফাজর ৮৯, আয়াত ৩০)",
    "11. And enter My Paradise. (Surah Al-Fajr 89:30)",
  ],
  [
    "কুরআনের আলোকে নাফসে মুতমাইন্না গড়ে তোলার উপায়",
    "Cultivating Nafs al-Mutmainnah in the Light of the Quran",
  ],
  [
    "আল্লাহকে সার্বক্ষণিক স্মরণ করার মাধ্যমে অন্তরের দুশ্চিন্তা কিংবা ভয় দূর হয়।",
    "Constant remembrance of Allah removes anxiety and fear from the heart.",
  ],
  ["(১) যারা ঈমান আনে, এবং", "(1) Those who believe, and"],
  ["আল্লাহর স্মরণের মাধ্যমে অন্তরসমূহ নিশ্চিন্ত হয়,", "whose hearts find tranquility through the remembrance of Allah;"],
  ["(২) জেনে রাখো,", "(2) assuredly, it is through"],
  ["আল্লাহর স্মরণের মাধ্যমে অন্তরসমূহ নিশ্চিন্ত হয়।", "the remembrance of Allah that hearts find tranquility."],
  ["(সূরা আর-রাদ ১৩, আয়াত ২৮)", "(Surah Ar-Ra'd 13:28)"],
  [
    "(১) হে সেইসব লোক যারা ঈমান এনেছে, তোমরা আল্লাহকে অধিক স্মরণ করো। (সূরা আল-আহযাব ৩৩, আয়াত ৪১)",
    "(1) O you who believe, remember Allah frequently. (Surah Al-Ahzab 33:41)",
  ],
  [
    "অর্থসহ কুরআন তিলাওয়াত নাফসকে অস্থিরতা থেকে মুক্ত করে",
    "Reciting the Quran with Understanding Frees the Self from Restlessness",
  ],
  [
    "(১) আর আমি কুরআন থেকে অবতীর্ণ করি, তা (অর্থাৎ কুরআন) যাতে আরোগ্য (সিফা) (অর্থাৎ অন্তরের সন্দেহ, লোভ, অহংকার, নির্যাতন, অজ্ঞতার নিরাময়), (২) এবং মুমিনদের জন্য দয়া (রহমত), (৩) আর বৃদ্ধি করে জালিমদের ক্ষতি ব্যতীত (কিছুই) না। (সূরা আল-ইসরা (বনী-ইসরাঈল) ১৭, আয়াত ৮২)",
    "(1) And We send down of the Quran that which is a healing (shifa) and mercy for the believers, while it increases the wrongdoers in nothing except loss. (Surah Al-Isra / Bani Israel 17:82)",
  ],
  [
    "(১) ওহে মানুষ, অবশ্যই তোমাদের নিকট এসেছে তোমাদের প্রতিপালকের হতে উপদেশ (ওয়াজ), (২) ও অন্তরসমূহের মধ্যে যা (রয়েছে সন্দেহ, অজ্ঞতা) তার আরোগ্য (সিফা), (৩) এবং মুমিনদের জন্য পথনির্দেশ (হুদা) ও দয়া (রহমত)। (সূরা ইউনুস ১০, আয়াত ৫৭)",
    "(1) O mankind, there has come to you an admonition from your Lord, a healing for what is in the hearts, and guidance and mercy for the believers. (Surah Yunus 10:57)",
  ],
  [
    "(১) এবং যদি আমরা একে করতাম ভিন্ন (ভাষায়) কুরআন, (২) অবশ্যই তারা বলতো, কেন পরিষ্কার করা হলো না এর আয়াতগুলো, (৩) কি আশ্চর্য কুরআন অনারবি (ভাষা) আর (রাসূল) আরবের, (৪) বলুন, এটি (অর্থাৎ কুরআন) পথনির্দেশন (হুদা) ও আরোগ্য (শিফা) (তাদের) জন্যে যারা ঈমান এনেছে, (৬) এবং যারা ঈমান আনে না, এবং তাদের কানগুলোর মধ্যে বধিরতা (আছে), (৭) এবং তা তাদের উপর (আছে) অন্ধত্ব, (৮) ঐ সব লোককে ডাকা হচ্ছে, যেন তাদেরকে দূরবর্তী স্থান থেকে। (৪১, আয়াত ৪৪)",
    "(1) Had We revealed it as a non-Arabic Quran, they would have said, 'Why are its verses not explained clearly? Non-Arabic and an Arab Messenger?' Say: For those who believe, it is guidance and healing; as for those who do not believe, there is deafness in their ears and blindness upon them—as if called from afar. (Surah Fussilat 41:44)",
  ],
  [
    "শত্রুর জুলুম, অপমান ও নিপীড়নের ফলে মুমিনদের অন্তরে সৃষ্ট মানসিক ও আত্মিক কষ্টের উপশম ও প্রশান্তি।",
    "Relief and inner serenity for the believers' hearts from the emotional and spiritual anguish caused by oppression and persecution.",
  ],
  [
    "(১) তাদের হত্যা করো, (২) আল্লাহ তোমাদের হাত দিয়ে তাদের শাস্তি দেবেন, (৩) এবং তাদেরকে লাঞ্ছিত করবেন, (৪) এবং তোমাদেরকে সাহায্য করবেন তাদের বিরুদ্ধে, (৫) আর মুমিন সম্প্রদায়ের অন্তরসমূহকে আরোগ্য (শিফা) দিবেন, (সূরা আত-তাওবা ৯, আয়াত ১৪)",
    "(1) Fight them; Allah will punish them by your hands, disgrace them, grant you victory over them, and heal the breasts of a believing people. (Surah At-Tawbah 9:14)",
  ],
  [
    "নোট: এটি কোনো শারীরিক রোগ বা জখম সারানোর কথা নয়; বরং এটি হলো শত্রুদের কারণে মুমিনদের মনে যে দীর্ঘমেয়াদী মানসিক বেদনা ও কষ্ট তৈরি হয়েছিল, তার নিরাময় বা আত্মিক প্রশান্তি।",
    "Note: This does not refer to physical wounds; rather, it signifies healing the deep emotional grief and spiritual pain endured by the believers under hostility.",
  ],
  [
    "তাকদীরের ওপর সন্তুষ্টি: সূরা আল-ফাজর (৮৯:২৮) এ 'راضية' (সন্তুষ্ট) শব্দটি এসেছে। বিপদ, কষ্ট বা প্রাপ্তি-অপ্রাপ্তিতে আল্লাহর ফয়সালাকে মেনে নেওয়া এবং ধৈর্য ধারণ করা আত্মাকে স্থির রাখে।",
    "Contentment with Divine Decree (Taqdir): Surah Al-Fajr (89:28) mentions 'radiyah' (well-pleased). Accepting Allah's decree with patience in hardship, ease, gain, or loss keeps the soul anchored.",
  ],
  ["ঈমান বৃদ্ধি ও আত্মসমালোচনা:", "Strengthening Faith & Self-Reflection:"],
  [
    "সূরা আল-ফাতহ (৪৮:৪) অনুযায়ী ঈমানের চর্চা অন্তরে",
    "According to Surah Al-Fath (48:4), cultivating faith brings",
  ],
  ["সাকীনা", "Sakinah"],
  [
    "(প্রশান্তি) আনে। নিয়মিত নিজের আমল ও নিয়ত যাচাই করা এবং তাওবা ও ইস্তিগফারের মাধ্যমে গুনাহের বোঝা হালকা করা নাফসকে পরিশুদ্ধ করে।",
    "(serenity) into the heart. Regularly examining one's deeds and intentions and lightening the burden of sin through tawbah and istighfar purifies the soul.",
  ],
  [
    "সকাল-সন্ধ্যার যিকর, সালাতের সিজদাহের পর তাসবিহ এবং",
    "Morning and evening remembrance (dhikr), tasbih in prostration, and",
  ],
  [
    "নাফসে মুতমাইন্না তৈরির অতিরিক্ত কুরআনী ও আমলী পয়েন্ট",
    "Additional Quranic & Practical Points for Developing Nafs al-Mutmainnah",
  ],
  [
    'তাওয়াক্কুল বা আল্লাহর ওপর পূর্ণ ভরসা: নিজের সাধ্যমতো চেষ্টা করার পর ফলাফলের ভার আল্লাহর হাতে ছেড়ে দেওয়া। কুরআনে বলা হয়েছে, "যে ব্যক্তি আল্লাহর ওপর ভরসা করে, তাঁর জন্য তিনিই যথেষ্ট" (সূরা আত-তালাক, ৬৫:৩)। ভরসা দৃঢ় হলে দুশ্চিন্তা কমে।',
    'Tawakkul (Complete Trust in Allah): Doing your sincere best and entrusting the outcome to Allah. The Quran states: "Whoever relies upon Allah — He is sufficient for him" (Surah At-Talaq 65:3). Firm trust eases anxiety.',
  ],
  [
    "সৎসঙ্গ ও পরিশুদ্ধ পরিবেশ: এমন মানুষের সাহচর্য গ্রহণ করা, যাদের দেখলে আল্লাহর কথা মনে পড়ে এবং যাদের কথা ও কাজে তাকওয়া প্রকাশ পায় (সূরা আত-তাওবা, ৯:১১৯)। নেক পরিবেশ আত্মিক স্থিতি ধরে রাখতে সাহায্য করে।",
    "Righteous Companionship & Pure Environment: Keeping the company of truthful people whose character and actions reflect taqwa (Surah At-Tawbah 9:119). Good company helps sustain spiritual steadiness.",
  ],
  [
    "কৃতজ্ঞতা চর্চা: যা আছে তা নিয়ে শোকরগুজার হওয়া। কুরআনের নীতি অনুযায়ী কৃতজ্ঞতা বান্দার অন্তরে প্রাপ্তির অনুভূতি জাগিয়ে তোলে এবং অপ্রাপ্তির আক্ষেপ কমায় (সূরা ইব্রাহীম, ১৪:৭)।",
    "Practicing Gratitude: Being thankful for what one has. By the Quran's principle, gratitude awakens fulfillment in the believer's heart and eases regret over what is lacking (Surah Ibrahim 14:7).",
  ],
  ["বিশেষ দ্রষ্টব্য:", "Special Note:"],
  [
    "(তাতমাইন্না) নিশ্চিত, চিন্তাহীন, শঙ্কামুক্ত (অর্থাৎ মনে কোনো দুশ্চিন্তা, ভয় বা সংশয় না থাকা)।",
    "(Tatmainna): assured, carefree, free of fear and doubt in the heart.",
  ],
  [
    "(১) নিশ্চয়ই আমি তোমাদের রবের প্রতি ঈমান এনেছি, সুতরাং তোমরা আমার কথা শোন। (সূরা ইয়াসীন ৩৬, আয়াত ২৫)",
    "(1) Indeed, I have believed in your Lord, so listen to me. (Surah Ya-Sin 36:25)",
  ],
  [
    "(১) (লোকেরা তাকে হত্যা করে ফেললে) (আল্লাহর পক্ষ থেকে তাকে) বলা হল, প্রবেশ করো জান্নাতে, সে বলল, হায়! আমার সম্প্রদায় (যদি) জানতে পারত। (সূরা ইয়াসীন ৩৬, আয়াত ২৬)",
    "(1) It was said [to him], 'Enter Paradise.' He said, 'I wish my people could know.' (Surah Ya-Sin 36:26)",
  ],
  [
    "(১) তাদের যাদেরকে মৃত্যু ঘটায় ফেরেশতারা ভালো থাকা অবস্থায়, (২) তারা বলবে শান্তি তোমাদের উপর, তোমরা প্রবেশ করো জান্নাতে (১৬: ৩২)",
    "(1) Those whom the angels take in a state of goodness, saying: 'Peace be upon you; enter Paradise.' (Surah An-Nahl 16:32)",
  ],
  [
    "দুনিয়ায় যে ব্যক্তি বিশ্বাস এনে সৎভাবে কর্মসমূহ করার মাধ্যমে অন্তরকে আল্লাহর প্রতি প্রশান্ত রেখেছে, তার জন্য রবের সান্নিধ্যে ফেরা কোনো ভয়ের বিষয় নয়; বরং তা এক পরম মর্যাদা ও আনন্দময় গন্তব্য।",
    "For the person who believes and keeps their heart tranquil toward Allah through righteous deeds in this world, returning to their Lord is nothing to fear—it is an honor and a joyful destination.",
  ],
  // article-mx70mlxw segments
  [
    "কুরআনের রচয়িতা কে? কুরআন নিজের পরিচয় সম্পর্কে কী বলে?",
    "Who Is the Author of the Quran? What Does the Quran Say About Its Own Identity?",
  ],
  [
    "কুরআনের রচয়িতা কে? কুরআন নিজের পরিচয় সম্পর্কে কী বলে? উৎস, ঐশী সত্যতা, সাহিত্যিক ও বাস্তবমুখী চ্যালেঞ্জ এবং ৪:৮২ এর নিরিখে কুরআনের স্ব-পরিচয় ও সার্বিক কার্যকারিতার এক বুদ্ধিবৃত্তিক অনুসন্ধান পৃথিবীতে অসংখ্য গ্রন্থ রচিত...",
    "Who Is the Author of the Quran? What Does the Quran Say About Its Own Identity? An intellectual inquiry into its divine origin, literary & practical challenge, and self-identity in light of 4:82...",
  ],
  [
    "উৎস, ঐশী সত্যতা, সাহিত্যিক ও বাস্তবমুখী চ্যালেঞ্জ এবং ৪:৮২ এর নিরিখে কুরআনের স্ব-পরিচয় ও সার্বিক কার্যকারিতার এক বুদ্ধিবৃত্তিক অনুসন্ধান",
    "An intellectual inquiry into the Quran's origin, divine truth, literary and practical challenge, self-identity, and comprehensive effectiveness in light of 4:82",
  ],
  [
    "পৃথিবীতে অসংখ্য গ্রন্থ রচিত হয়েছে। প্রতিটি গ্রন্থের পেছনেই রয়েছেন কোনো না কোনো রচয়িতা।",
    "Countless books have been written in the world, and behind every book there stands an author.",
  ],
  [
    "কিন্তু কুরআন এমন একটি গ্রন্থ, যা শুধু নিজের বক্তব্য উপস্থাপন করেই থেমে থাকেনি; বরং নিজের উৎস, সত্যতা, গ্রহণযোগ্যতা এবং নির্দেশনার কার্যকারিতা সম্পর্কেও সুস্পষ্ট দাবি করেছে। প্রশ্ন হচ্ছে, কুরআনের রচয়িতা কে? কুরআন কি নিজেই তার রচয়িতার পরিচয় দিয়েছে? এটি কার বাণী? নিজের পরিচয় ও সত্যতা প্রতিষ্ঠার জন্য কুরআন কী ধরনের যুক্তি ও প্রমাণ উপস্থাপন করেছে?",
    "Yet the Quran is a book that did not merely state its message; it also made explicit claims regarding its origin, truth, credibility, and practical effectiveness. Who is the author of the Quran? Does the Quran introduce its own Author, and what arguments and proofs does it offer to establish its authenticity?",
  ],
  ["💡 উপস্থাপনের সৌন্দর্য বনাম বাস্তব সত্যতা", "💡 Beauty of Presentation vs. Objective Truth"],
  [
    "কোনো গ্রন্থ যদি দাবি করে যে সেটি আল্লাহর পক্ষ থেকে এসেছে, তাহলে স্বাভাবিকভাবেই তার দাবির ভিত্তি অনুসন্ধান করা প্রয়োজন। শুধু সুন্দর ভাষা, চমৎকার বাক্যগঠন কিংবা সাহিত্যিক উৎকর্ষ কি কোনো বক্তব্যের সত্যতা প্রমাণ করতে পারে? নিশ্চয়ই নয়। বর্তমানে কৃত্রিম বুদ্ধিমত্তার (AI) সাহায্যে মুহূর্তের মধ্যে লেখা, ছবি ও ভিডিও তৈরি করা সম্ভব। কিন্তু সুন্দরভাবে উপস্থাপন করা আর সত্য হওয়া এক বিষয় নয়। কোনো গবেষণাপত্রের গ্রহণযোগ্যতা যেমন তার যুক্তি, তথ্য ও প্রমাণের ওপর নির্ভর করে, তেমনি কোনো জীবনব্যবস্থার যথার্থতা নির্ধারিত হওয়া উচিত তার নির্দেশনা ও বাস্তব ফলাফলের ভিত্তিতে।",
    "If any book claims to be from Allah, it is only natural to examine the basis of that claim. Can eloquent phrasing or literary excellence alone prove the truth of a statement? Certainly not. Today AI can generate text, images, and video in seconds—yet polished presentation is not the same as truth. Just as a research paper is judged by logic, data, and evidence, a way of life must be evaluated by its guidance and real-world outcomes.",
  ],
  [
    "কুরআনের মূলনীতি: কুরআন মানুষকে অন্ধভাবে বিশ্বাস করতে বলে না। বরং চিন্তা, পর্যবেক্ষণ, গবেষণা ও প্রমাণের ভিত্তিতে সত্য অনুসন্ধানের দ্ব্যর্থহীন আহ্বান জানায়।",
    "Core Principle of the Quran: The Quran does not call people to blind faith; rather, it calls unmistakably for reflection, observation, inquiry, and seeking truth through evidence.",
  ],
  ["কুরআনের অনুরূপ কিছু উপস্থাপনের চ্যালেঞ্জ", "1. The Challenge to Produce Something Like the Quran"],
  ["সূরা আল-বাকারা ২:২৩", "Surah Al-Baqarah 2:23"],
  ["উচ্চারণ:", "Transliteration:"],
  ["প্রচলিত অনুবাদ:", "Conventional Translation:"],
  [
    "আর আমি আমার বান্দার প্রতি যা অবতীর্ণ করেছি, সে বিষয়ে যদি তোমাদের কোনো সন্দেহ থাকে, তবে এর অনুরূপ একটি সূরা নিয়ে এসো এবং আল্লাহ ছাড়া তোমাদের সাহায্যকারীদের ডাকো, যদি তোমরা সত্যবাদী হও।",
    "And if you are in doubt about what We have sent down upon Our servant, then produce a surah the like thereof and call upon your helpers besides Allah, if you should be truthful.",
  ],
  ["ভাবানুবাদ:", "Reflective Rendering:"],
  [
    "আমি আমার বান্দার প্রতি যা অবতীর্ণ করেছি, সে বিষয়ে যদি তোমাদের মনে কোনো সংশয় থাকে, তাহলে এর অনুরূপ কিছু উপস্থাপন করো। আর তোমরা যদি সত্যবাদী হও, তাহলে আল্লাহ ছাড়া তোমাদের সাক্ষী ও সহযোগীদেরও আহ্বান করো।",
    "If you harbor any doubt concerning what We revealed to Our servant, bring forward something comparable to it—and call upon your witnesses and allies besides Allah, if you speak the truth.",
  ],
  ["এখানে", "Here"],
  ["(সুরাহ) এবং", "(surah) and"],
  [
    "(মিসলিহি) শব্দ দুটি বিশেষভাবে তাৎপর্যপূর্ণ। ‘সুরাহ’ শব্দটি সাধারণভাবে কুরআনের একটি অধ্যায় বা সুনির্দিষ্ট অংশ বোঝায়। আর ‘মিসলিহি’ অর্থ তার অনুরূপ বা তার মতো।",
    "(mithlihi) are both especially significant. 'Surah' generally refers to a chapter or distinct section of the Quran, while 'mithlihi' means 'the like thereof'.",
  ],
  [
    "প্রচলিত ব্যাখ্যায় এই আয়াতকে কেবল কুরআনের ভাষাশৈলী, ছন্দ ও সাহিত্যিক উৎকর্ষের অনুরূপ একটি সূরা রচনা করার চ্যালেঞ্জ হিসেবে দেখা হয়। কিন্তু এখানে আরও একটি মৌলিক প্রশ্ন উত্থাপন করা যায়:",
    "In conventional commentary, this verse is treated mainly as a linguistic and literary challenge. Yet a deeper, foundational question can also be raised here:",
  ],
  ["অনুরূপতার গভীর মাত্রা:", "A Deeper Dimension of Comparability:"],
  [
    "কুরআনের অনুরূপ বলতে কি শুধু ছন্দ, শব্দ ও বাক্যের অনুকরণ বোঝানো হয়েছে, নাকি এর বক্তব্য, সামাজিক নির্দেশনা ও জীবনব্যবস্থার কার্যকারিতারও অনুরূপ কিছু উপস্থাপনের আহ্বান রয়েছে?",
    "Does producing something like the Quran mean imitating only rhythm and prose, or does it also challenge humanity to match its ethical message, social guidance, and transformative life system?",
  ],
  [
    "কুরআন নিছক কোনো কবিতার বই বা সাহিত্যিক সংকলন নয়। এতে রয়েছে ব্যক্তির আত্মিক পরিশুদ্ধি, চরিত্র গঠন, সামাজিক সম্পর্ক, সুবিচার, অর্থনৈতিক ভারসাম্য এবং মানবিক ভারসাম্যপূর্ণ জীবনব্যবস্থা প্রতিষ্ঠার সার্বিক বিধান। সুতরাং এর অনুরূপ কিছু উপস্থাপনের প্রশ্নটি কেবল অলঙ্কার ও ভাষার সৌন্দর্যে সীমাবদ্ধ না রেখে নির্দেশনার বাস্তব ফলাফলের দিক থেকেও বিচার করা অপরিহার্য।",
    "The Quran is not merely a book of poetry or literary prose. It sets forth comprehensive principles for inner purification, character building, social harmony, justice, economic balance, and a humane civilization. Therefore, matching it must also be judged by its real-world fruits.",
  ],
  ["পাদটীকা:", "Footnote:"],
  [
    "سُورَةٍ শব্দের সরাসরি অভিধানগত অর্থকে 'সহজে উচ্চতায় আরোহণের ব্যবস্থা' বলা যায় না। এটি একটি সম্ভাব্য অন্তর্নিহিত ব্যাখ্যা, যা শব্দটির প্রচলিত অর্থ থেকে পৃথকভাবে প্রমাণ করতে হবে।",
    "The literal lexical meaning of 'surah' cannot be assumed directly as 'an easy means of ascent'; any such secondary interpretation must be demonstrated independently beyond its established usage.",
  ],
  ["কুরআন কি মানুষের রচনা?", "2. Is the Quran Authored by Humans?"],
  ["সূরা ইউনুস ১০:৩৭", "Surah Yunus 10:37"],
  [
    "আর এই কুরআন এমন নয় যে, আল্লাহ ছাড়া অন্য কেউ তা রচনা করতে পারে। বরং এটি তার পূর্ববর্তী কিতাবের সত্যায়ন এবং কিতাবের বিস্তারিত বিবরণ। এতে কোনো সন্দেহ নেই যে, এটি বিশ্বজগতের প্রতিপালকের পক্ষ থেকে।",
    "And it was not [possible] for this Quran to be produced by other than Allah, but [it is] a confirmation of what was before it and a detailed explanation of the Scripture, about which there is no doubt, from the Lord of the worlds.",
  ],
  [
    "এই কুরআন আল্লাহ ছাড়া অন্য কারও দ্বারা মনগড়াভাবে রচিত হতে পারে না। বরং এটি পূর্ববর্তী কিতাবের সত্যায়ন এবং কিতাবের বিষয়বস্তুর বিস্তারিত ব্যাখ্যা। এতে কোনো সন্দেহ নেই যে, এটি বিশ্বজগতের রবের পক্ষ থেকে।",
    "This Quran could never be fabricated by anyone other than Allah; rather, it confirms earlier revelations and explains Scripture in detail—beyond doubt from the Lord of all worlds.",
  ],
  ["আয়াতটির মূল শব্দসমূহের বিশ্লেষণ", "Analysis of Key Terms in the Verse"],
  ["আরবি শব্দ", "Arabic Word"],
  ["উচ্চারণ", "Pronunciation"],
  ["অর্থ ও প্রায়োগিক তাৎপর্য", "Meaning & Practical Significance"],
  ["অর্থ ও তাত্পর্য", "Meaning & Significance"],
  ["মনগড়াভাবে রচনা করা, মিথ্যা আরোপ করা", "To fabricate, invent, or attribute falsely"],
  ["সত্যায়ন, অন্তর্নিহিত সত্যের সাক্ষ্যদান", "Confirmation and affirmation of enduring truth"],
  ["বিস্তারিত বিবরণ, সুস্পষ্ট ও প্রাতিষ্ঠানিক ব্যাখ্যা", "Detailed exposition and clear clarification"],
  ["প্রতিপালক, বিকাশকারী, কর্তৃত্ব, আইন ও পরিচালনার অধিকারী সত্তা", "Sustainer, Evolver, Sovereign Lawgiver and Director"],
  ["সমগ্র বিশ্বজগৎসমূহ, সমস্ত সৃষ্টিজগতের ক্ষেত্রসমূহ", "All worlds and realms of creation"],
  [
    "এখানে কুরআন নিজের উৎস সম্পর্কে দ্ব্যর্থহীন বক্তব্য দিয়েছে। একই সঙ্গে পূর্ববর্তী কিতাবের সত্যায়ন এবং কিতাবের বিষয়বস্তুর বিস্তারিত ব্যাখ্যা হিসেবেও নিজের অবস্থান স্পষ্ট করেছে।",
    "Here the Quran makes an unequivocal statement about its origin while clarifying its role in confirming prior revelation and detailing Scripture.",
  ],
  [
    "বিশেষভাবে লক্ষণীয়, এখানে কুরআনকে মানুষের মনগড়া রচনা হিসেবে সম্পূর্ণ প্রত্যাখ্যান করা হয়েছে। বরং এর উৎস হিসেবে পরিচয় দেওয়া হয়েছে",
    "Notably, human fabrication is categorically rejected; instead, its source is identified as",
  ],
  [
    "(রব্বুল আলামিন)-কে। 'রব্ব' শব্দের মধ্যে শুধু সাধারণ প্রতিপালনের ধারণাই নেই; এর সঙ্গে জড়িয়ে রয়েছে সার্বভৌম কর্তৃত্ব, সার্বিক পরিচালনা, ধাপে ধাপে লালন-পালন ও পূর্ণতার দিকে বিকশিত করার গভীর শক্তি।",
    "(Rabb al-'Alamin). The concept of 'Rabb' encompasses not merely basic provision, but sovereign authority, governance, gradual nurturing, and guiding creation toward fullness.",
  ],
  [
    "কুরআন মনগড়া হলে তার অনুরূপ কিছু নিয়ে আসার আহ্বান",
    "3. If It Were Fabricated, Bring Forward Its Like",
  ],
  ["সূরা ইউনুস ১০:৩৮", "Surah Yunus 10:38"],
  [
    "তারা কি বলে, সে এটি রচনা করেছে? বলো, তাহলে তোমরা এর অনুরূপ একটি সূরা নিয়ে এসো এবং আল্লাহ ছাড়া যাদের পারো তাদের সবাইকে আহ্বান করো, যদি তোমরা সত্যবাদী হও।",
    "Or do they say, 'He invented it'? Say, 'Then bring forth a surah like it and call upon whoever you can besides Allah, if you should be truthful.'",
  ],
  [
    "তারা কি বলে, এটি মনগড়া রচনা? বলো, তাহলে এর অনুরূপ কিছু উপস্থাপন করো এবং আল্লাহ ছাড়া যাদের তোমরা আহ্বান করতে পারো, তাদের সবাইকে সহযোগিতার জন্য ডাকো, যদি তোমরা সত্যবাদী হও।",
    "Do they claim it is invented? Tell them: bring something comparable to it and summon everyone besides Allah whom you can call upon for support, if you are truthful.",
  ],
  [
    "বাস্তব ফলাফল বনাম নিছক অনুসরণের দাবি",
    "Practical Outcomes vs. Mere Claims of Following",
  ],
  [
    "এখানে কেবল একটি অধ্যায় রচনার কথাই বলা হয়নি, বরং প্রয়োজন হলে পৃথিবীর সকল সহযোগী ও মেধা একত্র করার আহ্বান রয়েছে। কোনো গ্রন্থ বা মতবাদকে অনুসরণ করার দাবি করলেই তার সত্যতা প্রতিষ্ঠিত হয় না। তার নির্দেশনা বাস্তবে কী ফলাফল তৈরি করে, সেটিই হলো মূল বিবেচ্য বিষয়।",
    "The verse invites gathering all human allies and intellect if needed—not merely to compose prose, for claiming to follow a book proves nothing on its own; what truly matters is the real-world fruit of its guidance.",
  ],
  [
    "কোনো জীবনব্যবস্থা যদি সমগ্র মানবজাতির জন্য কল্যাণকর হওয়ার দাবি করে, তাহলে তার নীতিগুলো শুধু একটি নির্দিষ্ট ধর্মীয় বা ভৌগোলিক গোষ্ঠীর সংকীর্ণ স্বার্থ রক্ষা করে কি না, নাকি সমগ্র মানবতার ভারসাম্যপূর্ণ সামষ্টিক কল্যাণ নিশ্চিত করতে পারে—তা পরীক্ষা করা প্রয়োজন। কোনো ব্যবস্থা নিজের জনগোষ্ঠীর জন্য আপাত নিরাপত্তা আনলেও অন্য জনগোষ্ঠীর জন্য যদি শোষণ ও ধ্বংস ডেকে আনে, তবে তা কখনোই বিশ্বজনীন ঐশী ব্যবস্থা হতে পারে না।",
    "If a system claims universal human benefit, we must test whether its principles serve narrow sectarian interests or ensure balanced collective welfare for all humanity. Any system that benefits one group at the cost of exploiting others cannot be universal divine guidance.",
  ],
  ["এ প্রসঙ্গে শিয়াদের", "In this context, one may examine Shia collections like"],
  ["‘আল-কাফি’", "'Al-Kafi'"],
  ["কিংবা সুন্নিদের", "or Sunni collections like"],
  ["‘সহিহ আল-বুখারি’", "'Sahih al-Bukhari'"],
  [
    "সহ কুরআনের বাইরে প্রচলিত ধর্মীয় গ্রন্থগুলোর প্রতিও প্রশ্ন উত্থাপন করা যায়: কোনো মানব-সংকলিত গ্রন্থের নির্দেশনা অনুসরণ করে একটি জাতি শতাব্দীর পর শতাব্দী ধরে কী ধরনের সামাজিক, নৈতিক, বুদ্ধিবৃত্তিক ও মানবিক অবস্থানে পৌঁছেছে? অবশ্য কোনো জাতির বর্তমান বাস্তবতাকে এককভাবে কোনো একটি গ্রন্থের ফল বলে সরলীকরণ করা যাবে না; ইতিহাস, রাজনীতি, অর্থনীতি ও ভূ-রাজনীতিও গভীর বিবেচনার বিষয়।",
    "alongside other extra-Quranic religious compilations: what social, moral, intellectual, and humane outcomes have followed centuries of adherence to human-compiled texts? Of course, a nation's present reality cannot be reduced to a single book alone; history, politics, economics, and geopolitics must also be weighed carefully.",
  ],
  ["কুরআনে বাতিলের কোনো অনুপ্রবেশ নেই", "4. No Falsehood Can Enter the Quran"],
  ["সূরা ফুসসিলাত ৪১:৪২", "Surah Fussilat 41:42"],
  [
    "এর সামনে বা পেছন থেকে কোনো বাতিল এতে প্রবেশ করতে পারে না। এটি প্রজ্ঞাময়, প্রশংসিত সত্তার পক্ষ থেকে অবতীর্ণ।",
    "Falsehood cannot approach it from before it or from behind it; [it is] a revelation from a [Lord who is] Wise and Praiseworthy.",
  ],
  [
    "এর সামনে থেকে কিংবা পেছন থেকে কোনো অসত্য এর কাছে আসতে পারে না। এটি প্রজ্ঞাময় ও প্রশংসার অধিকারী সত্তার পক্ষ থেকে অবতীর্ণ।",
    "No untruth can reach it from before or behind—revealed from the Wise, the Inherently Praiseworthy.",
  ],
  [
    "(আল-বাতিল) শব্দটির মূল অর্থ অসত্য, ভিত্তিহীনতা, অনর্থকতা কিংবা অকার্যকর বিষয়। আর",
    "(Al-Batil) signifies falsehood, baselessness, futility, or what fails in truth. Meanwhile,",
  ],
  ["(হাকিম) অর্থ পরম প্রজ্ঞাময় এবং", "(Hakim) means All-Wise, and"],
  [
    "(হামিদ) অর্থ যিনি আপন গুণেই সর্ব প্রশংসিত। আয়াতটি কুরআনের সত্যতা ও অখণ্ড নিরাপত্তা সম্পর্কে এক পরম ঘোষণা।",
    "(Hamid) means Praiseworthy by His very nature—making this verse an absolute declaration of the Quran's integrity and protection.",
  ],
  [
    "মৌলিক অনুসন্ধান ও পদ্ধতিগত প্রশ্ন • সূরা আন-নিসা ৪:৮২",
    "Core Inquiry & Methodological Question • Surah An-Nisa 4:82",
  ],
  [
    "কুরআন যদি বাতিলের অনুপ্রবেশ থেকে সম্পূর্ণ মুক্ত হয়, তাহলে কুরআনের কোনো আয়াতের এমন অনুবাদ বা ব্যাখ্যা গ্রহণ করা কতটা যুক্তিগ্রাহ্য, যা অন্য কোনো আয়াতের স্পষ্ট বক্তব্যের সাথে সাংঘর্ষিক হয়ে পড়ে?",
    "If the Quran is completely free of falsehood, how reasonable is it to accept an interpretation of one verse that contradicts the clear statement of another?",
  ],
  [
    "“তারা কি কুরআন নিয়ে গভীরভাবে চিন্তা করে না? এটি যদি আল্লাহ ছাড়া অন্য কারও পক্ষ থেকে হতো, তবে তারা এতে বহু অসামঞ্জস্য পেত।” (সূরা আন-নিসা ৪:৮২)",
    '"Do they not deeply reflect upon the Quran? If it had been from other than Allah, they would have found within it much contradiction." (Surah An-Nisa 4:82)',
  ],
  [
    "অতএব, কোনো শব্দ বা আয়াতের ব্যাখ্যা নির্ধারণে বিচ্ছিন্নভাবে একটি আয়াতের প্রচলিত অর্থ গ্রহণ করাই যথেষ্ট নয়; বরং সংশ্লিষ্ট শব্দের সকল কুরআনিক ব্যবহার, বাক্যগঠন, প্রসঙ্গ এবং অন্যান্য আয়াতের সামগ্রিক সামঞ্জস্য যাচাই করতে হবে। এটাই কুরআনকে কুরআনের আলোকেই অনুধাবনের প্রধান বৈজ্ঞানিক পদ্ধতি।",
    "Therefore, determining the meaning of any verse requires examining all Quranic usages of a term, sentence structure, context, and coherence across the entire Book—the core scientific method of understanding the Quran by the Quran.",
  ],
  [
    "বক্তব্য কি প্রবৃত্তির অনুসরণ, নাকি ওহির ভিত্তিতে?",
    "5. Following Whim or Guided by Revelation?",
  ],
  ["সূরা আন-নাজম ৫৩:৩-৪", "Surah An-Najm 53:3-4"],
  [
    "আর তিনি মনগড়া কথা বলেন না। এটি তো ওহি, যা তাঁর প্রতি প্রত্যাদেশ করা হয়।",
    "Nor does he speak from [his own] inclination. It is not but a revelation revealed.",
  ],
  [
    "তিনি নিজের প্রবৃত্তির ভিত্তিতে বক্তব্য প্রদান করেন না। এটি তো ওহি, যা তাঁর কাছে প্রত্যাদেশ করা হয়।",
    "He does not speak out of personal whim; it is none other than revelation communicated to him.",
  ],
  ["কথা বলেন, সুস্পষ্ট বক্তব্য প্রকাশ করেন", "Speaks, articulates a clear message"],
  ["প্রবৃত্তি, ব্যক্তিগত কামনা, নফসের পক্ষপাতপূর্ণ আকাঙ্ক্ষা", "Whim, personal inclination, biased desire of the self"],
  ["ঐশী বার্তা, প্রত্যাদেশ, নিগূঢ় নির্দেশিত জ্ঞান", "Divine message, revelation, guided wisdom"],
  ["প্রত্যাদেশ করা হয়, অব্যাহতভাবে জানানো হয়", "Is revealed, continually communicated"],
  [
    "আয়াতটি বক্তব্যের উৎস সম্পর্কে এক অনমনীয় মানদণ্ড তুলে ধরে। প্রবৃত্তি বা ব্যক্তিগত অভিলাষ থেকে কোনো কিছু রচনা করা আর ওহির ভিত্তিতে সুনির্দিষ্ট সত্য প্রকাশ করা এক নয়। যদিও সূরা আন-নাজমের এই প্রসঙ্গটি রাসুলের প্রত্যাদেশের সত্যতা প্রমাণের সাথে সম্পৃক্ত, তবুও এর সাধারণ নীতিগত শিক্ষাটি শাশ্বত: আল্লাহর বার্তার ভিত্তিতে সত্য প্রতিষ্ঠিত হলে তা মানুষের আত্মকেন্দ্রিক প্রবৃত্তির কোনো খাদ বা ছাড় বহন করে না।",
    "This verse sets a strict standard for the origin of truth: speaking from personal desire is worlds apart from conveying divine revelation. Its universal principle endures—truth grounded in Allah's revelation admits no compromise to human ego.",
  ],
  [
    "কুরআন বিশ্বজগতের রবের পক্ষ থেকে অবতীর্ণ",
    "6. Revealed From the Lord of All Worlds",
  ],
  ["সূরা আল-হাক্কাহ ৬৯:৪৩", "Surah Al-Haqqah 69:43"],
  [
    "এটি বিশ্বজগতের প্রতিপালকের পক্ষ থেকে অবতীর্ণ।",
    "[It is] a revelation from the Lord of the worlds.",
  ],
  [
    "এটি সমগ্র বিশ্বজগতের রবের পক্ষ থেকে পর্যায়ক্রমে অবতীর্ণ নির্দেশনা।",
    "Guidance sent down in stages from the Lord of all realms of creation.",
  ],
  [
    "(তানযীল) শব্দটি রূপতাত্ত্বিকভাবে অত্যন্ত মূল্যবান। এর মূল ধাতু",
    "(Tanzil) carries rich morphological meaning. Its root",
  ],
  [
    "(ন-য-ল)—যার অর্থ অবতরণ করা বা নেমে আসা। আর ‘তানযীল’ শব্দে পর্যায়ক্রমিক অবতরণ এবং বাস্তব জীবনের ক্রমান্বয়িক প্রয়োজনের সাথে সামঞ্জস্য রেখে অবতীর্ণ করার তাৎপর্য নিহিত।",
    "(N-Z-L) means to send down; 'tanzil' highlights gradual revelation responsive to evolving real-life human needs.",
  ],
  ["অন্যদিকে", "On the other hand,"],
  [
    "(রব্বুল আলামিন) দ্বারা প্রমাণ করা হয়েছে যে, কুরআনের উৎস কোনো নির্দিষ্ট গোত্র, ভাষাভাষী, ভৌগোলিক অঞ্চল বা সীমাবদ্ধ শতাব্দীর জন্য নয়। মানুষের জ্ঞান স্বভাবতই সীমাবদ্ধ—একজন বিশেষজ্ঞ একটি বা দুটি বিষয়ে পাণ্ডিত্য অর্জন করতে পারেন, কিন্তু জীবনের প্রতিটি স্তর, রাষ্ট্র, সমাজ ও নৈতিকতার জন্য এমন এক অভ্রান্ত বিধান প্রণয়ন করা যা সর্বকালে প্রাসঙ্গিক থাকবে, তা কেবল বিশ্বজগতের সর্বজ্ঞ রবের পক্ষেই সম্ভব।",
    "(Rabb al-'Alamin) shows that the Quran is not bound to any tribe, language, geography, or passing century. Human expertise is naturally limited, whereas framing flawless moral, social, and civic guidance timelessly across all ages belongs solely to the All-Knowing Lord of the worlds.",
  ],
  [
    "📐",
    "📐",
  ],
  [
    "কুরআনের প্রকৃত পরিচয়: শুধু একটি গ্রন্থ নয়, পূর্ণাঙ্গ নির্দেশনাব্যবস্থা",
    "The True Identity of the Quran: Not Just a Book, a Complete Guidance System",
  ],
  [
    "কুরআনের পরিচয় অন্বেষণ করতে গেলে কেবল এর রচয়িতার নাম জানলেই দায়িত্ব শেষ হয় না। বরং এর ব্যবহারিক চরিত্র পরীক্ষা করা অপরিহার্য। একজন মানুষ কীভাবে নিজের চরিত্র গঠন করবে, পরিবার ও সমাজে সুবিচার প্রতিষ্ঠা করবে, দুর্বলদের অধিকার রক্ষা করবে এবং পরিবেশ ও সমাজকে নিরাপদ রাখবে—তার সুষম ভারসাম্য রয়েছে এতে।",
    "Exploring the Quran does not end with knowing its Author—we must examine its practical character: how it shapes personal integrity, establishes family and social justice, protects the vulnerable, and keeps society safe in harmonious balance.",
  ],
  [
    "যেকোনো নির্দেশনাব্যবস্থার যথার্থতা যাচাইয়ের ৫টি মৌলিক মানদণ্ড:",
    "5 Core Criteria for Testing Any Guidance System:",
  ],
  ["অভ্যন্তরীণ অসংগতিহীনতা", "Internal Consistency & Non-Contradiction"],
  [
    "এর ভেতরের সমস্ত নির্দেশনা কি পরস্পরের পরিপূরক ও সুসামঞ্জস্যপূর্ণ, নাকি একটি অন্যটিকে নাকচ করে?",
    "Do all of its teachings complement one another harmoniously rather than contradicting each other?",
  ],
  ["ন্যায়বিচার ও সমতা", "Justice & Equity"],
  [
    "ব্যক্তিগত, পারিবারিক ও সামাজিক জীবনে এর প্রয়োগ কি অবিসংবাদিত সুবিচার কায়েম করে?",
    "Does applying it in personal, family, and social life establish indisputable justice?",
  ],
  ["সর্বজনীন মানবকল্যাণ", "Universal Human Welfare"],
  [
    "এটি কি কোনো নির্দিষ্ট গোষ্ঠীর পক্ষপাতিত্বের বদলে সমগ্র মানবজাতির অধিকার ও অস্তিত্বের সুরক্ষাকে প্রাধান্য দেয়?",
    "Does it prioritize the rights and dignity of all humanity rather than partisan favoritism?",
  ],
  ["যুক্তি ও কার্যকারণ", "Reason & Causality"],
  [
    "এর প্রতিটি ঘোষণা কি বুদ্ধি, যুক্তি, বৈজ্ঞানিক বাস্তবতা ও প্রমাণভিত্তিক চিন্তার পরীক্ষায় উত্তীর্ণ?",
    "Does every declaration pass the test of reason, scientific reality, and evidence-based inquiry?",
  ],
  ["সুসংগত জীবনব্যবস্থা", "Coherent Way of Life"],
  [
    "এর সকল বিধান একত্রে অনুসরণ করলে কি একটি ভারসাম্যপূর্ণ, শান্তিপূর্ণ ও প্রগতিশীল সমাজ গড়ে ওঠে?",
    "When all its principles are practiced together, do they build a balanced, peaceful, and thriving society?",
  ],
  [
    "উপসংহার: কুরআনের বক্তব্যই হোক কুরআন বোঝার মানদণ্ড",
    "Conclusion: Let the Quran's Own Text Be the Standard for Understanding It",
  ],
  [
    "✨ উপসংহার: কুরআনের বক্তব্যই হোক কুরআন বোঝার মানদণ্ড",
    "✨ Conclusion: Let the Quran's Own Text Be the Standard for Understanding It",
  ],
  [
    "কুরআন নিজেকে আল্লাহর পক্ষ থেকে অবতীর্ণ বলে ঘোষণা করেছে এবং নিজের সত্যতা নিয়ে সংশয় থাকলে অনুরূপ কিছু রচনার চ্যালেঞ্জ ছুড়ে দিয়েছে। অতএব, কুরআন সম্পর্কে সিদ্ধান্তে পৌঁছানোর জন্য কোনো ঐতিহাসিক রূপকথা, প্রচলিত অন্ধবিশ্বাস বা বাইরের মধ্যস্থতাকারী গ্রন্থের ওপর নির্ভর করার প্রয়োজন নেই।",
    "The Quran declares itself sent down by Allah and challenges skeptics to produce its like. Thus, reaching conviction about the Quran requires neither historical myths, blind dogma, nor external intermediary texts.",
  ],
  [
    "“কোনো বক্তব্য শুধু আমাদের প্রচলিত ফিকহে নেই কিংবা কোনো বিখ্যাত আলেম তা বলেননি—এই অজুহাতে বাতিল বা গ্রহণযোগ্য হয়ে যায় না। মূল প্রশ্ন একটাই: আল্লাহ তাঁর কিতাবে কী বলেছেন? আমরা কি তা বুঝতে পেরেছি এবং মানছি?”",
    '"No claim becomes true or false merely because a particular scholar or tradition did or did not mention it. The real question is: What has Allah said in His Book—and have we understood and lived by it?"',
  ],
  [
    "কুরআনের রচয়িতা কে—এই প্রশ্নের উত্তর কুরআন নিজেই দ্ব্যর্থহীনভাবে দিয়েছে। এখন আমাদের বুদ্ধিবৃত্তিক দায়িত্ব হলো, সেই দাবির আয়াতগুলো হৃদয়ঙ্গম করা এবং কুরআনের বক্তব্য দিয়েই তার শাশ্বত সত্যতা ও কার্যকারিতা যাচাই করা।",
    "The Quran has answered unmistakably who its Author is. Our intellectual responsibility now is to internalize those verses and verify its timeless truth and effectiveness through its own message.",
  ],
  [
    "“কুরআনের পরিচয় শুধু মুখে স্বীকার করাই যথেষ্ট নয়; এর বক্তব্য বুঝতে হবে, যাচাই করতে হবে এবং বাস্তব জীবনে অনুসরণ করতে হবে।”",
    '"Acknowledging the Quran with the tongue alone is not enough; we must understand its message, verify it, and follow it in real life."',
  ],
  ["— আলম এম. • কুরআন অন্বেষা (quraan.bd)", "— Alam M. • Quran Onnesha (quraan.bd)"],
];

const EXTRA_EXACT_MAP = new Map<string, string>(
  CUSTOM_SEGMENT_EXACT_PAIRS.map(([bn, en]) => [cleanTranslationKey(bn), en])
);

const NO_SUFFIX_TOKENS = new Set<string>([
  "এবং", "ও", "আর", "আরও", "আরো", "অথবা", "বা", "নতুবা", "কিন্তু", "তবে", "যদি", "যদিও", "তবুও", "তাও",
  "তাই", "সুতরাং", "অতএব", "কারণ", "কেননা", "ফলে", "অর্থাৎ", "যেমন", "যথা", "ইত্যাদি", "যেন", "যাতে",
  "জন্য", "জন্যে", "থেকে", "হতে", "দ্বারা", "দিয়ে", "কর্তৃক", "মধ্যে", "ভেতরে", "বাইরে", "উপরে", "উপর",
  "নিচে", "সামনে", "পিছনে", "পাশে", "সাথে", "সঙ্গে", "ছাড়া", "ব্যতীত", "পর্যন্ত", "পরে", "পর", "আগে", "পূর্বে",
  "প্রতি", "দিকে", "কাছে", "অনুযায়ী", "মতো", "মত",
  "আমি", "আমার", "আমাকে", "আমরা", "আমাদের", "তুমি", "তোমার", "তোমাকে", "তোমরা", "তোমাদের",
  "আপনি", "আপনার", "আপনাকে", "আপনারা", "আপনাদের", "তিনি", "তাঁর", "তার", "তাঁকে", "তাকে", "তাঁরা", "তারা", "তাঁদের", "তাদের",
  "সে", "যিনি", "যাঁর", "যার", "যারা", "যাদের", "যা", "এটি", "এটা", "এই", "সেই", "এসব", "এখানে", "সেখানে",
  "কোথায়", "কখন", "কিভাবে", "কীভাবে", "কেন", "কী", "কি", "কোনো", "কোন", "সব", "সবাই", "সকল", "সকলে", "কেউ",
  "অনেক", "অনেকে", "কিছু", "কিছুই", "নিশ্চয়ই", "অবশ্যই", "কেবল", "শুধু", "মাত্র", "এমনকি",
  "এখন", "এখনো", "এখনও", "তখন", "আবার", "আবারও", "কখনো", "কখনও", "সবসময়",
  "আছে", "আছেন", "নেই", "নাই", "নয়", "না", "হয়", "হয়েছে", "হয়েছিল", "হচ্ছে", "হবে", "হওয়া", "হয়ে", "হতে", "হলে", "হোক",
  "করে", "করেন", "করি", "করা", "করতে", "করেছে", "করেছেন", "করেছি", "করছে", "করবে", "করলে", "করুন",
  "দেয়", "দেওয়া", "দিয়েছে", "নেয়", "নেওয়া", "নিয়েছে", "নিয়ে", "থাকে", "থাকা", "থাকতে", "থাকবে", "ছিল", "ছিলেন",
  "পারে", "পারেন", "পারি", "পারবে", "পেরেছে", "পারেনি", "চাই", "চায়", "চাওয়া", "জানে", "জানি", "জানা", "জানতে",
  "বলে", "বলেন", "বলা", "বলতে", "বলেছে", "বলেছেন", "দেখে", "দেখা", "দেখতে", "দেখুন", "আসে", "আসা", "আসতে", "এসেছে",
  "যায়", "যাওয়া", "যেতে", "গিয়েছে", "পড়ে", "পড়া", "পড়তে", "পড়ুন", "লিখে", "লেখা", "লিখতে", "লিখুন", "পাওয়া", "বোঝায়", "বোঝা",
  "উচিত", "যাক", "দিন",
]);

const GLOSSARY_MAP = new Map<string, string>();
for (const [bn, en] of GLOSSARY_PAIRS) {
  const norm = bn.normalize("NFC");
  if (!GLOSSARY_MAP.has(norm)) {
    GLOSSARY_MAP.set(norm, en);
  }
}

const SORTED_GLOSSARY_KEYS = Array.from(GLOSSARY_MAP.keys()).sort((a, b) => b.length - a.length);
const SUFFIX_GROUP = "(?:েরই|েরও|গুলোর|সমূহের|টির|টার|টিকে|টাকে|টিতে|টাতে|গুলোতে|সমূহে|গুলো|গুলি|সমূহ|টি|টা|তেই|তেও|েই|েও|কে|তে|য়ে|য়|রই|রও|ের|র|ে|ও)";
const SUFFIX_TAIL_RE = new RegExp(`(${SUFFIX_GROUP})$`);
const POSSESSIVE_SUFFIX_RE = /^(?:ের|েরই|েরও|র|রই|রও|টির|টার)$/;
const LOCATIVE_SUFFIX_RE = /^(?:তে|তেই|তেও|য়ে|য়|ে|েই|েও|টিতে|টাতে|গুলোতে|সমূহে)$/;
const PLURAL_SUFFIX_RE = /^(?:গুলো|গুলি|সমূহ|গুলোর|সমূহের|গুলোতে|সমূহে)$/;

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const SHORT_PARTICLE_NO_HYPHEN = new Set<string>([
  "ও", "আর", "বা", "না", "তা", "যা", "যে", "সে", "কে", "কি", "কী", "এই", "সেই", "এ", "হয়", "নয়", "মতো", "মত",
]);

const GLOSSARY_BRANCHES = SORTED_GLOSSARY_KEYS.map((key) => {
  const escaped = escapeRegExp(key);
  const canTakeSuffix = key.length >= 3 && !key.includes(" ") && !key.includes("-") && !NO_SUFFIX_TOKENS.has(key);
  const body = canTakeSuffix ? `${escaped}${SUFFIX_GROUP}?` : escaped;
  if (!key.includes("-") && (key.length <= 4 || SHORT_PARTICLE_NO_HYPHEN.has(key))) {
    // Prevent short words/particles like "আর" or "তওবা" from matching inside hyphenated names ("আর-রাদ", "আত-তওবা")
    return `(?<!-)${body}(?!-)`;
  }
  return body;
});

// Match strictly on Bengali Unicode script boundaries so short tokens like "ও" never split words like "তাকওয়া"
const MASTER_GLOSSARY_RE = new RegExp(
  `(?<![\\u0980-\\u09FF])(?:${GLOSSARY_BRANCHES.join("|")})(?![\\u0980-\\u09FF])`,
  "g"
);

const HAS_BENGALI_RE = /[\u0980-\u09FF]/;

function formatInflectedEnglish(baseEn: string, suffix: string): string {
  if (!suffix) return baseEn;
  if (PLURAL_SUFFIX_RE.test(suffix)) {
    const plural =
      /^[a-z]{3,}$/.test(baseEn) && !baseEn.endsWith("s")
        ? `${baseEn}s`
        : baseEn;
    if (suffix === "গুলোর" || suffix === "সমূহের") return `of ${plural}`;
    if (suffix === "গুলোতে" || suffix === "সমূহে") return `in ${plural}`;
    return plural;
  }
  if (POSSESSIVE_SUFFIX_RE.test(suffix)) {
    if (baseEn.includes("/") || baseEn.includes("(") || baseEn.includes(" ")) {
      return `of ${baseEn}`;
    }
    return baseEn.endsWith("s") ? `${baseEn}'` : `${baseEn}'s`;
  }
  if (LOCATIVE_SUFFIX_RE.test(suffix)) {
    if (/^(in|on|at|to|of|for)\b/i.test(baseEn)) return baseEn;
    return `in ${baseEn}`;
  }
  if (suffix === "টি" || suffix === "টা" || suffix === "টিকে" || suffix === "টাকে") {
    return /^the\b/i.test(baseEn) ? baseEn : `the ${baseEn}`;
  }
  return baseEn;
}

function applyGlossarySingleSegment(segment: string): string {
  if (!HAS_BENGALI_RE.test(segment)) {
    return toAsciiDigits(segment);
  }
  const extraExact = EXTRA_EXACT_MAP.get(cleanTranslationKey(segment));
  if (extraExact) return extraExact;

  const normalized = toAsciiDigits(segment)
    .normalize("NFC")
    .replace(/&nbsp;|&#160;|\u00a0/gi, " ")
    .replace(/[\u200B-\u200F\uFEFF]/g, "")
    .replace(/৳\s*/g, "BDT ")
    .replace(/।/g, ". ");

  let out = normalized.replace(MASTER_GLOSSARY_RE, (match) => {
    const exact = GLOSSARY_MAP.get(match);
    if (exact) return exact;
    const suffixMatch = match.match(SUFFIX_TAIL_RE);
    if (suffixMatch) {
      const suffix = suffixMatch[1];
      const stem = match.slice(0, match.length - suffix.length);
      const stemEn = GLOSSARY_MAP.get(stem);
      if (stemEn) {
        return formatInflectedEnglish(stemEn, suffix);
      }
    }
    return match;
  });

  out = out
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();

  // Capitalize start of sentence when translation begins with lowercase English
  out = out.replace(/(^|[.!?]\s+)([a-z])/g, (_, prefix: string, ch: string) => prefix + ch.toUpperCase());

  return out;
}

function applyGlossaryTranslation(segment: string): string {
  if (!HAS_BENGALI_RE.test(segment)) {
    return toAsciiDigits(segment);
  }
  const extraFull = EXTRA_EXACT_MAP.get(cleanTranslationKey(segment));
  if (extraFull) return extraFull;

  if (segment.includes("\n")) {
    return segment
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((line) => (line.trim() ? applyGlossarySingleSegment(line) : ""))
      .join("\n");
  }
  return applyGlossarySingleSegment(segment);
}

/**
 * Synchronously translates any Bengali text into English in < 1ms.
 * 1. Exact full-text lookup (case- & whitespace-normalized)
 * 2. Line-by-line lookup (preserving Markdown structure when present)
 * 3. Instant phrase/glossary fallback for custom admin posts
 */
export function instantTranslateBnToEn(input: string | null | undefined): string {
  const raw = String(input ?? "");
  if (!raw.trim()) return raw;
  if (!HAS_BENGALI_RE.test(raw)) {
    return toAsciiDigits(raw);
  }

  const customExact = EXTRA_EXACT_MAP.get(cleanTranslationKey(raw));
  if (customExact) return customExact;

  const exact = EXACT_BN_TO_EN.get(normalizeLookupKey(raw));
  if (exact) return exact;

  // Try stripping HTML or Markdown wrappers for exact sentence lookup
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const translatedLines = lines.map((line) => {
    const trimmed = line.replace(/[\u200B-\u200F\uFEFF]/g, "").trim();
    if (!trimmed) return "";

    const customLineExact = EXTRA_EXACT_MAP.get(cleanTranslationKey(trimmed));
    if (customLineExact) return customLineExact;

    const lineExact = EXACT_BN_TO_EN.get(normalizeLookupKey(trimmed));
    if (lineExact) return lineExact;

    const mdMatch = trimmed.match(/^(#{1,6}\s+|[*\->]\s+|\d+\.\s+)(.+)$/);
    if (mdMatch) {
      const prefix = mdMatch[1];
      const body = mdMatch[2];
      const customBodyExact = EXTRA_EXACT_MAP.get(cleanTranslationKey(body));
      if (customBodyExact) return `${prefix}${customBodyExact}`;
      const bodyExact = EXACT_BN_TO_EN.get(normalizeLookupKey(body));
      if (bodyExact) return `${prefix}${bodyExact}`;
      return `${prefix}${applyGlossaryTranslation(body)}`;
    }

    return applyGlossaryTranslation(trimmed);
  });

  return translatedLines.join("\n");
}

/**
 * Synchronously translates sanitized HTML content while preserving all HTML tags & classes.
 */
export function instantTranslateHtmlToEn(html: string): string {
  if (!html || !HAS_BENGALI_RE.test(html)) {
    return toAsciiDigits(html);
  }

  if (typeof DOMParser !== "undefined") {
    try {
      const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
      const root = doc.body.firstElementChild;
      if (root) {
        const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
        let node = walker.nextNode();
        while (node) {
          const text = node.textContent ?? "";
          if (text.trim()) {
            const leading = text.match(/^\s*/)?.[0] ?? "";
            const trailing = text.match(/\s*$/)?.[0] ?? "";
            const exact = EXACT_BN_TO_EN.get(normalizeLookupKey(text));
            node.textContent = `${leading}${exact ?? instantTranslateBnToEn(text.trim())}${trailing}`;
          }
          node = walker.nextNode();
        }
        return root.innerHTML;
      }
    } catch {
      // Fallback to tag-preserving regex transformer below
    }
  }

  // Environment without DOMParser (e.g. Node unit test runner): translate text between tags
  return html.replace(/>([^<]+)</g, (_, inner: string) => {
    if (!inner.trim()) return `>${inner}<`;
    const leading = inner.match(/^\s*/)?.[0] ?? "";
    const trailing = inner.match(/\s*$/)?.[0] ?? "";
    const translated = EXACT_BN_TO_EN.get(normalizeLookupKey(inner)) ?? instantTranslateBnToEn(inner.trim());
    return `>${leading}${translated}${trailing}<`;
  });
}

function hasExactPlainLookup(line: string): boolean {
  const trimmed = line.replace(/[\u200B-\u200F\uFEFF]/g, "").trim();
  if (!trimmed || !HAS_BENGALI_RE.test(trimmed)) return true;
  if (EXTRA_EXACT_MAP.has(cleanTranslationKey(trimmed))) return true;
  if (EXACT_BN_TO_EN.has(normalizeLookupKey(trimmed))) return true;

  const mdMatch = trimmed.match(/^(#{1,6}\s+|[*\->]\s+|\d+\.\s+)(.+)$/);
  if (mdMatch) {
    const body = mdMatch[2];
    if (!HAS_BENGALI_RE.test(body)) return true;
    if (EXTRA_EXACT_MAP.has(cleanTranslationKey(body))) return true;
    if (EXACT_BN_TO_EN.has(normalizeLookupKey(body))) return true;
  }
  return false;
}

/**
 * Checks whether input matches the synchronous verified 0ms dictionary verbatim
 * (so partial word-glossary fallback doesn't mangle newly authored Bengali content).
 */
export function isExactBnToEnMatch(input: string, format: "text" | "html" = "text"): boolean {
  if (!input || !HAS_BENGALI_RE.test(input)) return true;

  if (format === "html") {
    const tokens = input.split(/(<[^>]+>)/g);
    for (const tok of tokens) {
      if (!tok || (tok.startsWith("<") && tok.endsWith(">"))) continue;
      if (!HAS_BENGALI_RE.test(tok)) continue;
      if (!hasExactPlainLookup(tok)) return false;
    }
    return true;
  }

  if (EXTRA_EXACT_MAP.has(cleanTranslationKey(input))) return true;
  if (EXACT_BN_TO_EN.has(normalizeLookupKey(input))) return true;

  const lines = input.replace(/\r\n/g, "\n").split("\n");
  for (const line of lines) {
    if (!hasExactPlainLookup(line)) return false;
  }
  return true;
}
