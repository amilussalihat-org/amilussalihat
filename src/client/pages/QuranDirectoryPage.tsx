import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  CheckCircle2,
  GitBranch,
  Layers,
  Search,
  Sparkles,
} from "lucide-react";
import type { QuranSearchResult, Surah } from "../../shared/types";
import {
  containsArabicScript,
  matchesSurahSearch,
  normalizeArabicPhrase,
} from "../../shared/arabic-normalize";
import { parseQuranVerseKeyQuery } from "../../shared/quran-search";
import { WordConcordanceModal } from "../components/WordConcordanceModal";
import { useApp, usePageCopy } from "../context/AppContext";
import {
  localizeDigits,
  translateSurahNameBnToEnCached as translateSurahNameBnToEn,
} from "../lib/translate-runtime";
import { apiFetch, fetchStaticJson, prefetchSurah } from "../lib/api";
import { listOfflineReadySurahs } from "../lib/quran-audio";

type SurahWithCount = Surah & { loaded_ayahs?: number };

const QUICK_SURAHS = [
  { number: 1, labelBn: "আল-ফাতিহা", labelEn: "Al-Fatihah" },
  { number: 2, labelBn: "আল-বাকারাহ", labelEn: "Al-Baqarah" },
  { number: 16, labelBn: "আন-নাহল", labelEn: "An-Nahl" },
  { number: 67, labelBn: "আল-মুলক", labelEn: "Al-Mulk" },
  { number: 76, labelBn: "আল-ইনসান", labelEn: "Al-Insan" },
  { number: 103, labelBn: "আল-আসর", labelEn: "Al-Asr" },
  { number: 107, labelBn: "আল-মাঊন", labelEn: "Al-Ma'un" },
  { number: 112, labelBn: "আল-ইখলাস", labelEn: "Al-Ikhlas" },
];

export function QuranDirectoryPage() {
  const { lang } = useApp();
  const t = usePageCopy("quran");
  const [surahs, setSurahs] = useState<SurahWithCount[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [placeFilter, setPlaceFilter] = useState<"all" | "makkah" | "madinah">("all");
  const [verseMatches, setVerseMatches] = useState<QuranSearchResult["ayahs"]>([]);
  const [offlineReadySurahs, setOfflineReadySurahs] = useState<Set<number>>(new Set());
  const [lastRead, setLastRead] = useState<{
    surah: number;
    ayah: number;
    name: string;
    nameEn?: string;
  } | null>(null);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialExplorer = searchParams.get("explorer");
  const [explorerOpen, setExplorerOpen] = useState(
    initialExplorer === "root" || initialExplorer === "lemma" || initialExplorer === "word"
  );
  const [explorerTab, setExplorerTab] = useState<"root" | "lemma" | "word">(
    initialExplorer === "lemma" || initialExplorer === "word" ? initialExplorer : "root"
  );

  useEffect(() => {
    const mode = searchParams.get("explorer");
    if (mode === "root" || mode === "lemma" || mode === "word") {
      setExplorerTab(mode);
      setExplorerOpen(true);
    }
  }, [searchParams]);

  const closeExplorer = () => {
    setExplorerOpen(false);
    if (searchParams.has("explorer")) {
      const next = new URLSearchParams(searchParams);
      next.delete("explorer");
      setSearchParams(next, { replace: true });
    }
  };

  useEffect(() => {
    try {
      const saved = localStorage.getItem("amilus_last_read");
      if (saved) setLastRead(JSON.parse(saved));
    } catch {
      // Ignore storage error
    }

    fetchStaticJson<{ surahs: SurahWithCount[] }>("/data/surahs/index.json")
      .catch(() => apiFetch<{ surahs: SurahWithCount[] }>("/api/surahs"))
      .then((res) => setSurahs(res.surahs))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (surahs.length === 0) return;
    let cancelled = false;
    const counts = new Map(surahs.map((s) => [s.surah_number, s.ayah_count]));
    void listOfflineReadySurahs(counts).then((readySet) => {
      if (!cancelled) setOfflineReadySurahs(readySet);
    });
    return () => {
      cancelled = true;
    };
  }, [surahs]);

  useEffect(() => {
    const trimmed = query.trim();
    const isExactKey = Boolean(parseQuranVerseKeyQuery(trimmed));
    const hasArabic = containsArabicScript(trimmed);
    const shouldQueryVerses =
      isExactKey || (hasArabic ? normalizeArabicPhrase(trimmed).length >= 2 : trimmed.length >= 2);
    if (!shouldQueryVerses) {
      setVerseMatches([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch<QuranSearchResult>(
          `/api/search?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal }
        );
        setVerseMatches(res.ayahs.slice(0, 5));
      } catch (err) {
        if ((err as { name?: string })?.name !== "AbortError") {
          setVerseMatches([]);
        }
      }
    }, 420);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const filteredSurahs = useMemo(() => {
    const trimmed = query.trim();
    return surahs.filter((s) => {
      if (placeFilter !== "all" && s.revelation_place !== placeFilter) return false;
      return matchesSurahSearch(s, trimmed);
    });
  }, [surahs, query, placeFilter]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-10">
      {/* Header & Search */}
      <section className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] backdrop-blur-sm p-6 sm:p-10 text-center space-y-5 shadow-sm">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-700/25 bg-emerald-700/10 px-4 py-1 text-xs font-medium text-emerald-800 dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]">
          <Sparkles className="h-3.5 w-3.5" />
          <span>
            {t(
              "কুরআনুল কারীম • শব্দে শব্দে অর্থ ও তাদাব্বুর",
              "The Noble Quran • Word-by-Word Meanings & Tadabbur"
            )}
          </span>
        </div>

        <p
          className="font-arabic text-3xl sm:text-4xl leading-relaxed text-emerald-800 dark:text-[#E0CEBA]"
          lang="ar"
          dir="rtl"
        >
          بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ
        </p>

        <h1 className="font-bengali text-3xl sm:text-4xl font-bold text-[var(--text-primary)]">
          {t(
            "১১৪ সূরা ও শব্দে শব্দে কুরআন অধ্যয়ন",
            "114 Surahs & Word-by-Word Quran Study"
          )}
        </h1>
        <p className="mx-auto max-w-2xl font-bengali text-sm sm:text-base text-[var(--text-secondary)]">
          {t(
            "কুরআন-ভিত্তিক জীবন ও সমাজ গঠনের প্রথম ধাপ হলো কুরআনের অর্থ বোঝা। যেকোনো সূরা বা আয়াত খুঁজে শব্দার্থ, বাংলা উচ্চারণ ও অনুবাদ পড়ুন।",
            "Understanding the Quran begins with reading its verses thoughtfully. Search any Surah or ayah to explore word-by-word meanings, transliteration, and multiple translations."
          )}
        </p>

        <div className="mx-auto max-w-2xl">
          <div className="relative flex items-center rounded-2xl border border-[#362616]/25 bg-[#C6B199]/95 p-1.5 shadow-md dark:border-[#E0CEBA]/30 dark:bg-[#1e2125]/92">
            <Search className="ml-3 h-5 w-5 text-emerald-700 dark:text-[#E0CEBA] shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t(
                "সূরার নাম, নম্বর বা আরবি/বাংলা আয়াত লিখুন (যেমন: আল-ফাতিহা, الفاتحة, الحمد, Mulk, 2:261)...",
                "Search Surah name, number, Arabic or verse (e.g., Al-Fatihah, الفاتحة, الحمد, Mulk, 2:261)..."
              )}
              className="w-full bg-transparent px-3 py-2.5 text-sm sm:text-base text-[#17201c] placeholder:text-[#1e2823]/75 focus:outline-none dark:text-[#E0CEBA] dark:placeholder:text-[#E0CEBA]/60"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="mr-2 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-500 dark:text-[#E0CEBA]/80 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                {t("মুছুন", "Clear")}
              </button>
            )}
          </div>

          {verseMatches.length > 0 && (
            <div className="mt-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-3 text-left shadow-xl space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                {t("প্রাপ্ত আয়াতসমূহ", "Matching Verses")}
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
                      {lang === "en" ? a.surah_name_simple : a.surah_name_bengali} ({a.verse_key})
                    </div>
                    <div className="truncate font-bengali text-xs text-[var(--text-secondary)]">
                      {lang === "en" ? a.translation_en || a.translation_bn : a.translation_bn || a.translation_en}
                    </div>
                  </div>
                  <span className="font-arabic text-base shrink-0">{a.arabic_text.slice(0, 42)}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              setExplorerTab("root");
              setExplorerOpen(true);
            }}
            data-testid="directory-open-root-explorer"
            className="btn-logo inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold shadow-sm cursor-pointer"
          >
            <GitBranch className="h-3.5 w-3.5" />
            <span className="font-bengali">
              {t("রুট অনুযায়ী খুঁজুন (১,৬৪২ রুট)", "Explore by Root (1,642 Roots)")}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setExplorerTab("lemma");
              setExplorerOpen(true);
            }}
            data-testid="directory-open-lemma-explorer"
            className="btn-logo-outline inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold cursor-pointer"
          >
            <Layers className="h-3.5 w-3.5" />
            <span className="font-bengali">
              {t("মূল শব্দ খুঁজুন (৫,০৩৬ শব্দ)", "Search Base Word (5,036 Lemmas)")}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {QUICK_SURAHS.map((item) => (
            <Link
              key={item.number}
              to={`/surah/${item.number}`}
              onMouseEnter={() => prefetchSurah(item.number)}
              onTouchStart={() => prefetchSurah(item.number)}
              onFocus={() => prefetchSurah(item.number)}
              className="btn-logo-outline inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium"
            >
              <span className="text-emerald-800 dark:text-[#E0CEBA] font-bold">
                {localizeDigits(item.number, lang)}.
              </span>
              <span className="font-bengali">{lang === "en" ? item.labelEn : item.labelBn}</span>
              {lang !== "en" && (
                <span className="opacity-70 hidden sm:inline">({item.labelEn})</span>
              )}
            </Link>
          ))}
        </div>
      </section>

      {lastRead && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-2xl border border-emerald-600/25 bg-emerald-700/5 p-5 shadow-sm dark:border-white/20 dark:bg-[var(--bg-surface)] dark:backdrop-blur-sm">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-700 text-white dark:bg-gradient-to-b dark:from-[#52575e] dark:to-[#25282c] dark:text-[#E0CEBA] dark:border dark:border-white/25">
              <Bookmark className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-[#E0CEBA]">
                {t("সর্বশেষ পঠিত", "Continue Reading")}
              </div>
              <div className="font-bengali text-base font-bold text-[var(--text-primary)]">
                {t("সূরা", "Surah")}{" "}
                {lang === "en"
                  ? surahs.find((s) => s.surah_number === lastRead.surah)?.name_simple ||
                    lastRead.nameEn ||
                    translateSurahNameBnToEn(lastRead.surah, lastRead.name)
                  : lastRead.name}{" "}
                — {t("আয়াত", "Ayah")} {localizeDigits(lastRead.ayah, lang)}
              </div>
            </div>
          </div>
          <Link
            to={`/surah/${lastRead.surah}?ayah=${lastRead.ayah}`}
            onMouseEnter={() => prefetchSurah(lastRead.surah)}
            onTouchStart={() => prefetchSurah(lastRead.surah)}
            onFocus={() => prefetchSurah(lastRead.surah)}
            className="btn-logo inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm"
          >
            <span>{t("পাঠ চালিয়ে যান", "Continue Reading")}</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      )}

      {/* 114 Surahs Grid */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h2 className="font-bengali text-2xl font-bold text-[var(--text-primary)] flex items-center gap-2">
            <BookOpen className="h-6 w-6 text-emerald-700 dark:text-[#E0CEBA]" />
            <span>
              {t("সূরাসমূহের তালিকা", "List of Surahs")} ({localizeDigits(filteredSurahs.length, lang)}{" "}
              {t("সূরা", "Surahs")})
            </span>
          </h2>

          <div className="inline-flex rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-1 self-start">
            {[
              { key: "all", labelBn: "সকল (১১৪)", labelEn: "All (114)" },
              { key: "makkah", labelBn: "মাক্কী", labelEn: "Makkan" },
              { key: "madinah", labelBn: "মাদানী", labelEn: "Madinan" },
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
                {t(tab.labelBn, tab.labelEn)}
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
            {t(
              "কোনো সূরা খুঁজে পাওয়া যায়নি। অন্য নাম বা নম্বর দিয়ে চেষ্টা করুন।",
              "No Surah matched your search. Try another name or number."
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredSurahs.map((surah) => (
              <Link
                key={surah.surah_number}
                to={`/surah/${surah.surah_number}`}
                onMouseEnter={() => prefetchSurah(surah.surah_number)}
                onTouchStart={() => prefetchSurah(surah.surah_number)}
                onFocus={() => prefetchSurah(surah.surah_number)}
                className="group flex items-center justify-between gap-4 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] backdrop-blur-sm p-4 transition-all hover:-translate-y-0.5 hover:border-emerald-600/50 hover:shadow-md dark:hover:border-white/40 dark:hover:shadow-lg"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-sm font-bold text-emerald-800 border border-transparent group-hover:bg-emerald-700 group-hover:text-white dark:border-white/15 dark:text-[#E0CEBA] dark:group-hover:bg-[#E0CEBA] dark:group-hover:text-[#23262B] transition-all">
                    {localizeDigits(surah.surah_number, lang)}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bengali text-base font-bold text-[var(--text-primary)] truncate">
                      {lang === "en" ? surah.name_simple : surah.name_bengali}
                    </div>
                    <div className="text-xs font-medium text-[var(--text-secondary)] truncate">
                      {lang === "en"
                        ? surah.name_english
                        : `${surah.name_simple} • ${surah.name_english}`}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                      <span>
                        {surah.revelation_place === "makkah"
                          ? t("মাক্কী", "Makkan")
                          : t("মাদানী", "Madinan")}
                      </span>
                      <span>•</span>
                      <span>
                        {localizeDigits(surah.ayah_count, lang)} {t("আয়াত", "Verses")}
                      </span>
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
                  {offlineReadySurahs.has(surah.surah_number) ? (
                    <span
                      data-testid={`surah-badge-offline-${surah.surah_number}`}
                      className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-700/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:border dark:border-[#E0CEBA]/35 dark:bg-white/10 dark:text-[#E0CEBA]"
                    >
                      <CheckCircle2 className="h-2.5 w-2.5 shrink-0" />
                      <span className="font-bengali">{t("অফলাইন প্রস্তুত", "Offline Ready")}</span>
                    </span>
                  ) : (
                    <span
                      data-testid={`surah-badge-read-${surah.surah_number}`}
                      className="mt-1 inline-flex items-center gap-1 rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[10px] font-semibold text-emerald-800 group-hover:bg-emerald-700 group-hover:text-white dark:border dark:border-white/15 dark:bg-white/10 dark:text-[#E0CEBA] dark:group-hover:bg-[#E0CEBA] dark:group-hover:text-[#23262B] transition-colors"
                    >
                      <span className="font-bengali">{t("পড়ুন", "Read")}</span>
                      <ArrowRight className="h-2.5 w-2.5 shrink-0" />
                    </span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <WordConcordanceModal
        isOpen={explorerOpen}
        selectedWord={null}
        surahs={surahs}
        initialTab={explorerTab}
        onClose={closeExplorer}
      />
    </div>
  );
}
