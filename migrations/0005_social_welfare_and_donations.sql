-- Migration 0005: Quran-guided Social Activities, Donation Funds, Donations & Volunteers
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS donation_funds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title_bn TEXT NOT NULL,
  title_en TEXT NOT NULL,
  description_bn TEXT NOT NULL,
  description_en TEXT NOT NULL DEFAULT '',
  quran_ref TEXT NOT NULL,
  quran_ayah_ar TEXT NOT NULL DEFAULT '',
  quran_ayah_bn TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'general' CHECK (category IN ('education', 'welfare', 'dawah', 'zakat', 'emergency', 'general')),
  target_amount INTEGER NOT NULL DEFAULT 0,
  raised_amount INTEGER NOT NULL DEFAULT 0,
  suggested_amounts TEXT NOT NULL DEFAULT '[500,1000,3000,5000]',
  is_featured INTEGER NOT NULL DEFAULT 1 CHECK (is_featured IN (0, 1)),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_donation_funds_active ON donation_funds(is_active, sort_order);

CREATE TABLE IF NOT EXISTS social_activities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title_bn TEXT NOT NULL,
  title_en TEXT NOT NULL,
  pillar TEXT NOT NULL CHECK (pillar IN ('education', 'service', 'dawah')),
  summary_bn TEXT NOT NULL,
  details_bn TEXT NOT NULL DEFAULT '',
  quran_ref TEXT NOT NULL,
  quran_verse_bn TEXT NOT NULL DEFAULT '',
  beneficiary_count INTEGER NOT NULL DEFAULT 0,
  location_bn TEXT NOT NULL DEFAULT 'সারা বাংলাদেশ',
  status TEXT NOT NULL DEFAULT 'ongoing' CHECK (status IN ('ongoing', 'upcoming', 'completed')),
  fund_slug TEXT NOT NULL DEFAULT '',
  is_featured INTEGER NOT NULL DEFAULT 1 CHECK (is_featured IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_social_activities_pillar ON social_activities(pillar, sort_order);

CREATE TABLE IF NOT EXISTS donations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  receipt_no TEXT NOT NULL UNIQUE,
  fund_id INTEGER NOT NULL,
  fund_slug TEXT NOT NULL,
  fund_title TEXT NOT NULL,
  donor_name TEXT NOT NULL DEFAULT 'নাম প্রকাশে অনিচ্ছুক',
  donor_contact TEXT NOT NULL,
  donor_email TEXT NOT NULL DEFAULT '',
  donor_phone TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL CHECK (amount >= 10),
  currency TEXT NOT NULL DEFAULT 'BDT',
  frequency TEXT NOT NULL DEFAULT 'one_time' CHECK (frequency IN ('one_time', 'daily', 'monthly')),
  payment_method TEXT NOT NULL DEFAULT 'bkash' CHECK (payment_method IN ('bkash', 'nagad', 'rocket', 'bank', 'pledge')),
  transaction_ref TEXT NOT NULL DEFAULT '',
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'verified', 'rejected')),
  note TEXT NOT NULL DEFAULT '',
  member_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (fund_id) REFERENCES donation_funds(id) ON DELETE RESTRICT,
  FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_donations_contact ON donations(donor_contact);
CREATE INDEX IF NOT EXISTS idx_donations_status ON donations(payment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_donations_fund ON donations(fund_id);

CREATE TABLE IF NOT EXISTS volunteers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  district TEXT NOT NULL DEFAULT '',
  skills TEXT NOT NULL DEFAULT '',
  role_interest TEXT NOT NULL DEFAULT 'field_relief' CHECK (role_interest IN ('field_relief', 'quran_teaching', 'dawah_media', 'tech_admin', 'medical')),
  availability TEXT NOT NULL DEFAULT 'weekends',
  motivation TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'active')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_volunteers_status ON volunteers(status, created_at DESC);

-- Seed 8 Quran-grounded Donation Funds
INSERT OR IGNORE INTO donation_funds (
  slug, title_bn, title_en, description_bn, description_en,
  quran_ref, quran_ayah_ar, quran_ayah_bn, category,
  target_amount, raised_amount, suggested_amounts, is_featured, is_active, sort_order
) VALUES
(
  'sadaqah-jariyah',
  'সাদকাহ জারিয়াহ ও কুরআন মক্তব তহবিল',
  'Sadaqah Jariyah & Quran Maktab Fund',
  'পাড়া-মহল্লায় কুরআন শিক্ষা কেন্দ্র, মসজিদ-মক্তব উন্নয়ন, বিশুদ্ধ পানির নলকূপ এবং স্থায়ী জনকল্যাণমূলক প্রকল্পে অংশ নিন।',
  'Support permanent community welfare: neighborhood Quran maktabs, masjid support, and clean water wells.',
  '2:261',
  'مَّثَلُ ٱلَّذِينَ يُنفِقُونَ أَمْوَٰلَهُمْ فِى سَبِيلِ ٱللَّهِ كَمَثَلِ حَبَّةٍ أَنۢبَتَتْ سَبْعَ سَنَابِلَ',
  'যারা আল্লাহর পথে নিজেদের সম্পদ ব্যয় করে, তাদের উপমা একটি বীজের মতো যা সাতটি শীষ উৎপন্ন করে। (সূরা বাকারাহ ২:২৬১)',
  'welfare',
  1500000,
  342500,
  '[500,1000,3000,5000]',
  1, 1, 1
),
(
  'quran-education',
  'কুরআন শিক্ষা ও গবেষণা তহবিল',
  'Quran Literacy & Research Fund',
  'শব্দে শব্দে কুরআন ও তাদাব্বুরের উন্মুক্ত ডিজিটাল প্ল্যাটফর্ম উন্নয়ন, বিনামূল্যে কুরআন বিতরণ এবং শিশু-বয়স্ক মক্তব পরিচালনা।',
  'Fund free word-by-word Quran study tools, printed mushafs, and neighborhood maktab literacy.',
  '96:1',
  'ٱقْرَأْ بِٱسْمِ رَبِّكَ ٱلَّذِى خَلَقَ',
  'পাঠ করুন আপনার প্রতিপালকের নামে, যিনি সৃষ্টি করেছেন। (সূরা আলাক ৯৬:১)',
  'education',
  1000000,
  285000,
  '[300,500,1000,2500]',
  1, 1, 2
),
(
  'zakat',
  'কুরআনিক যাকাত তহবিল (৮ খাত)',
  'Quranic Zakat Fund (8 Prescribed Sectors)',
  'সূরা আত-তাওবার ৬০ নং আয়াতে নির্ধারিত আটটি খাতে শরিয়াহসম্মতভাবে ফকির, মিসকিন, ঋণগ্রস্ত ও মুসাফিরদের মাঝে বণ্টন ও পুনর্বাসন।',
  'Shariah-compliant distribution and rehabilitation across the 8 Quranic categories of Zakat (At-Tawbah 9:60).',
  '9:60',
  'إِنَّمَا ٱلصَّدَقَـٰتُ لِلْفُقَرَآءِ وَٱلْمَسَـٰكِينِ وَٱلْعَـٰمِلِينَ عَلَيْهَا',
  'নিশ্চয় যাকাত হলো ফকির, মিসকিন ও যাকাত কর্মচারীদের জন্য এবং যাদের চিত্ত আকর্ষণ করা প্রয়োজন তাদের জন্য... (সূরা তাওবাহ ৯:৬০)',
  'zakat',
  2500000,
  620000,
  '[1000,2500,5000,10000]',
  1, 1, 3
),
(
  'orphan-widow',
  'এতিম, বিধবা ও মিসকিন সহায়তা তহবিল',
  'Orphan, Widow & Vulnerable Family Fund',
  'কুরআনের নির্দেশনা অনুযায়ী এতিম শিশুদের শিক্ষা ও ভরণপোষণ এবং অসহায় বিধবা ও বয়স্কদের মাসিক খাদ্য ও চিকিৎসা সহায়তা।',
  'Monthly food, medical, and education support for orphans, widows, and vulnerable households.',
  '2:177',
  'وَءَاتَى ٱلْمَالَ عَلَىٰ حُبِّهِۦ ذَوِى ٱلْقُرْبَىٰ وَٱلْيَتَـٰمَىٰ وَٱلْمَسَـٰكِينَ',
  'সম্পদের প্রতি ভালোবাসা থাকা সত্ত্বেও আত্মীয়-স্বজন, এতিম, অভাবগ্রস্ত ও মুসাফিরদের দান করে... (সূরা বাকারাহ ২:১৭৭)',
  'welfare',
  1200000,
  415000,
  '[500,1500,3000,6000]',
  1, 1, 4
),
(
  'emergency-relief',
  'জরুরি দুর্যোগ, শীতবস্ত্র ও খাদ্য সহায়তা',
  'Emergency Relief, Winter & Food Aid Fund',
  'বন্যা, অগ্নিকাণ্ড, তীব্র শীত ও সংকটাপন্ন মুহূর্তে দুর্গত মানুষদের কাছে জরুরি খাদ্য, বিশুদ্ধ পানি ও আশ্রয়সামগ্রী পৌঁছানো।',
  'Rapid food packs, clean drinking water, winter blankets, and shelter aid during floods and crises.',
  '76:8',
  'وَيُطْعِمُونَ ٱلطَّعَامَ عَلَىٰ حُبِّهِۦ مِسْكِينًا وَيَتِيمًا وَأَسِيرًا',
  'তারা আল্লাহর ভালোবাসায় অভাবগ্রস্ত, এতিম ও বন্দীকে আহার্য দান করে। (সূরা দাহর ৭৬:৮)',
  'emergency',
  1800000,
  510000,
  '[500,1000,2000,5000]',
  1, 1, 5
),
(
  'self-reliance',
  'দক্ষতা ও স্বাবলম্বীকরণ তহবিল',
  'Skill Development & Self-Reliance Fund',
  'ভিক্ষাবৃত্তি নিরসনে কর্মক্ষম দরিদ্র ও বেকার যুবকদের কারিগরি প্রশিক্ষণ ও ক্ষুদ্র কর্মসংস্থানের উপকরণ প্রদান।',
  'Equipping unemployed youth and struggling families with practical skills and livelihood tools.',
  '2:273',
  'لِلْفُقَرَآءِ ٱلَّذِينَ أُحْصِرُوا۟ فِى سَبِيلِ ٱللَّهِ لَا يَسْتَطِيعُونَ ضَرْبًا فِى ٱلْأَرْضِ',
  'সেই অভাবগ্রস্তদের জন্য যারা আল্লাহর পথে আবদ্ধ থাকায় জীবিকার সন্ধানে ঘুরতে পারে না, আত্মসম্মানবোধের কারণে যাচ্ঞা করে না। (সূরা বাকারাহ ২:২৭৩)',
  'welfare',
  1000000,
  198000,
  '[1000,3000,5000,10000]',
  0, 1, 6
),
(
  'dawah-society',
  'কুরআন-ভিত্তিক দাওয়াহ ও সমাজ সংশোধন',
  'Quranic Society & Da''wah Fund',
  'ন্যায়, আমানতদারিতা, পারিবারিক মূল্যবোধ ও সামাজিক ভ্রাতৃত্ব জাগরণে হালাকা, সেমিনার, বই প্রকাশ ও ইমাম প্রশিক্ষণ কার্যক্রম।',
  'Halaqahs, Imam workshops, publications, and outreach programs fostering a just Quranic society.',
  '16:125',
  'ٱدْعُ إِلَىٰ سَبِيلِ رَبِّكَ بِٱلْحِكْمَةِ وَٱلْمَوْعِظَةِ ٱلْحَسَنَةِ',
  'আপনার প্রতিপালকের পথে আহ্বান করুন প্রজ্ঞা ও সুন্দর উপদেশের মাধ্যমে। (সূরা নাহল ১৬:১২৫)',
  'dawah',
  1200000,
  245000,
  '[300,500,1000,3000]',
  0, 1, 7
),
(
  'general',
  'সাধারণ ও নিয়মিত কল্যাণ তহবিল',
  'General Welfare & Daily Sadaqah Fund',
  'যেখানে সবচেয়ে বেশি জরুরি প্রয়োজন, সেখানে কুরআনের কল্যাণমুখী নির্দেশনা অনুযায়ী পরিচালিত সমন্বিত সামাজিক তহবিল।',
  'Flexible general charity directed immediately to our highest-priority Quran-guided social programs.',
  '57:18',
  'إِنَّ ٱلْمُصَّدِّقِينَ وَٱلْمُصَّدِّقَـٰتِ وَأَقْرَضُوا۟ ٱللَّهَ قَرْضًا حَسَنًا',
  'নিশ্চয় দানশীল পুরুষ ও দানশীল নারী এবং যারা আল্লাহকে উত্তম ঋণ দেয়, তাদের জন্য বহুগুণ বাড়িয়ে দেওয়া হবে। (সূরা হাদীদ ৫৭:১৮)',
  'general',
  1000000,
  275000,
  '[100,300,500,1000]',
  1, 1, 8
);

-- Seed 6 Quran-guided Social Activities
INSERT OR IGNORE INTO social_activities (
  slug, title_bn, title_en, pillar, summary_bn, details_bn,
  quran_ref, quran_verse_bn, beneficiary_count, location_bn, status, fund_slug, is_featured, sort_order
) VALUES
(
  'quran-maktab-literacy',
  'শব্দে শব্দে কুরআন ও পাড়া-মক্তব কর্মসূচি',
  'Word-by-Word Quran Literacy & Maktab Program',
  'education',
  'শিশু, কিশোর ও কর্মজীবী মানুষদের শুদ্ধ তিলাওয়াত ও অর্থবোধক কুরআন শেখাতে ডিজিটাল রিডার ও সরাসরি মক্তব পরিচালনা।',
  'কুরআন নাযিল হয়েছে চিন্তা-গবেষণা ও বাস্তবায়নের জন্য। এই কর্মসূচির মাধ্যমে বিনামূল্যে কুরআন মাজীদ, শব্দার্থ বই এবং অনলাইন শব্দে-শব্দে শিক্ষা সবার জন্য উন্মুক্ত রাখা হচ্ছে।',
  '96:1',
  'পাঠ করুন আপনার প্রতিপালকের নামে (৯৬:১) ও উত্তমরূপে চিন্তা করুন কুরআনের আয়াতে (৩৮:২৯)।',
  650, 'সারা বাংলাদেশ ও অনলাইন', 'ongoing', 'quran-education', 1, 1
),
(
  'orphan-widow-support',
  'এতিম ও বিধবা মর্যাদাপূর্ণ সহায়তা প্রকল্প',
  'Orphan & Widow Dignity Support',
  'service',
  'পিতৃহীন এতিম শিশু ও অসহায় বিধবাদের প্রতি মাসে খাদ্য, শিক্ষা উপকরণ ও ন্যূনতম চিকিৎসা খরচ পৌঁছে দেওয়া।',
  'কুরআনের সূরা আদ-দোহা (৯৩:৯-১০) ও সূরা মাঊনের (১০৭:১-৩) শিক্ষা অনুযায়ী সমাজের সবচেয়ে অসহায় মানুষদের সম্মানজনক জীবন নিশ্চিতে নিয়মিত তদারকি করা হয়।',
  '93:9',
  'সুতরাং আপনি এতিমের প্রতি কঠোর হবেন না এবং সাহায্যপ্রার্থীকে ধমক দেবেন না। (সূরা দোহা ৯৩:৯-১০)',
  320, 'ঢাকা, সিলেট ও উত্তরবঙ্গ', 'ongoing', 'orphan-widow', 1, 2
),
(
  'quranic-society-halaqah',
  'কুরআন-ভিত্তিক নৈতিক সমাজ ও পরিবার হালাকা',
  'Quranic Ethics & Social Halaqah',
  'dawah',
  'ন্যায়বিচার, সুদমুক্ত লেনদেন, আমানত রক্ষা, প্রতিবেশীর হক এবং সৎকাজে পারস্পরিক সহযোগিতা বিষয়ে সামাজিক সচেতনতা ও পাঠচক্র।',
  'সূরা আল-আসর (১০৩:১-৩) ও সূরা আল-মায়িদাহ (৫:২)-এর আলোকে সমাজে সত্য ও ধৈর্যের পরামর্শ ছড়িয়ে দিতে নিয়মিত আলোচনা ও প্রবন্ধ প্রকাশ।',
  '5:2',
  'সৎকর্ম ও তাকওয়ার কাজে পরস্পরকে সহযোগিতা করো এবং পাপ ও সীমালঙ্ঘনে সহযোগিতা করো না। (সূরা মায়িদাহ ৫:২)',
  1400, 'দেশব্যাপী মসজিদ ও অনলাইন', 'ongoing', 'dawah-society', 1, 3
),
(
  'emergency-food-disaster-aid',
  'দুর্যোগে জরুরি খাদ্য ও অন্নদান কর্মসূচি',
  'Disaster Relief & Emergency Food Aid',
  'service',
  'বন্যা, নদীভাঙন ও শৈত্যপ্রবাহে ক্ষতিগ্রস্ত পরিবারগুলোর মাঝে শুকনো খাবার, রান্না করা আহার, ওষুধ ও শীতবস্ত্র বিতরণ।',
  'কোনো সংকট এলে আল্লাহর সন্তুষ্টির নিয়তে দ্রুত মানুষের পাশে দাঁড়ানো ঈমানের দাবি (সূরা দাহর ৭৬:৮-৯)। স্বেচ্ছাসেবকদের মাধ্যমে মাঠ পর্যায়ে ত্রাণ পৌঁছানো হয়।',
  '76:8',
  'আমরা তো কেবল আল্লাহর সন্তুষ্টির জন্যই তোমাদের খাদ্য দান করি; কোনো প্রতিদান বা কৃতজ্ঞতা চাই না। (সূরা দাহর ৭৬:৮-৯)',
  2100, 'বন্যা ও শীতপ্রবণ অঞ্চল', 'ongoing', 'emergency-relief', 1, 4
),
(
  'dignified-self-reliance',
  'দরিদ্র স্বাবলম্বীকরণ ও কর্মসংস্থান উদ্যোগ',
  'Dignified Livelihood & Self-Reliance',
  'service',
  'এককালীন দানের পাশাপাশি কর্মক্ষম অভাবী পরিবারকে সেলাই মেশিন, ক্ষুদ্র ব্যবসা পুঁজি ও কারিগরি দক্ষতা দিয়ে আত্মনির্ভর করা।',
  'যাকাত ও সাধারণ তহবিলের সমন্বয়ে দীর্ঘমেয়াদী পুনর্বাসন, যাতে আজকের গ্রহীতা আগামীতে দাতা হয়ে উঠতে পারে (সূরা বাকারাহ ২:২৭৩)।',
  '2:273',
  'তারা মানুষের কাছে নাছোড়বান্দা হয়ে চায় না; তোমরা যে উত্তম সম্পদ ব্যয় করো আল্লাহ তা সবিশেষ জানেন। (সূরা বাকারাহ ২:২৭৩)',
  145, 'গ্রাম ও শহরতলী', 'ongoing', 'self-reliance', 1, 5
),
(
  'clean-water-sadaqah-trees',
  'বিশুদ্ধ পানি ও সবুজায়ন সাদকাহ জারিয়াহ',
  'Clean Water Wells & Tree Plantation',
  'service',
  'সুপেয় পানির সংকটাপন্ন এলাকায় নলকূপ স্থাপন এবং পরিবেশ রক্ষায় ফলদ ও বনজ বৃক্ষরোপণ অভিযান।',
  'সাদকাহ জারিয়াহ ও আল্লাহর সৃষ্টি প্রকৃতির কল্যাণে টেকসই পানীয় জল ও সবুজায়ন প্রকল্প (সূরা বাকারাহ ২:২৬১ ও আনআম ৬:৯৯)।',
  '2:261',
  'আর আল্লাহ তোমাদের জন্য বহু গুণ বৃদ্ধি করে দেন, যাঁর জন্য তিনি ইচ্ছা করেন। (সূরা বাকারাহ ২:২৬১)',
  850, 'উপকূল ও খরাপ্রবণ জেলা', 'ongoing', 'sadaqah-jariyah', 1, 6
);

-- Seed 2 additional published Quranic Social Welfare Articles
INSERT OR IGNORE INTO articles (
  slug, title, title_bn, excerpt, content, category, author_name, reading_time_minutes, is_published, published_at
) VALUES
(
  'quranic-society-and-mutual-cooperation',
  'Building a Quran-Centered Society Through Justice and Mutual Care',
  'কুরআনের আলোকে আদর্শ সমাজ বিনির্মাণ: ন্যায়বিচার ও পারস্পরিক সহমর্মিতা',
  'How Surah An-Nahl 16:90 and Surah Al-Baqarah 2:177 provide the social constitution of Amilus Salihat.',
  '## আদর্শ সমাজের কুরআনিক সংবিধান

পবিত্র কুরআন মানুষকে কেবল ব্যক্তিক ইবাদতে সীমাবদ্ধ রাখেনি; বরং একটি ন্যায়নিষ্ঠ, দয়ালু ও দায়িত্বশীল সমাজ গঠনের সুস্পষ্ট তাগিদ দিয়েছে। সূরা আন-নাহলের ৯০ নং আয়াতে আল্লাহ তাআলা বলেন:

> “নিশ্চয় আল্লাহ ন্যায়বিচার, অনুগ্রহ (ইহসান) ও আত্মীয়-স্বজনকে দানের নির্দেশ দেন...” (সূরা নাহল ১৬:৯০)

### সমাজ গঠনের তিনটি কুরআনিক ভিত্তি
1. **আদল বা ন্যায়বিচার:** প্রতিটি নাগরিক ও পরিবারে হক আদায় করা, আমানত রক্ষা করা এবং দুর্বলের ওপর জুলুম রোধ করা।
2. **ইনফাক বা সম্পদের কল্যাণমুখী প্রবাহ:** এতিম, মিসকিন, বিধবা ও অভাবীদের প্রয়োজনকে নিজের স্বার্থের অংশ মনে করা (সূরা যারিয়াত ৫১:১৯)।
3. **ইলম ও তাদাব্বুর:** কুরআনের অর্থবোধক চর্চা যেন মানুষের চরিত্রকে নম্র, সত্যবাদী ও পরোপকারী করে তোলে।',
  'Social Welfare',
  'আমিলুস সালিহাত সম্পাদকীয়',
  5, 1, '2026-11-28T10:00:00Z'
),
(
  'quranic-ethics-of-infaq-and-sadaqah',
  'The Quranic Philosophy of Infaq: Purifying Wealth and Uplifting Communities',
  'কুরআনের দৃষ্টিতে ইনফাক ও সদকা: সম্পদের পবিত্রতা ও সমাজের সুরক্ষা',
  'Understanding Sadaqah, Zakat, and daily consistency from Surah Al-Baqarah and Surah Al-Hadid.',
  '## ইনফাক ফি সাবিলিল্লাহ কেন কুরআনে এত গুরুত্ব পেয়েছে?

পবিত্র কুরআনে সালাতের পরই সবচেয়ে বেশি জোর দেওয়া হয়েছে **ইনফাক** বা আল্লাহর পথে মানুষের কল্যাণে ব্যয়ের ওপর। কারণ দান কেবল গরিবের ক্ষুধা মেটায় না, দাতার হৃদয় থেকে কৃপণতা ও অহংকারও দূর করে।

### কুরআনিক দানের তিনটি মূলনীতি
- **খোঁটা ও কষ্ট না দেওয়া (সূরা বাকারাহ ২:২৬২–২৬৪):** যে দানের পর খোঁটা দেওয়া হয় বা গ্রহীতাকে অসম্মান করা হয়, তা দানের সওয়াব নষ্ট করে দেয়।
- **ধারাবাহিকতা ও সামর্থ্য অনুযায়ী দান:** সামর্থ্য বেশি হোক বা কম, নিয়মিত দান সমাজের স্থায়ী কল্যাণমূলক প্রকল্পগুলো সচল রাখে।
- **স্বচ্ছতা ও সুষম বণ্টন:** যাকাত ও সদকা যেন সঠিক খাতে—এতিম, ঋণগ্রস্ত, চিকিৎসা, শিক্ষা ও স্বাবলম্বীকরণে—পৌঁছায় তা নিশ্চিত করা।',
  'Quranic Reflections',
  'আমিলুস সালিহাত গবেষণা দল',
  4, 1, '2026-11-30T14:00:00Z'
);
