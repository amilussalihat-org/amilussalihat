import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  Compass,
  FileText,
  Search,
  Sparkles,
  Users,
} from "lucide-react";
import type { Article, QuranSearchResult, Surah } from "../../shared/types";
import { toBengaliDigits } from "../../shared/transliteration";
import { apiFetch } from "../lib/api";

type SurahWithCount = Surah & { loaded_ayahs?: number };

const QUICK_SURAHS = [
  { number: 1, labelBn: "আল-ফাতিহা", labelEn: "Al-Fatihah" },
  { number: 67, labelBn: "আল-মুলক", labelEn: "Al-Mulk" },
  { number: 87, labelBn: "আল-আ'লা", labelEn: "Al-A'la" },
  { number: 97, labelBn: "আল-কদর", labelEn: "Al-Qadr" },
  { number: 103, labelBn: "আল-আসর", labelEn: "Al-Asr" },
  { number: 112, labelBn: "আল-ইখলাস", labelEn: "Al-Ikhlas" },
  { number: 113, labelBn: "আল-ফালাক", labelEn: "Al-Falaq" },
  { number: 114, labelBn: "আন-নাস", labelEn: "An-Nas" },
];

export function HomePage() {
  const [surahs, setSurahs] = useState<SurahWithCount[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [placeFilter, setPlaceFilter] = useState<"all" | "makkah" | "madinah">("all");
  const [verseMatches, setVerseMatches] = useState<QuranSearchResult["ayahs"]>([]);
  const [lastRead, setLastRead] = useState<{ surah: number; ayah: number; name: string } | null>(
    null
  );
  const navigate = useNavigate();

  useEffect(() => {
    try {
      const saved = localStorage.getItem("amilus_last_read");
      if (saved) setLastRead(JSON.parse(saved));
    } catch {
      // Ignore storage error
    }

    Promise.all([
      apiFetch<{ surahs: SurahWithCount[] }>("/api/surahs"),
      apiFetch<{ articles: Article[] }>("/api/articles?limit=3"),
    ])
      .then(([surahRes, articleRes]) => {
        setSurahs(surahRes.surahs);
        setArticles(articleRes.articles);
      })
      .finally(() => setLoading(false));
  }, []);

  // Optional live verse search when query looks like verse key or multi-char search
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setVerseMatches([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch<QuranSearchResult>(
          `/api/search?q=${encodeURIComponent(trimmed)}`
        );
        setVerseMatches(res.ayahs.slice(0, 4));
      } catch {
        setVerseMatches([]);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  const filteredSurahs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return surahs.filter((s) => {
      if (placeFilter !== "all" && s.revelation_place !== placeFilter) return false;
      if (!q) return true;
      return (
        String(s.surah_number) === q ||
        s.name_simple.toLowerCase().includes(q) ||
        s.name_english.toLowerCase().includes(q) ||
        s.name_bengali.toLowerCase().includes(q) ||
        s.name_arabic.includes(query.trim())
      );
    });
  }, [surahs, query, placeFilter]);

  return (
    <div className="space-y-14">
      {/* Hero Banner */}
      <section className="relative overflow-hidden border-b border-[var(--border-soft)] bg-gradient-to-b from-emerald-900/[0.06] via-transparent to-transparent text-[var(--text-primary)] dark:from-white/[0.04] dark:via-transparent dark:to-transparent">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(15,92,77,0.08),transparent_65%)] dark:bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.06),transparent_65%)]" />
        <div className="relative mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
          <div className="mx-auto max-w-3xl text-center space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-700/25 bg-emerald-700/10 px-4 py-1 text-xs font-medium text-emerald-800 dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA] backdrop-blur-sm">
              <Sparkles className="h-3.5 w-3.5" />
              <span>বিসমিল্লাহির রাহমানির রাহীম • আল-কুরআন ও তাফসীর</span>
            </div>

            <p
              className="font-arabic text-3xl sm:text-4xl leading-relaxed text-emerald-800 dark:text-[#E0CEBA]"
              lang="ar"
              dir="rtl"
            >
              بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ
            </p>

            <h1 className="font-bengali text-3xl sm:text-5xl font-bold tracking-tight">
              আমিলুস সালিহাত — কুরআন অধ্যয়নের প্রশান্ত ভুবন
            </h1>
            <p className="font-bengali text-base sm:text-lg text-[var(--text-secondary)] leading-relaxed">
              শব্দে শব্দে আরবি অর্থ (Word-by-Word), বাংলা উচ্চারণ, বিশুদ্ধ বাংলা অনুবাদ ও ইংরেজি
              অনুবাদসহ পবিত্র কুরআনুল কারীম পাঠ করুন।
            </p>

            {/* Hero Search Box */}
            <div className="mx-auto max-w-2xl">
              <div className="relative flex items-center rounded-2xl border border-emerald-700/20 bg-white/95 p-1.5 shadow-xl dark:border-[#E0CEBA]/30 dark:bg-[#1e2125]/92">
                <Search className="ml-3 h-5 w-5 text-emerald-700 dark:text-[#E0CEBA] shrink-0" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="সূরার নাম, নম্বর বা আয়াত লিখুন (যেমন: আল-ফাতিহা, Mulk, 1:1, 2:255)..."
                  className="w-full bg-transparent px-3 py-2.5 text-sm sm:text-base text-slate-900 placeholder:text-slate-500 focus:outline-none dark:text-[#E0CEBA] dark:placeholder:text-[#E0CEBA]/60"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    className="mr-2 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-500 dark:text-[#E0CEBA]/80 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>

              {/* Matching Ayah Quick Jump Results */}
              {verseMatches.length > 0 && (
                <div className="mt-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-3 text-left text-[var(--text-primary)] shadow-xl space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Matching Verses
                  </div>
                  {verseMatches.map((a) => (
                    <button
                      key={a.verse_key}
                      type="button"
                      onClick={() => navigate(`/surah/${a.surah_number}?ayah=${a.ayah_number}`)}
                      className="flex w-full items-center justify-between gap-3 rounded-xl bg-[var(--bg-subtle)]/70 px-3 py-2 text-left hover:bg-emerald-700/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-emerald-700 dark:text-[#E0CEBA]">
                          {a.surah_name_bengali} ({a.verse_key})
                        </div>
                        <div className="truncate font-bengali text-xs text-[var(--text-secondary)]">
                          {a.translation_bn || a.translation_en}
                        </div>
                      </div>
                      <span className="font-arabic text-base shrink-0">{a.arabic_text.slice(0, 42)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Quick Start Surah Chips */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              {QUICK_SURAHS.map((item) => (
                <Link
                  key={item.number}
                  to={`/surah/${item.number}`}
                  className="btn-logo-outline inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium"
                >
                  <span className="text-emerald-800 dark:text-[#E0CEBA] font-bold">{toBengaliDigits(item.number)}.</span>
                  <span className="font-bengali">{item.labelBn}</span>
                  <span className="opacity-70 hidden sm:inline">({item.labelEn})</span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-14">
        {/* Continue Reading Card */}
        {lastRead && (
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-2xl border border-emerald-600/25 bg-emerald-700/5 p-5 shadow-sm dark:border-white/20 dark:bg-[var(--bg-surface)] dark:backdrop-blur-sm">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-700 text-white dark:bg-gradient-to-b dark:from-[#52575e] dark:to-[#25282c] dark:text-[#E0CEBA] dark:border dark:border-white/25 dark:shadow-inner">
                <Bookmark className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-[#E0CEBA]">
                  সর্বশেষ পঠিত / Continue Reading
                </div>
                <div className="font-bengali text-base font-bold text-[var(--text-primary)]">
                  সূরা {lastRead.name} — আয়াত {toBengaliDigits(lastRead.ayah)}
                </div>
              </div>
            </div>
            <Link
              to={`/surah/${lastRead.surah}?ayah=${lastRead.ayah}`}
              className="btn-logo inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm"
            >
              <span>পাঠ চালিয়ে যান</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        )}

        {/* 114 Surahs Directory */}
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-bengali text-2xl font-bold text-[var(--text-primary)] flex items-center gap-2">
                <BookOpen className="h-6 w-6 text-emerald-700 dark:text-[#E0CEBA]" />
                <span>সূরাসমূহের তালিকা (১১৪ সূরা)</span>
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                যেকোনো সূরা নির্বাচন করে শব্দে শব্দে অর্থ, উচ্চারণ ও অনুবাদ পড়ুন।
              </p>
            </div>

            <div className="inline-flex rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-1 self-start">
              {[
                { key: "all", label: "সকল (114)" },
                { key: "makkah", label: "মাক্কী (Makkah)" },
                { key: "madinah", label: "মাদানী (Madinah)" },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setPlaceFilter(tab.key as typeof placeFilter)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    placeFilter === tab.key
                      ? "btn-logo"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 9 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-24 animate-pulse rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]"
                />
              ))}
            </div>
          ) : filteredSurahs.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-10 text-center text-sm text-[var(--text-secondary)]">
              কোনো সূরা খুঁজে পাওয়া যায়নি। অন্য নাম বা নম্বর দিয়ে চেষ্টা করুন।
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredSurahs.map((surah) => (
                <Link
                  key={surah.surah_number}
                  to={`/surah/${surah.surah_number}`}
                  className="group flex items-center justify-between gap-4 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] backdrop-blur-sm p-4 transition-all hover:-translate-y-0.5 hover:border-emerald-600/50 hover:shadow-md dark:hover:border-white/40 dark:hover:shadow-lg"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-sm font-bold text-emerald-800 border border-transparent group-hover:bg-emerald-700 group-hover:text-white dark:border-white/15 dark:text-[#E0CEBA] dark:group-hover:bg-[#E0CEBA] dark:group-hover:text-[#23262B] transition-all">
                      {toBengaliDigits(surah.surah_number)}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bengali text-base font-bold text-[var(--text-primary)] truncate">
                        {surah.name_bengali}
                      </div>
                      <div className="text-xs font-medium text-[var(--text-secondary)] truncate">
                        {surah.name_simple} • {surah.name_english}
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                        <span>{surah.revelation_place === "makkah" ? "মাক্কী" : "মাদানী"}</span>
                        <span>•</span>
                        <span>{toBengaliDigits(surah.ayah_count)} আয়াত</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div
                      className="font-arabic text-xl text-emerald-800 dark:text-[#E0CEBA]"
                      lang="ar"
                      dir="rtl"
                    >
                      {surah.name_arabic}
                    </div>
                    {Boolean(surah.loaded_ayahs && surah.loaded_ayahs > 0) && (
                      <span className="mt-1 inline-block rounded-full bg-emerald-700/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:border dark:border-white/20 dark:bg-white/10 dark:text-[#E0CEBA]">
                        D1 Ready
                      </span>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Featured Articles */}
        <section className="space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-bengali text-2xl font-bold text-[var(--text-primary)] flex items-center gap-2">
                <FileText className="h-6 w-6 text-emerald-700 dark:text-[#E0CEBA]" />
                <span>সাম্প্রতিক প্রবন্ধ ও তাফসীর চিন্তা (Articles)</span>
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                কুরআনের শিক্ষা ও দৈনন্দিন আমল বিষয়ে নির্বাচিত লেখা।
              </p>
            </div>
            <Link
              to="/articles"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:underline dark:text-[#E0CEBA]"
            >
              <span>সব প্রবন্ধ দেখুন</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {articles.map((article) => (
              <Link
                key={article.id}
                to={`/articles/${article.slug}`}
                className="flex flex-col justify-between rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] backdrop-blur-sm p-5 transition-all hover:-translate-y-0.5 hover:border-emerald-600/50 hover:shadow-md dark:hover:border-white/40 dark:hover:shadow-lg"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-semibold text-amber-800 dark:border dark:border-white/20 dark:bg-white/10 dark:text-[#E0CEBA]">
                      {article.category}
                    </span>
                    <span className="text-[var(--text-secondary)]">
                      {toBengaliDigits(article.reading_time_minutes)} মিনিট পাঠ
                    </span>
                  </div>
                  <h3 className="font-bengali text-lg font-bold text-[var(--text-primary)] line-clamp-2">
                    {article.title_bn || article.title}
                  </h3>
                  <p className="text-xs font-medium text-emerald-800 dark:text-[#E0CEBA] line-clamp-1">
                    {article.title}
                  </p>
                  <p className="font-bengali text-sm text-[var(--text-secondary)] line-clamp-3">
                    {article.excerpt}
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-[var(--border-soft)] pt-3 text-xs text-[var(--text-secondary)]">
                  <span>{article.author_name}</span>
                  <span className="font-semibold text-emerald-700 dark:text-[#E0CEBA]">
                    পড়ুন →
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Membership CTA */}
        <section className="rounded-3xl border border-[var(--border-soft)] bg-gradient-to-r from-emerald-900 to-teal-900 p-8 sm:p-10 text-white dark:text-[#E0CEBA] shadow-lg dark:border-[#E0CEBA]/25 dark:from-[#32363c]/92 dark:via-[#26292e]/92 dark:to-[#383c43]/92 dark:backdrop-blur-md">
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300 dark:text-[#E0CEBA]">
                <Compass className="h-4 w-4" />
                <span>কমিউনিটি ও সদস্যপদ (Membership)</span>
              </div>
              <h2 className="font-bengali text-2xl sm:text-3xl font-bold">
                আমিলুস সালিহাত সদস্য হয়ে বুকমার্ক ও সাপ্তাহিক দারস সংরক্ষণ করুন
              </h2>
              <p className="font-bengali text-sm text-emerald-100/90 dark:text-[#E0CEBA]">
                ফ্রি মেম্বার অ্যাকাউন্ট খুলুন অথবা নিউজলেটারে যুক্ত হয়ে নিয়মিত কুরআন অধ্যয়নের
                অগ্রগতি ক্লাউডে সংরক্ষণ করুন।
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                to="/membership"
                className="btn-cta inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm"
              >
                <Users className="h-4 w-4" />
                <span>সদস্য হোন / সাইন ইন</span>
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
