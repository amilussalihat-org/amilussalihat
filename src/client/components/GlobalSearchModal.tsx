import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, X } from "lucide-react";
import type { QuranSearchResult, Surah } from "../../shared/types";
import {
  containsArabicScript,
  matchesSurahSearch,
  normalizeArabicPhrase,
} from "../../shared/arabic-normalize";
import {
  parseQuranVerseKeyQuery,
  parseSurahNumberQuery,
} from "../../shared/quran-search";
import { useApp, usePageCopy } from "../context/AppContext";
import { apiFetch, fetchStaticJson } from "../lib/api";
import { instantTranslateBnToEnCached, useTranslationVersion } from "../lib/translate-runtime";

export function GlobalSearchModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  useTranslationVersion();
  const { lang } = useApp();
  const t = usePageCopy("modals");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResult, setSearchResult] = useState<QuranSearchResult | null>(null);
  const [searching, setSearching] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    const trimmed = searchQuery.trim();
    const parsedVerseKey = parseQuranVerseKeyQuery(trimmed);
    const parsedSurahNum = parseSurahNumberQuery(trimmed);
    const isExactKey = Boolean(parsedVerseKey);
    const isNumberQuery = parsedSurahNum !== null || /^\d+$/.test(trimmed);
    const hasArabic = containsArabicScript(trimmed);
    const isSingleArabicSurah = /^[\u0621-\u064A]$/.test(trimmed);
    const arabicNormLen = hasArabic ? normalizeArabicPhrase(trimmed).length : 0;

    if (!trimmed || (trimmed.length < 2 && !isNumberQuery && !isSingleArabicSurah)) {
      setSearchResult(null);
      return;
    }

    const controller = new AbortController();
    const shouldQueryRemoteSearch =
      isExactKey ||
      (!isNumberQuery && (hasArabic ? arabicNormLen >= 2 : trimmed.length >= 2));

    if (!shouldQueryRemoteSearch) {
      fetchStaticJson<{ surahs: Surah[] }>("/data/surahs/index.json")
        .then((idx) => {
          if (controller.signal.aborted) return;
          const matchedSurahs = idx.surahs
            .filter((s) =>
              parsedSurahNum !== null
                ? s.surah_number === parsedSurahNum
                : isSingleArabicSurah
                ? normalizeArabicPhrase(s.name_arabic) === normalizeArabicPhrase(trimmed)
                : matchesSurahSearch(s, trimmed)
            )
            .slice(0, 12);
          setSearchResult({ surahs: matchedSurahs, ayahs: [], articles: [] });
        })
        .catch(() => {
          if (!controller.signal.aborted) setSearchResult(null);
        });
      return () => {
        controller.abort();
      };
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await apiFetch<QuranSearchResult>(
          `/api/search?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal }
        );
        if (!controller.signal.aborted) {
          setSearchResult(res);
        }
      } catch {
        if (!controller.signal.aborted) {
          setSearchResult(null);
        }
      } finally {
        if (!controller.signal.aborted) {
          setSearching(false);
        }
      }
    }, 380);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [searchQuery, open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 backdrop-blur-sm p-4 pt-16 sm:pt-24"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[var(--border-soft)] px-4 py-3">
          <Search className="h-5 w-5 text-emerald-700 dark:text-[#E0CEBA]" />
          <input
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t(
              "সূরা, আয়াত (2:255), আরবি (الحمد), বাংলা বা ইংরেজি অর্থ খুঁজুন...",
              "Search Surahs, verses (2:255), Arabic (الحمد), translations, or articles..."
            )}
            className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            aria-label="Close search"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto p-4 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/55 px-3.5 py-2.5">
            <span className="font-bengali text-xs font-medium text-[var(--text-secondary)]">
              {t(
                "রুট অথবা আরবি মূল শব্দ দিয়ে কুরআন খুঁজুন?",
                "Explore Quran by Arabic Root or Base Word?"
              )}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate("/quran?explorer=root");
                }}
                className="btn-logo inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-semibold cursor-pointer"
              >
                <span className="font-bengali">{t("রুট অনুসন্ধান", "By Root")}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate("/quran?explorer=lemma");
                }}
                className="btn-logo-outline inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-semibold cursor-pointer"
              >
                <span className="font-bengali">{t("মূল শব্দ খুঁজুন", "Base Word")}</span>
              </button>
            </div>
          </div>

          {!searchQuery.trim() && (
            <div className="text-xs text-[var(--text-secondary)] space-y-2">
              <p className="font-medium text-[var(--text-primary)]">
                {t("দ্রুত অনুসন্ধান টিপস:", "Quick Search Tips:")}
              </p>
              <div className="flex flex-wrap gap-2">
                {(lang === "en"
                  ? ["1:1", "2:255", "Al-Mulk", "الحمد", "mercy", "righteous"]
                  : ["1:1", "2:255", "Al-Mulk", "الحمد", "আলো", "দয়া"]
                ).map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setSearchQuery(chip)}
                    className="btn-logo-outline rounded-full px-3 py-1 cursor-pointer"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
          )}

          {searching && (
            <p className="text-sm text-[var(--text-secondary)]">
              {t("অনুসন্ধান চলছে...", "Searching...")}
            </p>
          )}

          {searchResult && (
            <>
              {searchResult.surahs.length > 0 && (
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    {t("সূরা সমূহ (Surahs)", "Surahs")}
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {searchResult.surahs.map((s) => (
                      <button
                        key={s.surah_number}
                        type="button"
                        onClick={() => {
                          onClose();
                          navigate(`/surah/${s.surah_number}`);
                        }}
                        className="flex items-center justify-between rounded-xl border border-[var(--border-soft)] p-3 text-left hover:border-emerald-600/50 dark:hover:border-white/45 transition-colors cursor-pointer"
                      >
                        <div>
                          <div className="font-semibold text-sm">
                            {s.surah_number}.{" "}
                            {lang === "en" ? s.name_simple : `${s.name_bengali} (${s.name_simple})`}
                          </div>
                          <div className="text-xs text-[var(--text-secondary)]">{s.name_english}</div>
                        </div>
                        <span className="font-arabic text-lg text-emerald-700 dark:text-[#E0CEBA]">
                          {s.name_arabic}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {searchResult.ayahs.length > 0 && (
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    {t("আয়াত সমূহ (Ayahs)", "Ayahs")}
                  </h4>
                  <div className="space-y-2">
                    {searchResult.ayahs.map((a) => (
                      <button
                        key={a.verse_key}
                        type="button"
                        onClick={() => {
                          onClose();
                          navigate(`/surah/${a.surah_number}?ayah=${a.ayah_number}`);
                        }}
                        className="w-full rounded-xl border border-[var(--border-soft)] p-3 text-left hover:border-emerald-600/50 dark:hover:border-white/45 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between text-xs text-emerald-700 dark:text-[#E0CEBA] font-semibold mb-1">
                          <span>
                            {lang === "en"
                              ? `${a.surah_name_simple} — ${a.verse_key}`
                              : `${a.surah_name_bengali} (${a.surah_name_simple}) — ${a.verse_key}`}
                          </span>
                        </div>
                        <div className="font-arabic text-lg leading-loose text-right text-[var(--text-primary)]">
                          {a.arabic_text}
                        </div>
                        <p className="font-bengali text-xs text-[var(--text-secondary)] mt-1 line-clamp-2">
                          {lang === "en" ? a.translation_en || a.translation_bn : a.translation_bn}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {searchResult.articles.length > 0 && (
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    {t("প্রবন্ধ (Articles)", "Articles")}
                  </h4>
                  <div className="space-y-2">
                    {searchResult.articles.map((art) => (
                      <button
                        key={art.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          navigate(`/articles/${art.slug}`);
                        }}
                        className="w-full rounded-xl border border-[var(--border-soft)] p-3 text-left hover:border-emerald-600/50 dark:hover:border-white/45 transition-colors cursor-pointer"
                      >
                        <div className="text-sm font-semibold text-[var(--text-primary)]">
                          {lang === "en"
                            ? instantTranslateBnToEnCached(art.title || art.title_bn)
                            : art.title_bn || art.title}
                        </div>
                        <div className="text-xs text-[var(--text-secondary)] line-clamp-1">
                          {lang === "en" ? instantTranslateBnToEnCached(art.category) : art.category}
                          {lang === "en"
                            ? art.excerpt
                              ? ` — ${instantTranslateBnToEnCached(art.excerpt)}`
                              : ""
                            : art.title && art.title !== art.title_bn
                              ? ` — ${art.title}`
                              : art.excerpt
                                ? ` — ${art.excerpt}`
                                : ""}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {searchResult.surahs.length === 0 &&
                searchResult.ayahs.length === 0 &&
                searchResult.articles.length === 0 && (
                  <p className="text-sm text-[var(--text-secondary)] text-center py-6">
                    {t(
                      "কোনো ফলাফল পাওয়া যায়নি। অন্য শব্দ বা আয়াত নম্বর (যেমন 1:1) দিয়ে চেষ্টা করুন।",
                      "No results found. Try another keyword or verse key (e.g. 1:1)."
                    )}
                  </p>
                )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
