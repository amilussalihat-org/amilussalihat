import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowUpRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Delete,
  Filter,
  GitBranch,
  Keyboard,
  Layers,
  Loader2,
  Search,
  Sparkles,
  Tag,
  Volume2,
  X,
} from "lucide-react";
import type { Surah } from "../../shared/types";
import {
  getPreviewBucketForSurah,
  type StaticAyahPreviewMap,
} from "../../shared/quran-overlay";
import { useApp } from "../context/AppContext";
import { apiFetch, fetchStaticJson } from "../lib/api";
import { localizeDigits } from "../lib/translate-runtime";
import { tokenizeArabicTextWithPositions } from "../lib/quran-audio";
import {
  ARABIC_ROOT_ALPHABET,
  buildSummaryFromCodes,
  cleanArabicForConcordance,
  compileConcordanceIndex,
  getDerivedFormsForLemma,
  getRootDetail,
  loadQuranConcordance,
  lookupWordAndRootConcordance,
  searchLemmasAndWords,
  searchRoots,
  type ConcordanceDataset,
  type ConcordanceSummary,
  type DerivedFormSummary,
  type DerivedLemmaSummary,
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

export interface WordConcordanceModalProps {
  isOpen?: boolean;
  selectedWord: SelectedWordTarget | null;
  surahs?: Surah[];
  initialTab?: "root" | "lemma" | "word";
  onClose: () => void;
  onJumpToAyah?: (surahNumber: number, ayahNumber: number) => void;
  onPlayWordAudio?: (audioUrl: string) => void;
}

interface AyahTranslationPreview {
  verse_key: string;
  surah_number?: number;
  ayah_number?: number;
  arabic_text?: string;
  translation_bn?: string;
  translation_en?: string;
  amilus_bn?: string;
  amilus_en?: string;
}

type ExplorerTab = "root" | "lemma" | "word";

const PAGE_SIZE = 20;

const QUICK_SEARCH_EXAMPLES: Array<{
  tab: ExplorerTab;
  query: string;
  labelBn: string;
  labelEn: string;
}> = [
  { tab: "root", query: "رحم", labelBn: "ر ح م (দয়া)", labelEn: "r-ḥ-m (Mercy)" },
  { tab: "root", query: "علم", labelBn: "ع ل م (জ্ঞান)", labelEn: "ʿ-l-m (Knowledge)" },
  { tab: "root", query: "صلو", labelBn: "ص ل و (সালাত)", labelEn: "ṣ-l-w (Prayer)" },
  { tab: "lemma", query: "الله", labelBn: "الله (আল্লাহ)", labelEn: "Allah" },
  { tab: "lemma", query: "كتاب", labelBn: "كتاب (কিতাব)", labelEn: "Kitab (Book)" },
  { tab: "lemma", query: "রিজিক", labelBn: "রিজিক", labelEn: "Provision" },
];

export function WordConcordanceModal({
  isOpen,
  selectedWord,
  surahs = [],
  initialTab = "root",
  onClose,
  onJumpToAyah,
  onPlayWordAudio,
}: WordConcordanceModalProps) {
  const { lang, t } = useApp();
  const navigate = useNavigate();

  const modalVisible = isOpen ?? Boolean(selectedWord);

  const [dataset, setDataset] = useState<ConcordanceDataset | null>(null);
  const [loadingDataset, setLoadingDataset] = useState(false);
  const [datasetError, setDatasetError] = useState<string | null>(null);
  const [fetchedSurahs, setFetchedSurahs] = useState<Surah[]>([]);

  const [activeTab, setActiveTab] = useState<ExplorerTab>(initialTab);
  const [browseOpen, setBrowseOpen] = useState<boolean>(!selectedWord);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [letterFilter, setLetterFilter] = useState<string>("");
  const [arabicPadOpen, setArabicPadOpen] = useState<boolean>(true);
  const modalBodyRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Interactive overrides when searching or drilling down
  const [manualRootId, setManualRootId] = useState<number | null>(null);
  const [rootDerivedLemmaId, setRootDerivedLemmaId] = useState<number | null>(null);
  const [manualLemmaId, setManualLemmaId] = useState<number | null>(null);
  const [lemmaFormId, setLemmaFormId] = useState<number | null>(null);
  const [manualFormId, setManualFormId] = useState<number | null>(null);
  const [manualCleanWord, setManualCleanWord] = useState<string>("");

  const [surahFilter, setSurahFilter] = useState<number | "all">("all");
  const [page, setPage] = useState<number>(1);
  const [translationsByKey, setTranslationsByKey] = useState<
    Record<string, AyahTranslationPreview>
  >({});
  const [loadingTranslations, setLoadingTranslations] = useState(false);

  const surahsMap = useMemo(() => {
    const list = surahs.length > 0 ? surahs : fetchedSurahs;
    const map = new Map<number, Surah>();
    for (const s of list) map.set(s.surah_number, s);
    return map;
  }, [surahs, fetchedSurahs]);

  // Sync modal state when opened or target word changes
  useEffect(() => {
    if (!modalVisible) return;
    setPage(1);
    setSurahFilter("all");
    setRootDerivedLemmaId(null);
    setLemmaFormId(null);

    if (selectedWord) {
      setManualRootId(null);
      setManualLemmaId(null);
      setManualFormId(null);
      setManualCleanWord("");
      setBrowseOpen(false);
      setActiveTab(initialTab);
    } else {
      setBrowseOpen(true);
      setActiveTab(initialTab);
    }
  }, [modalVisible, selectedWord, initialTab]);

  // Auto-focus search input on Desktop when search panel opens so physical keyboard typing works immediately
  useEffect(() => {
    if (!modalVisible || !browseOpen || !dataset) return;
    if (typeof window === "undefined") return;
    const isDesktop = window.matchMedia?.("(min-width: 640px)")?.matches ?? true;
    if (!isDesktop) return;
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus({ preventScroll: true });
    }, 40);
    return () => window.clearTimeout(timer);
  }, [modalVisible, browseOpen, dataset, activeTab]);

  // Load static concordance dataset once into browser RAM (0 D1 reads)
  useEffect(() => {
    if (!modalVisible || dataset) return;
    let active = true;
    setLoadingDataset(true);
    setDatasetError(null);
    loadQuranConcordance()
      .then((d) => {
        if (active) setDataset(d);
      })
      .catch((err) => {
        if (active) {
          setDatasetError(
            err instanceof Error ? err.message : "Failed to load Quran concordance dataset."
          );
        }
      })
      .finally(() => {
        if (active) setLoadingDataset(false);
      });
    return () => {
      active = false;
    };
  }, [modalVisible, dataset]);

  // Load cached Surah names only when caller didn't supply them (0 D1 reads via static CDN)
  useEffect(() => {
    if (!modalVisible || surahs.length > 0 || fetchedSurahs.length > 0) return;
    let active = true;
    fetchStaticJson<{ surahs: Surah[] }>("/data/surahs/index.json")
      .catch(() => apiFetch<{ surahs: Surah[] }>("/api/surahs"))
      .then((res) => {
        if (active && Array.isArray(res.surahs)) {
          setFetchedSurahs(res.surahs);
        }
      })
      .catch(() => {
        // Fallback to numeric labels gracefully
      });
    return () => {
      active = false;
    };
  }, [modalVisible, surahs.length, fetchedSurahs.length]);

  // Close on Escape
  useEffect(() => {
    if (!modalVisible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalVisible, onClose]);

  // Resolve clicked word from Surah WBW card using exact location (or cleanWord fallback)
  const wordBaseline = useMemo(() => {
    if (!dataset || !selectedWord) return null;
    return lookupWordAndRootConcordance(dataset, {
      cleanWord: cleanArabicForConcordance(selectedWord.arabicWord),
      surahNumber: selectedWord.surahNumber,
      ayahNumber: selectedWord.ayahNumber,
      wordPosition: selectedWord.wordPosition,
    });
  }, [dataset, selectedWord]);

  // If clicked word is a particle without a root (e.g. مِن / في), default smoothly to Base Word tab
  useEffect(() => {
    if (!modalVisible || !selectedWord || !wordBaseline) return;
    if (
      manualRootId === null &&
      manualLemmaId === null &&
      manualFormId === null &&
      !manualCleanWord &&
      (!wordBaseline.rootInfo || wordBaseline.rootInfo.id < 0)
    ) {
      setActiveTab("lemma");
    }
  }, [modalVisible, selectedWord, wordBaseline, manualRootId, manualLemmaId, manualFormId, manualCleanWord]);

  const effectiveRootId = useMemo(() => {
    if (manualRootId !== null) return manualRootId;
    return wordBaseline?.rootInfo?.id ?? null;
  }, [manualRootId, wordBaseline]);

  const effectiveLemmaId = useMemo(() => {
    if (manualLemmaId !== null) return manualLemmaId;
    return wordBaseline?.lemmaInfo?.lemmaId ?? null;
  }, [manualLemmaId, wordBaseline]);

  // Live GTAF Root & Word Search Hits
  const rootSearchHits = useMemo(() => {
    if (!dataset || activeTab !== "root") return [];
    return searchRoots(dataset, searchQuery, letterFilter || undefined, 72);
  }, [dataset, activeTab, searchQuery, letterFilter]);

  const wordSearchHits = useMemo(() => {
    if (!dataset || activeTab === "root") return [];
    return searchLemmasAndWords(
      dataset,
      searchQuery,
      activeTab === "lemma" ? "lemma" : "word",
      60
    );
  }, [dataset, activeTab, searchQuery]);

  const numericSurahFilter = surahFilter === "all" ? undefined : surahFilter;

  const activeRootDetail = useMemo(() => {
    if (!dataset || effectiveRootId === null || effectiveRootId < 0) return null;
    return getRootDetail(dataset, effectiveRootId, rootDerivedLemmaId, numericSurahFilter);
  }, [dataset, effectiveRootId, rootDerivedLemmaId, numericSurahFilter]);

  const activeLemmaView = useMemo(() => {
    if (!dataset || effectiveLemmaId === null || effectiveLemmaId < 0) return null;
    const idx = compileConcordanceIndex(dataset);
    const tuple = dataset.l[effectiveLemmaId];
    if (!tuple) return null;
    const forms: DerivedFormSummary[] = getDerivedFormsForLemma(dataset, effectiveLemmaId);
    const validFormId =
      lemmaFormId !== null && forms.some((f) => f.formId === lemmaFormId) ? lemmaFormId : null;
    const codes =
      validFormId !== null
        ? idx.formOcc[validFormId] || []
        : idx.lemmaOcc[effectiveLemmaId] || [];
    const summary: ConcordanceSummary = buildSummaryFromCodes(dataset, codes, numericSurahFilter);
    const rootId = tuple[2];
    const rootTuple = rootId >= 0 ? dataset.r[rootId] : undefined;
    const info: DerivedLemmaSummary = {
      lemmaId: effectiveLemmaId,
      cleanLemma: tuple[0],
      displayLemma: tuple[1],
      rootId,
      transliteration: tuple[3],
      meaningBn: tuple[4],
      meaningEn: tuple[5],
      occurrencesCount: idx.lemmaOcc[effectiveLemmaId]?.length || 0,
      uniqueAyahsCount: idx.lemmaUniqueAyahs[effectiveLemmaId] || 0,
    };
    return {
      info,
      forms,
      selectedFormId: validFormId,
      rootFormatted: rootTuple?.[1] || "",
      summary,
    };
  }, [dataset, effectiveLemmaId, lemmaFormId, numericSurahFilter]);

  const activeExactWordView = useMemo(() => {
    if (!dataset) return null;
    const idx = compileConcordanceIndex(dataset);

    if (manualFormId !== null && dataset.f[manualFormId]) {
      const f = dataset.f[manualFormId];
      const lemmaId = f[2];
      const rootId = lemmaId >= 0 ? dataset.l[lemmaId]?.[2] ?? -1 : -1;
      return {
        displayArabic: f[1],
        cleanWord: f[0],
        transliteration: f[3],
        meaningBn: f[4],
        meaningEn: f[5],
        lemmaId,
        lemmaDisplay: lemmaId >= 0 ? dataset.l[lemmaId]?.[1] || "" : "",
        rootId,
        rootFormatted: rootId >= 0 ? dataset.r[rootId]?.[1] || "" : "",
        summary: buildSummaryFromCodes(
          dataset,
          idx.formOcc[manualFormId] || [],
          numericSurahFilter
        ),
      };
    }

    if (manualCleanWord) {
      const codes = idx.wordOccByClean.get(manualCleanWord) || [];
      const firstCode = codes[0];
      const firstMeta =
        firstCode !== undefined
          ? dataset.m[Math.floor(firstCode / 1000)]?.[((firstCode % 1000) - 1) * 2] ?? -1
          : -1;
      const f = firstMeta >= 0 ? dataset.f[firstMeta] : undefined;
      const lemmaId = f?.[2] ?? -1;
      const rootId = lemmaId >= 0 ? dataset.l[lemmaId]?.[2] ?? -1 : -1;
      return {
        displayArabic: f?.[1] || manualCleanWord,
        cleanWord: manualCleanWord,
        transliteration: f?.[3] || "",
        meaningBn: f?.[4] || "",
        meaningEn: f?.[5] || "",
        lemmaId,
        lemmaDisplay: lemmaId >= 0 ? dataset.l[lemmaId]?.[1] || "" : "",
        rootId,
        rootFormatted: rootId >= 0 ? dataset.r[rootId]?.[1] || "" : "",
        summary: buildSummaryFromCodes(dataset, codes, numericSurahFilter),
      };
    }

    if (selectedWord && wordBaseline) {
      const resolved = wordBaseline.locationResolved;
      const cleanW = cleanArabicForConcordance(selectedWord.arabicWord);
      const codes =
        resolved && resolved.formId >= 0
          ? idx.formOcc[resolved.formId] || []
          : idx.wordOccByClean.get(cleanW) || [];
      const lemmaId = resolved?.lemmaId ?? wordBaseline.lemmaInfo?.lemmaId ?? -1;
      const rootId = resolved?.rootId ?? wordBaseline.rootInfo?.id ?? -1;
      return {
        displayArabic: resolved?.displayUthmani || selectedWord.arabicWord,
        cleanWord: cleanW,
        transliteration: resolved?.transliteration || selectedWord.transliteration || "",
        meaningBn: selectedWord.meaningBn || resolved?.meaningBn || "",
        meaningEn: selectedWord.meaningEn || resolved?.meaningEn || "",
        lemmaId,
        lemmaDisplay: lemmaId >= 0 ? dataset.l[lemmaId]?.[1] || "" : "",
        rootId,
        rootFormatted: rootId >= 0 ? dataset.r[rootId]?.[1] || "" : "",
        summary: buildSummaryFromCodes(dataset, codes, numericSurahFilter),
      };
    }

    return null;
  }, [dataset, manualFormId, manualCleanWord, selectedWord, wordBaseline, numericSurahFilter]);

  const activeSummary: ConcordanceSummary | null = useMemo(() => {
    if (activeTab === "root") return activeRootDetail?.summary || null;
    if (activeTab === "lemma") return activeLemmaView?.summary || null;
    return activeExactWordView?.summary || null;
  }, [activeTab, activeRootDetail, activeLemmaView, activeExactWordView]);

  const totalItems = activeSummary?.items.length || 0;
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  const clampedPage = Math.min(page, totalPages);

  const visibleItems = useMemo(() => {
    if (!activeSummary) return [];
    const start = (clampedPage - 1) * PAGE_SIZE;
    return activeSummary.items.slice(start, start + PAGE_SIZE);
  }, [activeSummary, clampedPage]);

  // Batch-load Bengali & English translations from immutable static CDN shards (0 D1 reads)
  // and only overlay flagged Surahs if live custom edits exist beyond the static build.
  useEffect(() => {
    if (!modalVisible || visibleItems.length === 0) return;
    const missingKeys = visibleItems
      .map((item) => item.verseKey)
      .filter((k) => !translationsByKey[k]);
    if (missingKeys.length === 0) return;

    let cancelled = false;
    setLoadingTranslations(true);

    const resolveFromStaticShards = async (): Promise<AyahTranslationPreview[]> => {
      const buckets = Array.from(
        new Set(
          missingKeys
            .map((k) => Number.parseInt(k.split(":")[0], 10))
            .filter((n) => n >= 1 && n <= 114)
            .map((n) => getPreviewBucketForSurah(n))
        )
      );
      const shards = await Promise.all(
        buckets.map((b) => fetchStaticJson<StaticAyahPreviewMap>(`/data/previews/${b}.json`))
      );
      const merged: StaticAyahPreviewMap = Object.assign({}, ...shards);
      const rawPreviews: Array<AyahTranslationPreview | null> = missingKeys.map((verseKey) => {
        const entry = merged[verseKey];
        if (!entry) return null;
        const [sStr, aStr] = verseKey.split(":");
        return {
          verse_key: verseKey,
          surah_number: Number.parseInt(sStr, 10),
          ayah_number: Number.parseInt(aStr, 10),
          arabic_text: entry.a,
          translation_bn: entry.b,
          translation_en: entry.e,
          amilus_bn: entry.cb ?? "",
          amilus_en: entry.ce ?? "",
        };
      });
      const previews = rawPreviews.filter((x): x is AyahTranslationPreview => x !== null);

      if (previews.length !== missingKeys.length) {
        throw new Error("Missing preview entries in static shard");
      }

      // Check cached overlay manifest once (at most 1 edge-cached lookup per 30 min) to apply any live post-build edits
      try {
        const manifest = await apiFetch<{ flaggedSurahs?: number[] }>(
          "/api/surahs/overlay-manifest"
        );
        const flaggedSet = new Set(manifest.flaggedSurahs ?? []);
        const flaggedKeys = previews
          .filter((p) => typeof p.surah_number === "number" && flaggedSet.has(p.surah_number))
          .map((p) => p.verse_key);
        if (flaggedKeys.length > 0) {
          const liveRes = await apiFetch<{ ayahs?: AyahTranslationPreview[] }>(
            `/api/ayahs/by-keys?keys=${encodeURIComponent(flaggedKeys.join(","))}`
          );
          const byKey = new Map((liveRes.ayahs ?? []).map((a) => [a.verse_key, a]));
          return previews.map((p) => byKey.get(p.verse_key) ?? p);
        }
      } catch {
        // Static previews already include all baked translations gracefully
      }

      return previews;
    };

    resolveFromStaticShards()
      .catch(() =>
        apiFetch<{ ayahs?: AyahTranslationPreview[] }>(
          `/api/ayahs/by-keys?keys=${encodeURIComponent(missingKeys.join(","))}`
        ).then((res) => res.ayahs ?? [])
      )
      .then((ayahs) => {
        if (cancelled || ayahs.length === 0) return;
        setTranslationsByKey((prev) => {
          const next = { ...prev };
          for (const a of ayahs) {
            next[a.verse_key] = a;
          }
          return next;
        });
      })
      .catch(() => {
        // Non-blocking fallback
      })
      .finally(() => {
        if (!cancelled) setLoadingTranslations(false);
      });

    return () => {
      cancelled = true;
    };
  }, [modalVisible, visibleItems, translationsByKey]);

  const activeArabicLetters = useMemo(() => {
    const clean = cleanArabicForConcordance(searchQuery).replace(/[أإآٱءؤئ]/g, "ا");
    return new Set(Array.from(clean));
  }, [searchQuery]);

  if (!modalVisible) return null;

  const goToAyah = (surahNum: number, ayahNum: number) => {
    if (onJumpToAyah) {
      onJumpToAyah(surahNum, ayahNum);
    } else {
      navigate(`/surah/${surahNum}?ayah=${ayahNum}`);
      onClose();
    }
  };

  const scrollModalTop = () => {
    requestAnimationFrame(() => {
      modalBodyRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    });
  };

  const selectRoot = (rootId: number, derivedLemma: number | null = null) => {
    setActiveTab("root");
    setManualRootId(rootId);
    setRootDerivedLemmaId(derivedLemma);
    setSurahFilter("all");
    setPage(1);
    setBrowseOpen(false);
    scrollModalTop();
  };

  const selectLemma = (lemmaId: number) => {
    setActiveTab("lemma");
    setManualLemmaId(lemmaId);
    setLemmaFormId(null);
    setSurahFilter("all");
    setPage(1);
    setBrowseOpen(false);
    scrollModalTop();
  };

  const selectExactWord = (formId: number | undefined, cleanWord: string) => {
    setActiveTab("word");
    setManualFormId(formId ?? null);
    setManualCleanWord(cleanWord);
    setSurahFilter("all");
    setPage(1);
    setBrowseOpen(false);
    scrollModalTop();
  };

  const handleArabicKeyPress = (letter: string) => {
    setLetterFilter("");
    setSearchQuery((prev) => {
      const trimmed = prev.trim();
      if (activeTab === "root") {
        const existingLetters = cleanArabicForConcordance(trimmed);
        if (!existingLetters) return letter;
        return `${Array.from(existingLetters).join(" ")} ${letter}`;
      }
      const existingArabic = prev.replace(/[^\u0600-\u06FF\s]/g, "");
      return `${existingArabic}${letter}`;
    });
  };

  const handleSearchBackspace = () => {
    if (letterFilter) {
      setLetterFilter("");
      return;
    }
    setSearchQuery((prev) => {
      if (!prev) return "";
      const trimmedEnd = prev.replace(/\s+$/, "");
      if (!trimmedEnd) return "";
      const chars = Array.from(trimmedEnd);
      chars.pop();
      return chars.join("").replace(/\s+$/, "");
    });
  };

  const formatSurahOptionLabel = (surahNumber: number, count: number) => {
    const s = surahsMap.get(surahNumber);
    const numStr = localizeDigits(surahNumber, lang);
    const countStr = localizeDigits(count, lang);
    if (!s) return `${t("সূরা", "Surah")} ${numStr} (${countStr})`;
    const name = lang === "en" ? s.name_simple : s.name_bengali;
    return `${numStr}. ${name} (${countStr})`;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 p-1.5 sm:p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t("কুরআনের রুট ও মূল শব্দ অনুসন্ধান", "Quran Root & Word Concordance")}
      data-testid="word-concordance-modal"
    >
      <div
        className="flex h-[94dvh] sm:h-auto sm:max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl sm:rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="shrink-0 flex items-start justify-between gap-2.5 border-b border-[var(--border-soft)] px-3.5 py-2.5 sm:px-6 sm:py-3.5">
          <div className="min-w-0 space-y-0.5 sm:space-y-1">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <Sparkles className="h-4 w-4 text-emerald-700 dark:text-[#E0CEBA] shrink-0" />
              <h2 className="font-bengali text-sm sm:text-lg font-bold text-[var(--text-primary)] truncate">
                {t("রুট ও মূল শব্দ অনুসন্ধান", "Root & Base Word Explorer")}
                <span className="hidden sm:inline font-normal">
                  {t(" (Al-Quran Explorer)", "")}
                </span>
              </h2>
              <span className="hidden sm:inline-flex rounded-full border border-emerald-700/20 bg-emerald-700/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:border-[#E0CEBA]/30 dark:bg-white/10 dark:text-[#E0CEBA]">
                {t("১,৬৪২ রুট • ৫,০৩৬ মূল শব্দ", "1,642 Roots • 5,036 Lemmas")}
              </span>
            </div>
            <p className={`${browseOpen ? "hidden sm:block" : "block"} font-bengali text-[11px] sm:text-xs text-[var(--text-secondary)]`}>
              {t(
                "আরবি রুট (রুট-ভিত্তিক রূপান্তর), মূল শব্দ (লেম্মা) বা অর্থ দিয়ে পুরো কুরআনের আয়াত ও শব্দ বিশ্লেষণ খুঁজুন।",
                "Search all 6,236 Quran verses by Arabic root + derived forms, base word (lemma), transliteration, or meaning."
              )}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setBrowseOpen((v) => !v)}
              data-testid="concordance-toggle-search"
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                browseOpen
                  ? "btn-logo"
                  : "border-[var(--border-soft)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10"
              }`}
            >
              <Search className="h-3.5 w-3.5" />
              <span className="font-bengali">
                <span className="sm:hidden">
                  {browseOpen ? t("লুকান", "Hide") : t("খুঁজুন", "Search")}
                </span>
                <span className="hidden sm:inline">
                  {browseOpen
                    ? t("সার্চ লুকান", "Hide Search")
                    : t("নতুন রুট/শব্দ খুঁজুন", "Search Root / Word")}
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label={t("বন্ধ করুন", "Close")}
              className="rounded-xl border border-[var(--border-soft)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 3-Mode GTAF Tab Switcher (Single-row compact on mobile so Search Input stays high & visible) */}
        <div className="shrink-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap border-b border-[var(--border-soft)] bg-[var(--bg-subtle)]/40 px-3 py-1.5 sm:px-6 sm:py-2.5">
          <button
            type="button"
            onClick={() => {
              setActiveTab("root");
              setPage(1);
              setSurahFilter("all");
              if (effectiveRootId === null || effectiveRootId < 0) setBrowseOpen(true);
            }}
            data-testid="concordance-tab-root"
            className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-semibold transition-all cursor-pointer ${
              activeTab === "root"
                ? "btn-logo shadow-xs"
                : "border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <GitBranch className="h-3.5 w-3.5" />
            <span className="font-bengali">
              <span className="sm:hidden">{t("রুট (Root)", "By Root")}</span>
              <span className="hidden sm:inline">{t("রুট অনুযায়ী (By Root)", "By Root")}</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("lemma");
              setPage(1);
              setSurahFilter("all");
              if (effectiveLemmaId === null || effectiveLemmaId < 0) setBrowseOpen(true);
            }}
            data-testid="concordance-tab-lemma"
            className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-semibold transition-all cursor-pointer ${
              activeTab === "lemma"
                ? "btn-logo shadow-xs"
                : "border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span className="font-bengali">
              <span className="sm:hidden">{t("মূল শব্দ", "Base Word")}</span>
              <span className="hidden sm:inline">
                {t("মূল শব্দ / লেম্মা (Base Word)", "Base Word (Lemma)")}
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("word");
              setPage(1);
              setSurahFilter("all");
              if (!activeExactWordView) setBrowseOpen(true);
            }}
            data-testid="concordance-tab-word"
            className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-semibold transition-all cursor-pointer ${
              activeTab === "word"
                ? "btn-logo shadow-xs"
                : "border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Tag className="h-3.5 w-3.5" />
            <span className="font-bengali">
              <span className="sm:hidden">{t("হুবহু শব্দ", "Exact Word")}</span>
              <span className="hidden sm:inline">{t("হুবহু শব্দ (Exact Word)", "Exact Word")}</span>
            </span>
          </button>

          {selectedWord?.audioUrl && onPlayWordAudio && (
            <button
              type="button"
              onClick={() => onPlayWordAudio(selectedWord.audioUrl!)}
              className="ml-auto shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl border border-emerald-700/25 bg-emerald-700/10 px-2.5 py-1 text-[11px] sm:text-xs font-semibold text-emerald-800 hover:bg-emerald-700/20 dark:border-[#E0CEBA]/30 dark:bg-white/10 dark:text-[#E0CEBA] cursor-pointer"
            >
              <Volume2 className="h-3.5 w-3.5" />
              <span className="font-bengali">{t("উচ্চারণ শুনুন", "Pronounce")}</span>
            </button>
          )}
        </div>

        {/* Pinned Search Input Bar (Always stays visible above scrollable list even when mobile keyboard opens!) */}
        {browseOpen && dataset && !loadingDataset && !datasetError && (
          <div className="shrink-0 border-b border-[var(--border-soft)] bg-[var(--bg-subtle)]/75 px-3 py-2 sm:px-6 sm:py-3">
            <div className="relative flex items-center gap-1 rounded-xl border border-emerald-700/30 bg-[var(--bg-surface)] px-2.5 py-0.5 shadow-xs focus-within:border-emerald-700 focus-within:ring-2 focus-within:ring-emerald-700/15 dark:border-[#E0CEBA]/35 dark:focus-within:border-[#E0CEBA]">
              <Search className="h-4 w-4 text-emerald-700 dark:text-[#E0CEBA] shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                dir="auto"
                value={searchQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchQuery(val);
                  if (val.trim() && letterFilter) {
                    setLetterFilter("");
                  }
                }}
                placeholder={
                  activeTab === "root"
                    ? t(
                        "আরবি রুট (رحم / ر ح م), ইংরেজি (rhm, mercy) বা বাংলা (দয়া)...",
                        "Type root (رحم, rhm), meaning (mercy, দয়া)..."
                      )
                    : t(
                        "আরবি শব্দ (الله), উচ্চারণ (rahman) বা অর্থ (দয়াময়)...",
                        "Search Arabic word (الله), translit (rahman), or meaning..."
                      )
                }
                className="min-w-0 flex-1 bg-transparent px-2 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:outline-none"
                data-testid="concordance-search-input"
              />
              {(searchQuery || letterFilter) && (
                <>
                  <button
                    type="button"
                    onClick={handleSearchBackspace}
                    data-testid="concordance-search-backspace"
                    title={t("শেষ অক্ষর মুছুন", "Backspace")}
                    aria-label={t("শেষ অক্ষর মুছুন", "Backspace")}
                    className="rounded-lg px-2 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-black/5 hover:text-[var(--text-primary)] dark:hover:bg-white/10 cursor-pointer shrink-0"
                  >
                    <Delete className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setLetterFilter("");
                    }}
                    title={t("সার্চ ও ফিল্টার মুছুন", "Clear search and filter")}
                    aria-label={t("সার্চ ও ফিল্টার মুছুন", "Clear search and filter")}
                    className="rounded-lg px-2 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-black/5 hover:text-red-600 dark:hover:bg-white/10 cursor-pointer shrink-0"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setArabicPadOpen((v) => !v)}
                data-testid="concordance-toggle-keypad"
                aria-expanded={arabicPadOpen}
                title={t("আরবি কি-বোর্ড চালু/বন্ধ করুন", "Toggle on-screen Arabic keypad")}
                className={`ml-0.5 inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer shrink-0 ${
                  arabicPadOpen
                    ? "border-emerald-700/35 bg-emerald-700/10 text-emerald-800 dark:border-[#E0CEBA]/40 dark:bg-white/15 dark:text-[#E0CEBA]"
                    : "border-[var(--border-soft)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Keyboard className="h-3.5 w-3.5" />
                <span className="font-bengali hidden sm:inline">
                  {t("আরবি হরফ", "Arabic Keys")}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Scrollable Content Body */}
        <div ref={modalBodyRef} className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3 sm:px-6 sm:py-4 space-y-4">
          {loadingDataset ? (
            <div className="flex flex-col items-center justify-center py-16 gap-3 text-sm text-[var(--text-secondary)]">
              <Loader2 className="h-7 w-7 animate-spin text-emerald-700 dark:text-[#E0CEBA]" />
              <p className="font-bengali">
                {t(
                  "কুরআনের ১,৬৪২টি রুট ও ৭৭,৪২৯টি শব্দের সূচি লোড হচ্ছে...",
                  "Loading Quran 1,642 roots & 77,429-word lexicon index..."
                )}
              </p>
            </div>
          ) : datasetError ? (
            <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-5 text-center text-sm text-red-700 dark:text-red-300">
              {datasetError}
            </div>
          ) : (
            <>
              {/* On-Screen Arabic Keyboard, Examples & Live Search Results Panel */}
              {browseOpen && dataset && (
                <div
                  className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/55 p-3 sm:p-4 space-y-3"
                  data-testid="concordance-search-panel"
                >
                  {/* Quick Clickable Example Chips */}
                  {!searchQuery && !letterFilter && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="font-bengali text-[var(--text-secondary)] mr-1">
                        {t("উদাহরণ:", "Try:")}
                      </span>
                      {QUICK_SEARCH_EXAMPLES.map((ex) => (
                        <button
                          key={`${ex.tab}-${ex.query}`}
                          type="button"
                          onClick={() => {
                            setActiveTab(ex.tab);
                            setSearchQuery(ex.query);
                            setLetterFilter("");
                          }}
                          className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 py-1 text-[var(--text-primary)] hover:border-emerald-600/50 dark:hover:border-[#E0CEBA]/60 cursor-pointer transition-colors"
                        >
                          {t(ex.labelBn, ex.labelEn)}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* 28 Arabic Letter Virtual Keyboard (Tap letters in sequence to type into the Search bar!) */}
                  {arabicPadOpen && (
                    <div className="space-y-1.5" data-testid="concordance-arabic-keypad">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                        <span className="font-bengali font-semibold">
                          {activeTab === "root"
                            ? t(
                                "আরবি হরফ ট্যাপ করে সার্চে রুট লিখুন (২৮ হরফ):",
                                "Tap Arabic letters to type root in Search (28 letters):"
                              )
                            : t(
                                "আরবি হরফ ট্যাপ করে সার্চে শব্দ লিখুন (২৮ হরফ):",
                                "Tap Arabic letters to type word in Search (28 letters):"
                              )}
                        </span>
                        <div className="flex items-center gap-2">
                          {(searchQuery || letterFilter) && (
                            <>
                              <button
                                type="button"
                                onClick={handleSearchBackspace}
                                className="inline-flex items-center gap-1 rounded-md border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-primary)] hover:border-emerald-600/40 cursor-pointer"
                              >
                                <Delete className="h-3 w-3" />
                                <span className="font-bengali">{t("এক অক্ষর মুছুন", "Backspace")}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSearchQuery("");
                                  setLetterFilter("");
                                }}
                                className="text-emerald-700 dark:text-[#E0CEBA] font-semibold hover:underline cursor-pointer"
                              >
                                {t("সব দেখান", "Clear")}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1" dir="rtl" lang="ar">
                        {ARABIC_ROOT_ALPHABET.map((letter) => {
                          const isSel =
                            letterFilter === letter || activeArabicLetters.has(letter);
                          return (
                            <button
                              key={letter}
                              type="button"
                              onClick={() => handleArabicKeyPress(letter)}
                              data-testid={`root-letter-${letter}`}
                              className={`font-arabic flex h-8 w-8 items-center justify-center rounded-lg border text-base font-bold transition-all cursor-pointer active:scale-95 ${
                                isSel
                                  ? "btn-logo shadow-xs"
                                  : "border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-emerald-600/50 dark:hover:border-[#E0CEBA]/60"
                              }`}
                            >
                              {letter}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Result count & tap cue */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                    <span className="font-bengali font-medium">
                      {activeTab === "root"
                        ? letterFilter
                          ? t(
                              `'${letterFilter}' দিয়ে রুট পাওয়া গেছে (${localizeDigits(rootSearchHits.length, lang)}টি) — আয়াত দেখতে কার্ডে ট্যাপ করুন`,
                              `Roots starting with '${letterFilter}' (${rootSearchHits.length}) — tap any card to view Ayahs`
                            )
                          : t(
                              `মিলিত রুট (${localizeDigits(rootSearchHits.length, lang)}টি) — আয়াত দেখতে কার্ডে ট্যাপ করুন`,
                              `Matching roots (${rootSearchHits.length}) — tap any card to view Ayahs`
                            )
                        : t(
                            `মিলিত শব্দ (${localizeDigits(wordSearchHits.length, lang)}টি) — আয়াত দেখতে কার্ডে ট্যাপ করুন`,
                            `Matching words (${wordSearchHits.length}) — tap any card to view Ayahs`
                          )}
                    </span>
                  </div>

                  {/* Matching Search Results Cards */}
                  {activeTab === "root" ? (
                    <div
                      className={`grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 ${
                        activeRootDetail ? "max-h-56 overflow-y-auto pr-1" : ""
                      }`}
                    >
                      {rootSearchHits.map((hit) => {
                        const isSelected = effectiveRootId === hit.rootId;
                        return (
                          <button
                            key={hit.rootId}
                            type="button"
                            onClick={() => selectRoot(hit.rootId)}
                            data-testid={`root-hit-${hit.cleanRoot}`}
                            className={`flex flex-col justify-between gap-2 rounded-2xl border p-3 text-left transition-all cursor-pointer ${
                              isSelected
                                ? "border-emerald-700 bg-emerald-700/10 dark:border-[#E0CEBA] dark:bg-white/10"
                                : "border-[var(--border-soft)] bg-[var(--bg-surface)] hover:border-emerald-600/40 dark:hover:border-[#E0CEBA]/40"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span
                                className="font-arabic text-xl leading-[1.85] pb-0.5 font-bold text-emerald-800 dark:text-[#E0CEBA]"
                                dir="rtl"
                                lang="ar"
                              >
                                {hit.formattedRoot}
                              </span>
                              <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                                {localizeDigits(hit.totalOccurrences, lang)}{" "}
                                {t("বার", "x")}
                              </span>
                            </div>

                            {hit.primaryMeaningsBn && (
                              <div className="line-clamp-1 font-bengali text-xs font-medium text-[var(--text-primary)]">
                                {hit.primaryMeaningsBn}
                              </div>
                            )}

                            <div className="flex flex-wrap items-center gap-1 pt-0.5">
                              {hit.sampleDerived.slice(0, 3).map((d, i) => (
                                <span
                                  key={i}
                                  className="rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 font-arabic text-xs text-[var(--text-secondary)]"
                                  dir="rtl"
                                >
                                  {d.displayLemma}
                                </span>
                              ))}
                              <span className="ml-auto text-[10px] text-[var(--text-secondary)]">
                                {localizeDigits(hit.derivedLemmasCount, lang)}{" "}
                                {t("টি রূপ", "forms")}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                      {rootSearchHits.length === 0 && (
                        <div className="col-span-full py-6 text-center text-xs text-[var(--text-secondary)]">
                          {t(
                            "কোনো মিলিত রুট পাওয়া যায়নি। অন্য আরবি অক্ষর বা অর্থ দিয়ে চেষ্টা করুন।",
                            "No matching Arabic roots found. Try another root or meaning."
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div
                      className={`grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 ${
                        activeSummary?.items.length ? "max-h-56 overflow-y-auto pr-1" : ""
                      }`}
                    >
                      {wordSearchHits.map((hit) => {
                        const isSelected =
                          activeTab === "lemma"
                            ? effectiveLemmaId === hit.lemmaId
                            : activeExactWordView?.cleanWord === hit.cleanWord &&
                              (manualFormId === null || manualFormId === hit.formId);
                        return (
                          <button
                            key={
                              hit.kind === "lemma"
                                ? `lemma-${hit.lemmaId}`
                                : `word-${hit.formId}`
                            }
                            type="button"
                            onClick={() =>
                              hit.kind === "lemma"
                                ? selectLemma(hit.lemmaId)
                                : selectExactWord(hit.formId, hit.cleanWord)
                            }
                            data-testid={
                              hit.kind === "lemma"
                                ? `lemma-hit-${hit.cleanWord}`
                                : `word-hit-${hit.cleanWord}`
                            }
                            className={`flex flex-col justify-between gap-2 rounded-2xl border p-3 text-left transition-all cursor-pointer ${
                              isSelected
                                ? "border-emerald-700 bg-emerald-700/10 dark:border-[#E0CEBA] dark:bg-white/10"
                                : "border-[var(--border-soft)] bg-[var(--bg-surface)] hover:border-emerald-600/40 dark:hover:border-[#E0CEBA]/40"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span
                                className="font-arabic text-xl leading-[1.85] pb-0.5 font-bold text-emerald-800 dark:text-[#E0CEBA]"
                                dir="rtl"
                                lang="ar"
                              >
                                {hit.displayArabic}
                              </span>
                              <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                                {localizeDigits(hit.occurrencesCount, lang)}{" "}
                                {t("বার", "x")}
                              </span>
                            </div>

                            <div className="line-clamp-1 font-bengali text-xs font-medium text-[var(--text-primary)]">
                              {lang === "en"
                                ? hit.meaningEn || hit.meaningBn
                                : hit.meaningBn || hit.meaningEn}
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--text-secondary)]">
                              <span className="truncate">{hit.transliteration}</span>
                              {hit.formattedRoot && (
                                <span className="font-arabic shrink-0 rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-xs text-emerald-800 dark:text-[#E0CEBA]">
                                  {hit.formattedRoot}
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                      {wordSearchHits.length === 0 && (
                        <div className="col-span-full py-6 text-center text-xs text-[var(--text-secondary)]">
                          {t(
                            "কোনো শব্দ খুঁজে পাওয়া যায়নি। অন্য আরবি শব্দ, উচ্চারণ বা অর্থ লিখুন।",
                            "No matching words found. Try another Arabic word, transliteration, or meaning."
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Selected Root / Lemma / Exact Word Inspector Card */}
              {activeTab === "root" && activeRootDetail && (
                <div
                  className="rounded-2xl border border-emerald-700/20 bg-[var(--bg-subtle)]/45 p-4 space-y-3 dark:border-[#E0CEBA]/25"
                  data-testid="active-root-inspector"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span
                          className="font-arabic text-3xl leading-[2.0] pb-1 font-bold text-emerald-800 dark:text-[#E0CEBA]"
                          dir="rtl"
                          lang="ar"
                        >
                          {activeRootDetail.formattedRoot}
                        </span>
                        <span className="rounded-full bg-emerald-700/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-white/10 dark:text-[#E0CEBA]">
                          {t("আরবি রুট", "Arabic Root")}
                        </span>
                      </div>
                      {activeRootDetail.primaryMeaningsBn && (
                        <p className="pt-1 font-bengali text-sm font-medium text-[var(--text-primary)]">
                          {activeRootDetail.primaryMeaningsBn}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
                      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5 text-center">
                        <div className="font-bold text-emerald-800 dark:text-[#E0CEBA]">
                          {localizeDigits(activeRootDetail.summary.totalOccurrences, lang)}
                        </div>
                        <div className="text-[10px] text-[var(--text-secondary)]">
                          {t("মোট ব্যবহার", "Occurrences")}
                        </div>
                      </div>
                      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5 text-center">
                        <div className="font-bold text-emerald-800 dark:text-[#E0CEBA]">
                          {localizeDigits(activeRootDetail.summary.uniqueAyahCount, lang)}
                        </div>
                        <div className="text-[10px] text-[var(--text-secondary)]">
                          {t("টি আয়াত", "Ayahs")}
                        </div>
                      </div>
                      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5 text-center">
                        <div className="font-bold text-emerald-800 dark:text-[#E0CEBA]">
                          {localizeDigits(activeRootDetail.derivedLemmas.length, lang)}
                        </div>
                        <div className="text-[10px] text-[var(--text-secondary)]">
                          {t("মূল রূপ", "Base Forms")}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* GTAF Derived Base Words / Lemmas Strip */}
                  {activeRootDetail.derivedLemmas.length > 0 && (
                    <div className="space-y-2 pt-1 border-t border-[var(--border-soft)]">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bengali font-semibold text-[var(--text-secondary)]">
                          {t(
                            "এই রুট থেকে গঠিত মূল ও রূপান্তরিত শব্দসমূহ (ফিল্টার করতে ক্লিক করুন):",
                            "Derived Base Words from this Root (click to filter verses):"
                          )}
                        </span>
                        {activeRootDetail.selectedLemmaId !== null && (
                          <button
                            type="button"
                            onClick={() => selectLemma(activeRootDetail.selectedLemmaId!)}
                            className="inline-flex items-center gap-1 text-emerald-700 dark:text-[#E0CEBA] font-semibold hover:underline cursor-pointer"
                          >
                            <span>
                              {t("এই মূল শব্দের আলাদা বিশ্লেষণ দেখুন", "Inspect Base Word")}
                            </span>
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5" data-testid="derived-lemmas-strip">
                        <button
                          type="button"
                          onClick={() => {
                            setRootDerivedLemmaId(null);
                            setPage(1);
                          }}
                          className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                            activeRootDetail.selectedLemmaId === null
                              ? "btn-logo shadow-xs"
                              : "border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          {t("সকল রূপ", "All Forms")}
                        </button>

                        {activeRootDetail.derivedLemmas.map((dl) => {
                          const selected = activeRootDetail.selectedLemmaId === dl.lemmaId;
                          const gloss =
                            lang === "en"
                              ? dl.meaningEn || dl.meaningBn
                              : dl.meaningBn || dl.meaningEn;
                          return (
                            <button
                              key={dl.lemmaId}
                              type="button"
                              onClick={() => {
                                setRootDerivedLemmaId(selected ? null : dl.lemmaId);
                                setPage(1);
                              }}
                              data-testid={`derived-lemma-${dl.cleanLemma}`}
                              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs transition-all cursor-pointer ${
                                selected
                                  ? "btn-logo shadow-xs"
                                  : "border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-emerald-600/50 dark:hover:border-[#E0CEBA]/60"
                              }`}
                            >
                              <span className="font-arabic text-base font-bold" dir="rtl" lang="ar">
                                {dl.displayLemma}
                              </span>
                              {gloss && (
                                <span
                                  className={`max-w-[130px] truncate font-bengali text-[11px] ${
                                    selected ? "opacity-90" : "text-[var(--text-secondary)]"
                                  }`}
                                >
                                  ({gloss})
                                </span>
                              )}
                              <span
                                className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                                  selected
                                    ? "bg-white/20"
                                    : "bg-[var(--bg-subtle)] text-emerald-800 dark:text-[#E0CEBA]"
                                }`}
                              >
                                {localizeDigits(dl.occurrencesCount, lang)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeTab === "lemma" && activeLemmaView && (
                <div
                  className="rounded-2xl border border-emerald-700/20 bg-[var(--bg-subtle)]/45 p-4 space-y-3 dark:border-[#E0CEBA]/25"
                  data-testid="active-lemma-inspector"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span
                          className="font-arabic text-3xl leading-[2.0] pb-1 font-bold text-emerald-800 dark:text-[#E0CEBA]"
                          dir="rtl"
                          lang="ar"
                        >
                          {activeLemmaView.info.displayLemma}
                        </span>
                        {activeLemmaView.info.transliteration && (
                          <span className="rounded-lg bg-[var(--bg-surface)] px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
                            {activeLemmaView.info.transliteration}
                          </span>
                        )}
                        {activeLemmaView.info.rootId >= 0 && activeLemmaView.rootFormatted && (
                          <button
                            type="button"
                            onClick={() =>
                              selectRoot(
                                activeLemmaView.info.rootId,
                                activeLemmaView.info.lemmaId
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-full border border-emerald-700/25 bg-emerald-700/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-700/20 dark:border-[#E0CEBA]/30 dark:bg-white/10 dark:text-[#E0CEBA] cursor-pointer"
                          >
                            <span>{t("রুট:", "Root:")}</span>
                            <span className="font-arabic text-sm" dir="rtl">
                              {activeLemmaView.rootFormatted}
                            </span>
                            <ArrowUpRight className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                      <p className="pt-1 font-bengali text-sm font-medium text-[var(--text-primary)]">
                        {lang === "en"
                          ? activeLemmaView.info.meaningEn || activeLemmaView.info.meaningBn
                          : activeLemmaView.info.meaningBn || activeLemmaView.info.meaningEn}
                        {activeLemmaView.info.meaningEn &&
                          activeLemmaView.info.meaningBn &&
                          lang === "bn" && (
                            <span className="ml-2 text-xs text-[var(--text-secondary)]">
                              ({activeLemmaView.info.meaningEn})
                            </span>
                          )}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 text-xs">
                      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5 text-center">
                        <div className="font-bold text-emerald-800 dark:text-[#E0CEBA]">
                          {localizeDigits(activeLemmaView.summary.totalOccurrences, lang)}
                        </div>
                        <div className="text-[10px] text-[var(--text-secondary)]">
                          {t("মোট ব্যবহার", "Occurrences")}
                        </div>
                      </div>
                      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5 text-center">
                        <div className="font-bold text-emerald-800 dark:text-[#E0CEBA]">
                          {localizeDigits(activeLemmaView.summary.uniqueAyahCount, lang)}
                        </div>
                        <div className="text-[10px] text-[var(--text-secondary)]">
                          {t("টি আয়াত", "Ayahs")}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Surface Inflections under this Base Word */}
                  {activeLemmaView.forms.length > 1 && (
                    <div className="space-y-1.5 pt-2 border-t border-[var(--border-soft)]">
                      <div className="text-xs font-bengali font-semibold text-[var(--text-secondary)]">
                        {t(
                          "কুরআনে ব্যবহৃত এই মূল শব্দের রূপসমূহ:",
                          "Quranic Inflected Forms of this Base Word:"
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setLemmaFormId(null);
                            setPage(1);
                          }}
                          className={`rounded-xl px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                            activeLemmaView.selectedFormId === null
                              ? "btn-logo"
                              : "border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                          }`}
                        >
                          {t("সকল রূপ", "All")}
                        </button>
                        {activeLemmaView.forms.slice(0, 24).map((fm) => {
                          const isSel = activeLemmaView.selectedFormId === fm.formId;
                          return (
                            <button
                              key={fm.formId}
                              type="button"
                              onClick={() => {
                                setLemmaFormId(isSel ? null : fm.formId);
                                setPage(1);
                              }}
                              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs cursor-pointer ${
                                isSel
                                  ? "btn-logo"
                                  : "border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                              }`}
                            >
                              <span className="font-arabic text-base" dir="rtl">
                                {fm.displayUthmani}
                              </span>
                              <span className="text-[10px] opacity-75">
                                ({localizeDigits(fm.occurrencesCount, lang)})
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeTab === "word" && activeExactWordView && (
                <div
                  className="rounded-2xl border border-emerald-700/20 bg-[var(--bg-subtle)]/45 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 dark:border-[#E0CEBA]/25"
                  data-testid="active-word-inspector"
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        className="font-arabic text-3xl leading-[2.0] pb-1 font-bold text-emerald-800 dark:text-[#E0CEBA]"
                        dir="rtl"
                        lang="ar"
                      >
                        {activeExactWordView.displayArabic}
                      </span>
                      {activeExactWordView.transliteration && (
                        <span className="rounded-lg bg-[var(--bg-surface)] px-2 py-0.5 text-xs text-[var(--text-secondary)]">
                          {activeExactWordView.transliteration}
                        </span>
                      )}
                      {activeExactWordView.lemmaId >= 0 && (
                        <button
                          type="button"
                          onClick={() => selectLemma(activeExactWordView.lemmaId)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-semibold text-emerald-800 dark:text-[#E0CEBA] hover:border-emerald-600/50 cursor-pointer"
                        >
                          <span>{t("মূল শব্দ:", "Base:")}</span>
                          <span className="font-arabic text-sm leading-relaxed" dir="rtl">
                            {activeExactWordView.lemmaDisplay}
                          </span>
                        </button>
                      )}
                      {activeExactWordView.rootId >= 0 && activeExactWordView.rootFormatted && (
                        <button
                          type="button"
                          onClick={() => selectRoot(activeExactWordView.rootId)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-emerald-700/25 bg-emerald-700/10 px-3 py-1 text-xs font-semibold text-emerald-800 dark:border-[#E0CEBA]/30 dark:bg-white/10 dark:text-[#E0CEBA] cursor-pointer"
                        >
                          <span>{t("রুট:", "Root:")}</span>
                          <span className="font-arabic text-sm leading-relaxed" dir="rtl">
                            {activeExactWordView.rootFormatted}
                          </span>
                        </button>
                      )}
                    </div>
                    <p className="pt-1 font-bengali text-sm font-medium text-[var(--text-primary)]">
                      {lang === "en"
                        ? activeExactWordView.meaningEn || activeExactWordView.meaningBn
                        : activeExactWordView.meaningBn || activeExactWordView.meaningEn}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 text-xs">
                    <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5 text-center">
                      <div className="font-bold text-emerald-800 dark:text-[#E0CEBA]">
                        {localizeDigits(activeExactWordView.summary.totalOccurrences, lang)}
                      </div>
                      <div className="text-[10px] text-[var(--text-secondary)]">
                        {t("মোট ব্যবহার", "Occurrences")}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5 text-center">
                      <div className="font-bold text-emerald-800 dark:text-[#E0CEBA]">
                        {localizeDigits(activeExactWordView.summary.uniqueAyahCount, lang)}
                      </div>
                      <div className="text-[10px] text-[var(--text-secondary)]">
                        {t("টি আয়াত", "Ayahs")}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Concordance Ayah List Controls + Matches */}
              {activeSummary && activeSummary.items.length > 0 ? (
                <div className="space-y-3">
                  {/* Surah Filter Bar & Stats */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/35 px-3.5 py-2.5">
                    <div className="flex items-center gap-2 text-xs font-bengali text-[var(--text-secondary)]">
                      <BookOpen className="h-4 w-4 text-emerald-700 dark:text-[#E0CEBA]" />
                      <span>
                        {t(
                          `মোট ${localizeDigits(activeSummary.items.length, lang)}টি আয়াত পাওয়া গেছে`,
                          `${localizeDigits(activeSummary.items.length, lang)} matching Ayahs`
                        )}
                      </span>
                      {loadingTranslations && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-700 dark:text-[#E0CEBA]" />
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <Filter className="h-3.5 w-3.5 text-[var(--text-secondary)] shrink-0" />
                      <select
                        value={String(surahFilter)}
                        onChange={(e) => {
                          const v = e.target.value;
                          setSurahFilter(v === "all" ? "all" : Number.parseInt(v, 10));
                          setPage(1);
                        }}
                        aria-label={t("সূরা অনুযায়ী ফিল্টার", "Filter by Surah")}
                        className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:outline-none cursor-pointer"
                      >
                        <option value="all">
                          {t("সকল সূরা", "All Surahs")} (
                          {localizeDigits(activeSummary.surahCounts.length, lang)})
                        </option>
                        {activeSummary.surahCounts.map((sc) => (
                          <option key={sc.surahNumber} value={String(sc.surahNumber)}>
                            {formatSurahOptionLabel(sc.surahNumber, sc.count)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Verse Cards */}
                  <div className="space-y-3" data-testid="concordance-results-list">
                    {visibleItems.map((item) => {
                      const preview = translationsByKey[item.verseKey];
                      const surahMeta = surahsMap.get(item.surahNumber);
                      const surahTitle = surahMeta
                        ? lang === "en"
                          ? surahMeta.name_simple
                          : surahMeta.name_bengali
                        : `${t("সূরা", "Surah")} ${localizeDigits(item.surahNumber, lang)}`;
                      const tokens = tokenizeArabicTextWithPositions(item.arabicText);
                      const matchedSet = new Set(item.matchedPositions);
                      const grammarLabel =
                        lang === "en" ? item.grammarEn : item.grammarBn || item.grammarEn;

                      return (
                        <div
                          key={item.verseKey}
                          className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-4 space-y-2.5 shadow-xs hover:border-emerald-600/35 dark:hover:border-[#E0CEBA]/35 transition-colors"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-lg bg-emerald-700/10 px-2.5 py-1 text-xs font-bold text-emerald-800 dark:bg-white/10 dark:text-[#E0CEBA]">
                                {surahTitle} ({localizeDigits(item.surahNumber, lang)}:
                                {localizeDigits(item.ayahNumber, lang)})
                              </span>
                              {grammarLabel && (
                                <span className="rounded-full border border-[var(--border-soft)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]">
                                  {grammarLabel}
                                </span>
                              )}
                              {item.meaningBn && (
                                <span className="text-[11px] font-bengali text-emerald-800/85 dark:text-[#E0CEBA]/85">
                                  •{" "}
                                  {lang === "en"
                                    ? item.meaningEn || item.meaningBn
                                    : item.meaningBn}
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => goToAyah(item.surahNumber, item.ayahNumber)}
                              className="inline-flex items-center gap-1 rounded-xl border border-emerald-700/25 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-700/10 dark:border-[#E0CEBA]/30 dark:text-[#E0CEBA] dark:hover:bg-white/10 cursor-pointer"
                            >
                              <span className="font-bengali">
                                {t("আয়াতে যান", "Open Ayah")}
                              </span>
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <p
                            className="font-arabic text-right text-xl sm:text-2xl leading-[2.1] text-[var(--text-primary)]"
                            dir="rtl"
                            lang="ar"
                          >
                            {tokens.map((tok, tIdx) => {
                              const isMatched =
                                tok.wordPos !== null && matchedSet.has(tok.wordPos);
                              return (
                                <span key={tIdx}>
                                  <span
                                    className={
                                      isMatched
                                        ? "rounded-lg bg-emerald-700/15 px-1.5 py-0.5 font-bold text-emerald-900 ring-1 ring-emerald-700/35 dark:bg-[#E0CEBA]/20 dark:text-[#FFF5E6] dark:ring-[#E0CEBA]/45"
                                        : undefined
                                    }
                                  >
                                    {tok.text}
                                  </span>{" "}
                                </span>
                              );
                            })}
                          </p>

                          {preview ? (
                            <div className="space-y-1 border-t border-[var(--border-soft)] pt-2 text-xs sm:text-sm">
                              {preview.translation_bn && (
                                <p className="font-bengali text-[var(--text-primary)] leading-relaxed">
                                  {preview.translation_bn}
                                </p>
                              )}
                              {preview.translation_en && (
                                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                                  {preview.translation_en}
                                </p>
                              )}
                            </div>
                          ) : (
                            <div className="h-4 w-2/3 animate-pulse rounded bg-[var(--bg-subtle)]" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-[var(--border-soft)] p-8 text-center text-sm text-[var(--text-secondary)] space-y-2">
                  <p className="font-bengali">
                    {activeTab === "root" &&
                    selectedWord &&
                    (!effectiveRootId || effectiveRootId < 0)
                      ? t(
                          "এই শব্দের (যেমন অব্যয়/হরফ) কোনো ত্রি-অক্ষর আরবি রুট নেই। ওপরের 'মূল শব্দ / লেম্মা' ট্যাবে ক্লিক করে বা নতুন রুট সার্চ করে দেখুন।",
                          "This particle/word has no triliteral Arabic root. Switch to 'Base Word (Lemma)' or search another root above."
                        )
                      : t(
                          "ওপরের অনুসন্ধান বক্স বা আরবি বর্ণমালা থেকে একটি রুট অথবা মূল শব্দ নির্বাচন করুন।",
                          "Select any Arabic root or base word from the search box or alphabet index above."
                        )}
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        {/* Modal Pagination Footer */}
        {activeSummary && activeSummary.items.length > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-[var(--border-soft)] px-4 py-3 sm:px-6 text-xs">
            <span className="font-bengali text-[var(--text-secondary)]">
              {t(
                `পৃষ্ঠা ${localizeDigits(clampedPage, lang)} / ${localizeDigits(totalPages, lang)}`,
                `Page ${clampedPage} of ${totalPages}`
              )}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={clampedPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-soft)] px-3 py-1.5 font-medium disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>{t("পূর্ববর্তী", "Prev")}</span>
              </button>
              <button
                type="button"
                disabled={clampedPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-soft)] px-3 py-1.5 font-medium disabled:opacity-40 cursor-pointer"
              >
                <span>{t("পরবর্তী", "Next")}</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
