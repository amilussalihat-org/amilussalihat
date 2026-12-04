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
];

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

const GLOSSARY_BRANCHES = SORTED_GLOSSARY_KEYS.map((key) => {
  const escaped = escapeRegExp(key);
  const canTakeSuffix = key.length >= 3 && !key.includes(" ") && !NO_SUFFIX_TOKENS.has(key);
  return canTakeSuffix ? `${escaped}${SUFFIX_GROUP}?` : escaped;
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

function applyGlossaryTranslation(segment: string): string {
  if (!HAS_BENGALI_RE.test(segment)) {
    return toAsciiDigits(segment);
  }
  const normalized = toAsciiDigits(segment)
    .normalize("NFC")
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

  const exact = EXACT_BN_TO_EN.get(normalizeLookupKey(raw));
  if (exact) return exact;

  // Try stripping HTML or Markdown wrappers for exact sentence lookup
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const translatedLines = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return "";

    const lineExact = EXACT_BN_TO_EN.get(normalizeLookupKey(trimmed));
    if (lineExact) return lineExact;

    const mdMatch = trimmed.match(/^(#{1,6}\s+|[*\->]\s+|\d+\.\s+)(.+)$/);
    if (mdMatch) {
      const prefix = mdMatch[1];
      const body = mdMatch[2];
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
