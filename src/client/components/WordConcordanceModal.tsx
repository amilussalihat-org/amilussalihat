import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  ExternalLink,
  GitBranch,
  Loader2,
  Search,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import type { Surah } from "../../shared/types";
import { useApp } from "../context/AppContext";
import { apiFetch } from "../lib/api";
import { localizeDigits } from "../lib/auto-translate";
import { tokenizeArabicTextWithPositions } from "../lib/quran-audio";
import {
  type WordConcordanceResult,
  grammarBnToEn,
  loadQuranConcordance,
  lookupWordAndRootConcordance,
} from "../lib/quran-concordance";

export interface SelectedWordTarget {
  surahNumber: number;
  ayahNumber: number;
  wordPosition: number;
  arabicWord: string;
  transliteration?: string;
  transliterationBn?: string;
  meaningBn?: string;
  meaningEn?: string;
  audioUrl?: string;
}

interface AyahTranslationPreview {
  verse_key: string;
  surah_number: number;
  ayah_number: number;
  translation_bn: string;
  translation_en: string;
  amilus_bn?: string;
  amilus_en?: string;
}

interface WordConcordanceModalProps {
  selectedWord: SelectedWordTarget | null;
  surahs: Surah[];
  onClose: () => void;
  onJumpToAyah: (surahNumber: number, ayahNumber: number) => void;
  onPlayWordAudio?: (audioUrl: string) => void;
}

const PAGE_SIZE = 20;

export function WordConcordanceModal({
  selectedWord,
  surahs,
  onClose,
  onJumpToAyah,
  onPlayWordAudio,
}: WordConcordanceModalProps) {
  const { lang, t } = useApp();
  const [activeTab, setActiveTab] = useState<"word" | "root">("word");
  const [filterText, setFilterText] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [indexLoading, setIndexLoading] = useState(false);
  const [indexError, setIndexError] = useState<string | null>(null);
  const [result, setResult] = useState<WordConcordanceResult | null>(null);
  const [translationsByKey, setTranslationsByKey] = useState<Record<string, AyahTranslationPreview>>({});
  const [translationsLoading, setTranslationsLoading] = useState(false);

  const surahMap = useMemo(
    () => new Map(surahs.map((s) => [s.surah_number, s])),
    [surahs]
  );

  // Close on Escape key
  useEffect(() => {
    if (!selectedWord) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedWord, onClose]);

  // Load static concordance index & compute word + root occurrences when word changes
  useEffect(() => {
    if (!selectedWord) {
      setResult(null);
      return;
    }

    let cancelled = false;
    setActiveTab("word");
    setFilterText("");
    setVisibleLimit(PAGE_SIZE);
    setIndexLoading(true);
    setIndexError(null);

    void loadQuranConcordance()
      .then((dataset) => {
        if (cancelled) return;
        const computed = lookupWordAndRootConcordance(
          dataset,
          selectedWord.surahNumber,
          selectedWord.ayahNumber,
          selectedWord.wordPosition,
          selectedWord.arabicWord
        );
        setResult(computed);
      })
      .catch((err) => {
        if (cancelled) return;
        setIndexError(
          err instanceof Error
            ? err.message
            : t(
                "শব্দ ও রুট ইনডেক্স লোড করা যায়নি।",
                "Failed to load Quran word & root index."
              )
        );
      })
      .finally(() => {
        if (!cancelled) setIndexLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedWord, t]);

  const activeList = useMemo(() => {
    if (!result) return [];
    const base = activeTab === "root" && result.root ? result.rootOccurrences : result.wordOccurrences;
    const q = filterText.trim().toLowerCase();
    if (!q) return base;

    return base.filter((occ) => {
      if (occ.verseKey.includes(q) || String(occ.surahNumber) === q) return true;
      const s = surahMap.get(occ.surahNumber);
      if (!s) return false;
      return (
        s.name_bengali.toLowerCase().includes(q) ||
        s.name_simple.toLowerCase().includes(q) ||
        s.name_english.toLowerCase().includes(q)
      );
    });
  }, [result, activeTab, filterText, surahMap]);

  const visibleOccurrences = useMemo(
    () => activeList.slice(0, visibleLimit),
    [activeList, visibleLimit]
  );

  // Batch fetch Bengali/English translations only for visible Ayahs missing in cache
  useEffect(() => {
    if (!selectedWord || visibleOccurrences.length === 0) return;

    const missingKeys = visibleOccurrences
      .map((o) => o.verseKey)
      .filter((k) => !(k in translationsByKey));

    if (missingKeys.length === 0) return;

    let cancelled = false;
    setTranslationsLoading(true);

    const batches: string[][] = [];
    for (let i = 0; i < missingKeys.length; i += 25) {
      batches.push(missingKeys.slice(i, i + 25));
    }

    void Promise.all(
      batches.map((chunk) =>
        apiFetch<{ ayahs: AyahTranslationPreview[] }>(
          `/api/ayahs/by-keys?keys=${encodeURIComponent(chunk.join(","))}`
        )
      )
    )
      .then((responses) => {
        if (cancelled) return;
        setTranslationsByKey((prev) => {
          const next = { ...prev };
          for (const res of responses) {
            for (const item of res.ayahs ?? []) {
              next[item.verse_key] = item;
            }
          }
          return next;
        });
      })
      .catch(() => {
        // Arabic concordance results remain usable even if translation preview fails
      })
      .finally(() => {
        if (!cancelled) setTranslationsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedWord, visibleOccurrences, translationsByKey]);

  if (!selectedWord) return null;

  const hasRoot = Boolean(result?.root && result.rootOccurrences.length > 0);
  const remainingCount = Math.max(0, activeList.length - visibleOccurrences.length);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-3 sm:p-5"
      onClick={onClose}
      data-testid="word-concordance-modal"
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header: Selected Word Metadata */}
        <div className="relative border-b border-[var(--border-soft)] bg-[var(--bg-subtle)]/40 px-5 py-4 text-center shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label={t("বন্ধ করুন", "Close")}
            className="absolute right-4 top-4 rounded-xl border border-[var(--border-soft)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex flex-wrap items-center justify-center gap-2 mb-1.5 pr-8 pl-8">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-700/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border dark:border-white/20 dark:bg-white/10 dark:text-[#E0CEBA]">
              {localizeDigits(selectedWord.surahNumber, lang)}:
              {localizeDigits(selectedWord.ayahNumber, lang)} •{" "}
              {t("শব্দ নং", "Word")} {localizeDigits(selectedWord.wordPosition, lang)}
            </span>

            {result?.grammarBn && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                {lang === "en" ? grammarBnToEn(result.grammarBn) : result.grammarBn}
              </span>
            )}

            {result?.rootFormatted && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-600/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-[#E0CEBA]/30 dark:bg-white/10 dark:text-[#E0CEBA]">
                <GitBranch className="h-3 w-3" />
                <span>{t("রুট:", "Root:")}</span>
                <span className="font-arabic text-sm leading-none" dir="rtl" lang="ar">
                  {result.rootFormatted}
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center justify-center gap-3 my-1">
            <h2
              className="font-arabic text-3xl sm:text-4xl font-bold text-[var(--text-primary)]"
              dir="rtl"
              lang="ar"
            >
              {selectedWord.arabicWord}
            </h2>
            {selectedWord.audioUrl && onPlayWordAudio && (
              <button
                type="button"
                onClick={() => onPlayWordAudio(selectedWord.audioUrl!)}
                title={t("উচ্চারণ শুনুন", "Play pronunciation")}
                aria-label={t("উচ্চারণ শুনুন", "Play pronunciation")}
                className="btn-logo-outline inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs cursor-pointer"
              >
                <Volume2 className="h-3.5 w-3.5" />
                <span>{t("শুনুন", "Listen")}</span>
              </button>
            )}
          </div>

          {(selectedWord.transliterationBn || selectedWord.transliteration) && (
            <p className="text-xs text-amber-800 dark:text-[#E0CEBA] font-medium">
              {lang === "en"
                ? selectedWord.transliteration || selectedWord.transliterationBn
                : `${selectedWord.transliterationBn || ""}${
                    selectedWord.transliteration ? ` [${selectedWord.transliteration}]` : ""
                  }`}
            </p>
          )}

          {(selectedWord.meaningBn || selectedWord.meaningEn) && (
            <p className="mt-1 font-bengali text-sm font-medium text-[var(--text-primary)]">
              {lang === "en"
                ? selectedWord.meaningEn || selectedWord.meaningBn
                : `${selectedWord.meaningBn || ""}${
                    selectedWord.meaningEn ? ` (${selectedWord.meaningEn})` : ""
                  }`}
            </p>
          )}

          {result?.rootMeaningBn && lang === "bn" && (
            <p className="mt-1 font-bengali text-[11px] text-[var(--text-secondary)] max-w-xl mx-auto">
              <Sparkles className="inline h-3 w-3 mr-1 text-emerald-700 dark:text-[#E0CEBA]" />
              রুট-ভিত্তিক মৌলিক অর্থ: {result.rootMeaningBn}
            </p>
          )}
        </div>

        {/* Mode Tabs: Exact Word vs By Root + Local Filter */}
        <div className="border-b border-[var(--border-soft)] bg-[var(--bg-surface)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setActiveTab("word");
                setVisibleLimit(PAGE_SIZE);
              }}
              data-testid="concordance-tab-word"
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
                activeTab === "word"
                  ? "btn-logo"
                  : "border-[var(--border-soft)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span className="font-bengali">
                {t("এই শব্দ", "Exact Word")}
                {result
                  ? ` (${localizeDigits(result.wordTotalCount, lang)} ${t("বার", "×")} • ${localizeDigits(result.wordOccurrences.length, lang)} ${t("আয়াত", "ayahs")})`
                  : ""}
              </span>
            </button>

            <button
              type="button"
              disabled={!hasRoot}
              onClick={() => {
                setActiveTab("root");
                setVisibleLimit(PAGE_SIZE);
              }}
              data-testid="concordance-tab-root"
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                activeTab === "root"
                  ? "btn-logo"
                  : "border-[var(--border-soft)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <GitBranch className="h-3.5 w-3.5" />
              <span className="font-bengali">
                {t("রুট অনুযায়ী", "By Root")}
                {result?.rootFormatted ? ` (${result.rootFormatted})` : ""}
                {result && hasRoot
                  ? ` — ${localizeDigits(result.rootTotalCount, lang)} ${t("বার", "×")} • ${localizeDigits(result.rootOccurrences.length, lang)} ${t("আয়াত", "ayahs")}`
                  : ""}
              </span>
            </button>
          </div>

          <div className="relative flex-1 min-w-[170px] max-w-xs">
            <Search className="h-3.5 w-3.5 text-[var(--text-secondary)] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => {
                setFilterText(e.target.value);
                setVisibleLimit(PAGE_SIZE);
              }}
              placeholder={t("সূরা নাম বা নম্বর (যেমন 2 বা বাকারা)...", "Filter by Surah name or #...")}
              className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] pl-8 pr-3 py-1.5 text-xs text-[var(--text-primary)] focus:border-emerald-600 dark:focus:border-white/50 focus:outline-none"
            />
          </div>
        </div>

        {/* Occurrences List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-[var(--bg-canvas)]/45">
          {indexLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-sm text-[var(--text-secondary)]">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-700 dark:text-[#E0CEBA]" />
              <span className="font-bengali">
                {t(
                  "কুরআনের সব ৬,২৩৬ আয়াতে শব্দ ও রুট খোঁজা হচ্ছে...",
                  "Loading Quran-wide word & root concordance..."
                )}
              </span>
            </div>
          ) : indexError ? (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-6 text-center text-sm text-rose-600 dark:text-[#E0CEBA]">
              {indexError}
            </div>
          ) : visibleOccurrences.length === 0 ? (
            <div className="py-10 text-center text-sm text-[var(--text-secondary)] font-bengali">
              {t(
                "এই ফিল্টারে কোনো আয়াত পাওয়া যায়নি।",
                "No matching Ayahs found for this filter."
              )}
            </div>
          ) : (
            <>
              {visibleOccurrences.map((occ) => {
                const surahObj = surahMap.get(occ.surahNumber);
                const preview = translationsByKey[occ.verseKey];
                const tokens = tokenizeArabicTextWithPositions(occ.arabicText);
                const matchedSet = new Set(occ.matchedPositions);
                const bnTranslation = preview?.amilus_bn || preview?.translation_bn || "";
                const enTranslation = preview?.amilus_en || preview?.translation_en || "";

                return (
                  <div
                    key={occ.verseKey}
                    className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-4 space-y-2.5 shadow-xs hover:border-emerald-600/40 dark:hover:border-white/35 transition-colors"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center rounded-lg bg-emerald-700/10 px-2.5 py-0.5 text-xs font-bold text-emerald-800 dark:border dark:border-white/20 dark:bg-white/10 dark:text-[#E0CEBA]">
                          {lang === "en"
                            ? `${surahObj?.name_simple ?? `Surah ${occ.surahNumber}`} (${occ.verseKey})`
                            : `${surahObj?.name_bengali ?? `সূরা ${localizeDigits(occ.surahNumber, "bn")}`} (${localizeDigits(occ.surahNumber, "bn")}:${localizeDigits(occ.ayahNumber, "bn")})`}
                        </span>
                        <span className="text-[11px] text-[var(--text-secondary)] font-bengali">
                          {t("শব্দ নং", "Word")} {occ.matchedPositions.map((p) => localizeDigits(p, lang)).join(", ")}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => onJumpToAyah(occ.surahNumber, occ.ayahNumber)}
                        className="btn-logo-outline inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] cursor-pointer"
                      >
                        <span>{t("আয়াতে যান", "Open Ayah")}</span>
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    </div>

                    <p
                      className="font-arabic text-right text-xl sm:text-2xl leading-[2.2] text-[var(--text-primary)]"
                      dir="rtl"
                      lang="ar"
                    >
                      {tokens.map((tok, i) => {
                        const isMatch = tok.wordPos !== null && matchedSet.has(tok.wordPos);
                        return (
                          <span
                            key={i}
                            className={isMatch ? "quran-inline-word-active font-bold" : undefined}
                          >
                            {tok.text}{" "}
                          </span>
                        );
                      })}
                    </p>

                    {(bnTranslation || enTranslation) ? (
                      <div className="space-y-1 border-t border-[var(--border-soft)]/60 pt-2 text-xs">
                        {lang === "en" ? (
                          <>
                            {enTranslation && (
                              <p className="text-[var(--text-primary)] leading-relaxed">{enTranslation}</p>
                            )}
                            {bnTranslation && (
                              <p className="font-bengali text-[var(--text-secondary)] leading-relaxed">
                                {bnTranslation}
                              </p>
                            )}
                          </>
                        ) : (
                          <>
                            {bnTranslation && (
                              <p className="font-bengali text-[var(--text-primary)] leading-relaxed">
                                {bnTranslation}
                              </p>
                            )}
                            {enTranslation && (
                              <p className="text-[var(--text-secondary)] leading-relaxed">{enTranslation}</p>
                            )}
                          </>
                        )}
                      </div>
                    ) : translationsLoading ? (
                      <div className="h-4 w-48 animate-pulse rounded bg-[var(--bg-subtle)]" />
                    ) : null}
                  </div>
                );
              })}

              {remainingCount > 0 && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
                    className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs cursor-pointer"
                  >
                    <span>
                      {t(
                        `আরও দেখুন (${localizeDigits(Math.min(PAGE_SIZE, remainingCount), "bn")}টি • মোট বাকি ${localizeDigits(remainingCount, "bn")}টি)`,
                        `Load More (${Math.min(PAGE_SIZE, remainingCount)} of ${remainingCount} remaining)`
                      )}
                    </span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
