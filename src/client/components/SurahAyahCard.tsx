import { memo, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  BookOpen,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  Edit3,
  FileText,
  Loader2,
  Pause,
  Play,
  Share2,
  StickyNote,
  Volume2,
} from "lucide-react";
import type { Ayah, AyahTranslation, TranslationSource } from "../../shared/types";
import { toArabicIndicDigits } from "../../shared/transliteration";
import {
  instantTranslateBnToEnCached,
  localizeDigits,
  useTranslationVersion,
} from "../lib/translate-runtime";
import {
  buildWordAudioUrl,
  prefetchWordAudio,
  tokenizeArabicTextWithPositions,
} from "../lib/quran-audio";

type CollapsibleKey = "arabic" | "wbw" | "translit" | "bn" | "en" | "tafsir";

export interface SurahAyahCardProps {
  ayah: Ayah;
  lang: "bn" | "en";
  t: (bn: string, en: string) => string;
  isAdmin: boolean;
  isHighlighted: boolean;
  isPlayingThis: boolean;
  isActivelyReciting: boolean;
  isBufferingThis: boolean;
  activeWordPos: number | null;
  playingWordPos: number | null;
  isBookmarked: boolean;
  isCopied: boolean;
  isAudioCached: boolean;
  personalNote: string;
  globalCollapseSignal: number;
  globalCollapsed: boolean;
  showArabicText: boolean;
  showWordByWord: boolean;
  showTransliteration: boolean;
  showTransliterationBn: boolean;
  showBengaliTranslation: boolean;
  showEnglishTranslation: boolean;
  showWordMeaningBn: boolean;
  showWordMeaningEn: boolean;
  showTafsir: boolean;
  showAmilusTafsir: boolean;
  showIbnKathir: boolean;
  showJalalayn: boolean;
  bnSources: TranslationSource[];
  enSources: TranslationSource[];
  selectedBnSlugs: Set<string>;
  selectedEnSlugs: Set<string>;
  ikBn: string;
  ikEn: string;
  jalEn: string;
  jalAr: string;
  tafsirLoading: boolean;
  ibnKathirForceEn: boolean;
  jalalaynShowArabic: boolean;
  isIkExpanded: boolean;
  isJalExpanded: boolean;
  isEditingTafsir: boolean;
  editingTafsirBn: string;
  editingTafsirEn: string;
  savingInlineTafsir: boolean;
  inlineTafsirError: string | null;
  arabicFontPx: number;
  wbwArabicPx: number;
  translitBnPx: number;
  translitEnPx: number;
  wbwTranslitPrimaryPx: number;
  wbwTranslitSubPx: number;
  translationBnPx: number;
  translationEnPx: number;
  wbwMeaningPrimaryPx: number;
  wbwMeaningSubPx: number;
  tafsirFontPx: number;
  tafsirArabicPx: number;
  onTogglePlayAyah: (ayahNumber: number) => void;
  onToggleBookmark: (ayah: Ayah) => void;
  onCopyAyah: (ayah: Ayah) => void;
  onToggleCacheAyahAudio: (ayah: Ayah) => void;
  onOpenShareAyah: (ayah: Ayah) => void;
  onOpenEmbedAyah: (ayah: Ayah) => void;
  onOpenNoteAyah: (ayah: Ayah) => void;
  onOpenWordExplorer: (ayah: Ayah, wordPos: number, fallbackWordText?: string) => void;
  onPlayWordAudio: (audioUrl: string, fallbackUrl?: string, wordKey?: string) => void;
  onToggleIbnKathirLang: () => void;
  onToggleJalalaynArabic: () => void;
  onToggleTafsirExpanded: (expandKey: string) => void;
  onStartEditTafsir: (ayah: Ayah) => void;
  onChangeEditingTafsirBn: (val: string) => void;
  onChangeEditingTafsirEn: (val: string) => void;
  onSaveInlineAmilusTafsir: (ayah: Ayah) => void;
  onCancelEditTafsir: () => void;
}

function SurahAyahCardInner({
  ayah,
  lang,
  t,
  isAdmin,
  isHighlighted,
  isPlayingThis,
  isActivelyReciting,
  isBufferingThis,
  activeWordPos,
  playingWordPos,
  isBookmarked,
  isCopied,
  isAudioCached,
  personalNote,
  globalCollapseSignal,
  globalCollapsed,
  showArabicText,
  showWordByWord,
  showTransliteration,
  showTransliterationBn,
  showBengaliTranslation,
  showEnglishTranslation,
  showWordMeaningBn,
  showWordMeaningEn,
  showTafsir,
  showAmilusTafsir,
  showIbnKathir,
  showJalalayn,
  bnSources,
  enSources,
  selectedBnSlugs,
  selectedEnSlugs,
  ikBn,
  ikEn,
  jalEn,
  jalAr,
  tafsirLoading,
  ibnKathirForceEn,
  jalalaynShowArabic,
  isIkExpanded,
  isJalExpanded,
  isEditingTafsir,
  editingTafsirBn,
  editingTafsirEn,
  savingInlineTafsir,
  inlineTafsirError,
  arabicFontPx,
  wbwArabicPx,
  translitBnPx,
  translitEnPx,
  wbwTranslitPrimaryPx,
  wbwTranslitSubPx,
  translationBnPx,
  translationEnPx,
  wbwMeaningPrimaryPx,
  wbwMeaningSubPx,
  tafsirFontPx,
  tafsirArabicPx,
  onTogglePlayAyah,
  onToggleBookmark,
  onCopyAyah,
  onToggleCacheAyahAudio,
  onOpenShareAyah,
  onOpenEmbedAyah,
  onOpenNoteAyah,
  onOpenWordExplorer,
  onPlayWordAudio,
  onToggleIbnKathirLang,
  onToggleJalalaynArabic,
  onToggleTafsirExpanded,
  onStartEditTafsir,
  onChangeEditingTafsirBn,
  onChangeEditingTafsirEn,
  onSaveInlineAmilusTafsir,
  onCancelEditTafsir,
}: SurahAyahCardProps) {
  useTranslationVersion();
  const [collapsedMap, setCollapsedMap] = useState<Partial<Record<CollapsibleKey, boolean>>>(() =>
    globalCollapsed
      ? { arabic: true, wbw: true, translit: true, bn: true, en: true, tafsir: true }
      : {}
  );

  useEffect(() => {
    if (globalCollapseSignal === 0) return;
    setCollapsedMap({
      arabic: globalCollapsed,
      wbw: globalCollapsed,
      translit: globalCollapsed,
      bn: globalCollapsed,
      en: globalCollapsed,
      tafsir: globalCollapsed,
    });
  }, [globalCollapseSignal, globalCollapsed]);

  const toggleSectionCollapse = (key: CollapsibleKey) => {
    setCollapsedMap((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const visibleTranslations = useMemo<{ bn: AyahTranslation[]; en: AyahTranslation[] }>(() => {
    const list = ayah.translations ?? [];
    const bnList = list.filter(
      (tr) => tr.language === "bn" && tr.translation_text.trim().length > 0
    );
    const enList = list.filter(
      (tr) => tr.language === "en" && tr.translation_text.trim().length > 0
    );

    const bnFiltered = bnList
      .filter((tr) => selectedBnSlugs.size === 0 || selectedBnSlugs.has(tr.source_slug))
      .sort((a, b) =>
        a.source_slug === "amilus_bn" ? -1 : b.source_slug === "amilus_bn" ? 1 : 0
      );
    const enFiltered = enList
      .filter((tr) => selectedEnSlugs.size === 0 || selectedEnSlugs.has(tr.source_slug))
      .sort((a, b) =>
        a.source_slug === "amilus_en" ? -1 : b.source_slug === "amilus_en" ? 1 : 0
      );

    const bn =
      bnFiltered.length > 0
        ? bnFiltered
        : bnList.length === 0 &&
            ayah.translation_bn &&
            (selectedBnSlugs.size === 0 || selectedBnSlugs.has("taisirul"))
          ? [
              {
                source_slug: "taisirul",
                language: "bn" as const,
                name_bn: "তায়সীরুল কুরআন",
                name_en: "Taisirul Quran",
                author_bn: "তাওহীদ পাবলিকেশন",
                author_en: "Tawheed Publication",
                translation_text: ayah.translation_bn,
              },
            ]
          : [];

    const en =
      enFiltered.length > 0
        ? enFiltered
        : enList.length === 0 &&
            ayah.translation_en &&
            (selectedEnSlugs.size === 0 || selectedEnSlugs.has("saheeh"))
          ? [
              {
                source_slug: "saheeh",
                language: "en" as const,
                name_bn: "সহীহ ইন্টারন্যাশনাল",
                name_en: "Saheeh International",
                author_bn: "সহীহ ইন্টারন্যাশনাল",
                author_en: "Saheeh International",
                translation_text: ayah.translation_en,
              },
            ]
          : [];

    return { bn, en };
  }, [ayah.translations, ayah.translation_bn, ayah.translation_en, selectedBnSlugs, selectedEnSlugs]);

  const arabicTokens = useMemo(
    () => (showArabicText ? tokenizeArabicTextWithPositions(ayah.arabic_text) : []),
    [showArabicText, ayah.arabic_text]
  );

  const selectedBnSourcesPending =
    visibleTranslations.bn.length === 0
      ? bnSources.filter((s) => selectedBnSlugs.has(s.slug))
      : [];
  const selectedEnSourcesPending =
    visibleTranslations.en.length === 0
      ? enSources.filter((s) => selectedEnSlugs.has(s.slug))
      : [];

  const renderCollapsePill = (key: CollapsibleKey, isCollapsed: boolean) => (
    <button
      type="button"
      onClick={() => toggleSectionCollapse(key)}
      aria-expanded={!isCollapsed}
      className="font-bengali inline-flex items-center gap-1 rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:border-emerald-700/40 hover:text-[var(--text-primary)] cursor-pointer transition-colors"
    >
      <span>{isCollapsed ? `+ ${t("দেখান", "Show")}` : `— ${t("সংক্ষেপ", "Collapse")}`}</span>
    </button>
  );

  const arabicCollapsed = Boolean(collapsedMap.arabic);
  const bnCollapsed = Boolean(collapsedMap.bn);
  const enCollapsed = Boolean(collapsedMap.en);
  const translitCollapsed = Boolean(collapsedMap.translit);
  const wbwCollapsed = Boolean(collapsedMap.wbw);
  const tafsirCollapsed = Boolean(collapsedMap.tafsir);

  const bnBlock =
    showBengaliTranslation &&
    (visibleTranslations.bn.length > 0 ? (
      <div className="space-y-2.5">
        {visibleTranslations.bn.map((tr) => {
          const isAmilus = tr.source_slug === "amilus_bn";
          return (
            <div
              key={tr.source_slug}
              className={`rounded-2xl border px-4 py-3 ${
                isAmilus
                  ? "border-emerald-700/25 bg-emerald-700/[0.04] dark:border-[#E0CEBA]/30 dark:bg-white/[0.04]"
                  : "border-[var(--border-soft)] bg-[var(--bg-canvas)]/55"
              }`}
            >
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                <div className="flex items-center gap-1.5 text-emerald-800 dark:text-[#E0CEBA]">
                  <FileText className="h-3.5 w-3.5 shrink-0" />
                  <span className="font-bengali">
                    {isAmilus
                      ? t("আমিলুস সালিহাত", "Amilus Salihat")
                      : lang === "en"
                        ? tr.name_en
                        : tr.name_bn}
                  </span>
                </div>
                {renderCollapsePill("bn", bnCollapsed)}
              </div>
              {bnCollapsed ? (
                <p className="font-bengali text-xs italic text-[var(--text-secondary)]">
                  {t("(গুটিয়ে রাখা হয়েছে)", "(Collapsed)")}
                </p>
              ) : (
                <p
                  className="font-bengali leading-relaxed text-[var(--text-primary)]"
                  style={{ fontSize: `${translationBnPx}px` }}
                >
                  {tr.translation_text}
                </p>
              )}
            </div>
          );
        })}
      </div>
    ) : selectedBnSourcesPending.length > 0 ? (
      <div className="rounded-2xl border border-dashed border-emerald-700/20 bg-emerald-700/[0.02] px-4 py-2.5 dark:border-white/15 dark:bg-white/[0.02]">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-emerald-800 dark:text-[#E0CEBA]">
          <span className="font-bengali">
            {selectedBnSourcesPending.some((s) => s.slug === "amilus_bn")
              ? t("আমিলুস সালিহাত (বাংলা)", "Amilus Salihat (BN)")
              : lang === "en"
                ? `Bengali — ${selectedBnSourcesPending.map((s) => s.name_en).join(", ")}`
                : `বাংলা অনুবাদ — ${selectedBnSourcesPending.map((s) => s.name_bn).join(", ")}`}
          </span>
          {isAdmin && (
            <Link
              to={`/admin?tab=quran&surah=${ayah.surah_number}&ayah=${ayah.ayah_number}`}
              className="underline hover:opacity-80"
            >
              {t("অনুবাদ লিখুন", "Add Translation")}
            </Link>
          )}
        </div>
        <p className="mt-1 font-bengali text-xs italic text-[var(--text-secondary)]">
          {t(
            "এই আয়াতের নিজস্ব অনুবাদ পর্যায়ক্রমে যুক্ত করা হচ্ছে...",
            "Translation for this Ayah is being added progressively..."
          )}
        </p>
      </div>
    ) : null);

  const enBlock =
    showEnglishTranslation &&
    (visibleTranslations.en.length > 0 ? (
      <div className="space-y-2.5">
        {visibleTranslations.en.map((tr) => {
          const isAmilus = tr.source_slug === "amilus_en";
          return (
            <div
              key={tr.source_slug}
              className={`rounded-2xl border px-4 py-3 ${
                isAmilus
                  ? "border-emerald-700/20 bg-emerald-700/[0.03] dark:border-[#E0CEBA]/25 dark:bg-white/[0.03]"
                  : "border-[var(--border-soft)] bg-[var(--bg-canvas)]/55"
              }`}
            >
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-emerald-800 dark:text-[#E0CEBA]">
                <div className="flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 shrink-0" />
                  <span>{isAmilus ? "Amilus Salihat (English)" : tr.name_en}</span>
                </div>
                {renderCollapsePill("en", enCollapsed)}
              </div>
              {enCollapsed ? (
                <p className="font-bengali text-xs italic text-[var(--text-secondary)]">
                  {t("(গুটিয়ে রাখা হয়েছে)", "(Collapsed)")}
                </p>
              ) : (
                <p
                  className="leading-relaxed text-[var(--text-secondary)]"
                  style={{ fontSize: `${translationEnPx}px` }}
                >
                  {tr.translation_text}
                </p>
              )}
            </div>
          );
        })}
      </div>
    ) : selectedEnSourcesPending.length > 0 ? (
      <div className="rounded-2xl border border-dashed border-[var(--border-soft)] bg-[var(--bg-subtle)]/20 px-4 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[var(--text-secondary)]">
          <span>
            {selectedEnSourcesPending.some((s) => s.slug === "amilus_en")
              ? "Amilus Salihat (English)"
              : `English — ${selectedEnSourcesPending.map((s) => s.name_en).join(", ")}`}
          </span>
          {isAdmin && (
            <Link
              to={`/admin?tab=quran&surah=${ayah.surah_number}&ayah=${ayah.ayah_number}`}
              className="underline hover:opacity-80"
            >
              Add Translation
            </Link>
          )}
        </div>
        <p className="mt-1 text-xs italic text-[var(--text-secondary)]">
          Translation for this Ayah is being added progressively...
        </p>
      </div>
    ) : null);

  const activeIkText =
    lang === "en" || ibnKathirForceEn ? ikEn || ikBn : ikBn || ikEn;
  const activeIkIsEnglish =
    (lang === "en" || ibnKathirForceEn) && Boolean(ikEn);

  const renderExpandableBody = (
    text: string,
    expandKey: string,
    isEnglishText: boolean,
    expanded: boolean
  ) => {
    const limit = 420;
    const isLong = text.length > limit;
    let visibleText = text;
    if (isLong && !expanded) {
      const cut = text.lastIndexOf(" ", limit);
      visibleText = `${text.slice(0, cut > 260 ? cut : limit)}...`;
    }
    return (
      <div>
        <p
          className={`${
            isEnglishText ? "" : "font-bengali"
          } whitespace-pre-line leading-relaxed text-[var(--text-secondary)]`}
          style={{ fontSize: `${tafsirFontPx}px` }}
        >
          {visibleText}
        </p>
        {isLong && (
          <button
            type="button"
            onClick={() => onToggleTafsirExpanded(expandKey)}
            className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-[#E0CEBA] cursor-pointer"
          >
            {expanded ? (
              <>
                <span>{t("সংক্ষিপ্ত করুন", "Show Less")}</span>
                <ChevronUp className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                <span>{t("সম্পূর্ণ তাফসীর পড়ুন", "Read Full Tafsir")}</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        )}
      </div>
    );
  };

  const verseKeyDisplay =
    lang === "bn"
      ? `${localizeDigits(ayah.surah_number, "bn")}:${localizeDigits(ayah.ayah_number, "bn")}`
      : ayah.verse_key;

  const hasWords = Boolean(ayah.words && ayah.words.length > 0);

  return (
    <article
      id={`ayah-${ayah.ayah_number}`}
      data-testid={`ayah-card-${ayah.ayah_number}`}
      className={`scroll-mt-44 lg:scroll-mt-36 rounded-3xl border bg-[var(--bg-surface)] p-3 sm:p-6 transition-all shadow-xs ${
        isPlayingThis
          ? "border-emerald-600 ring-2 ring-emerald-600/25 dark:border-[#E0CEBA] dark:ring-[#E0CEBA]/25"
          : isHighlighted
            ? "border-emerald-600 ring-2 ring-emerald-500/20 dark:border-white/60 dark:ring-white/20"
            : "border-[var(--border-soft)]"
      }`}
    >
      {/* Ayah Key Row & Status */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
        <div className="flex items-center gap-2 flex-wrap">
          <Link
            to={`/surah/${ayah.surah_number}?ayah=${ayah.ayah_number}`}
            className="font-bengali text-base font-extrabold text-emerald-900 hover:underline dark:text-[#E0CEBA]"
          >
            {verseKeyDisplay}
          </Link>
          <span className="text-[11px] text-[var(--text-secondary)]">
            {t("পারা", "Juz")} {localizeDigits(ayah.juz_number, lang)} •{" "}
            {t("পৃষ্ঠা", "Page")} {localizeDigits(ayah.page_number, lang)}
          </span>
          {isActivelyReciting && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-600/30 bg-emerald-700/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:border-[#E0CEBA]/35 dark:bg-white/10 dark:text-[#E0CEBA] animate-pulse">
              <Volume2 className="h-3 w-3" />
              <span>{t("তিলাওয়াত চলছে", "Reciting")}</span>
            </span>
          )}
        </div>

        {isAdmin && (
          <Link
            to={`/admin?tab=quran&surah=${ayah.surah_number}&ayah=${ayah.ayah_number}`}
            className="btn-logo-outline inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium"
          >
            <Edit3 className="h-3 w-3" />
            <span>Edit</span>
          </Link>
        )}
      </div>

      {/* Compact Two-Sided Action Icon Toolbar (Play, Bookmark, Cache | Copy, Share, Embed, Note) */}
      <div className="flex items-center justify-between gap-2 pb-3.5 mb-3.5 border-b border-[var(--border-soft)]/70">
        <div className="flex items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={() => onTogglePlayAyah(ayah.ayah_number)}
            data-testid={`play-ayah-${ayah.ayah_number}`}
            title={
              isActivelyReciting
                ? t("তিলাওয়াত পজ করুন", "Pause Ayah")
                : isPlayingThis
                  ? t("পুনরায় শুনুন", "Resume Ayah")
                  : t("এই আয়াত থেকে শুনুন", "Play recitation from this Ayah")
            }
            aria-label={isActivelyReciting ? t("পজ", "Pause") : t("শুনুন", "Play")}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors cursor-pointer ${
              isPlayingThis
                ? "btn-logo"
                : "border-transparent text-emerald-900 hover:bg-emerald-700/10 dark:text-[#E0CEBA] dark:hover:bg-white/10"
            }`}
          >
            {isBufferingThis ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isActivelyReciting ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="h-4 w-4 fill-current" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onToggleBookmark(ayah)}
            title={isBookmarked ? t("বুকমার্ক সরান", "Remove bookmark") : t("বুকমার্ক করুন", "Bookmark Ayah")}
            aria-label={isBookmarked ? t("বুকমার্ক সরান", "Remove bookmark") : t("বুকমার্ক করুন", "Bookmark Ayah")}
            data-testid={`bookmark-ayah-${ayah.ayah_number}`}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors cursor-pointer ${
              isBookmarked
                ? "border-amber-500/45 bg-amber-500/15 text-amber-800 dark:border-white/45 dark:bg-white/15 dark:text-[#E0CEBA]"
                : "border-transparent text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10"
            }`}
          >
            <Bookmark className={`h-4 w-4 ${isBookmarked ? "fill-current" : ""}`} />
          </button>

          <button
            type="button"
            onClick={() => onToggleCacheAyahAudio(ayah)}
            title={
              isAudioCached
                ? t("অফলাইন অডিও সংরক্ষিত আছে (সরাতে ক্লিক করুন)", "Offline audio cached (click to remove)")
                : t("অফলাইনের জন্য অডিও ক্যাশ করুন", "Cache audio for offline playback")
            }
            aria-label={t("অডিও ক্যাশ", "Cache Ayah Audio")}
            data-testid={`cache-ayah-${ayah.ayah_number}`}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors cursor-pointer ${
              isAudioCached
                ? "border-emerald-600/35 bg-emerald-500/15 text-emerald-700 dark:border-[#E0CEBA]/40 dark:bg-white/15 dark:text-[#E0CEBA]"
                : "border-transparent text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10"
            }`}
          >
            {isAudioCached ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : (
              <Download className="h-4 w-4" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={() => onCopyAyah(ayah)}
            title={t("আয়াত সম্পূর্ণ কপি করুন", "Copy Ayah text and translations")}
            aria-label={t("কপি করুন", "Copy Ayah")}
            data-testid={`copy-ayah-${ayah.ayah_number}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-black/5 hover:text-[var(--text-primary)] dark:hover:bg-white/10 cursor-pointer"
          >
            {isCopied ? (
              <Check className="h-4 w-4 text-emerald-600 dark:text-[#E0CEBA]" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onOpenShareAyah(ayah)}
            title={t("আয়াত শেয়ার করুন", "Share this Ayah")}
            aria-label={t("শেয়ার", "Share Ayah")}
            data-testid={`share-ayah-${ayah.ayah_number}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-black/5 hover:text-[var(--text-primary)] dark:hover:bg-white/10 cursor-pointer"
          >
            <Share2 className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onOpenEmbedAyah(ayah)}
            title={t("আয়াত এম্বেড উইজেট কোড", "Embed Ayah Widget")}
            aria-label={t("এম্বেড কোড", "Embed Ayah")}
            data-testid={`embed-ayah-${ayah.ayah_number}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-black/5 hover:text-[var(--text-primary)] dark:hover:bg-white/10 cursor-pointer"
          >
            <Code2 className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onOpenNoteAyah(ayah)}
            title={t("ব্যক্তিগত নোট যুক্ত করুন", "Add personal note")}
            aria-label={t("ব্যক্তিগত নোট", "Personal note")}
            data-testid={`note-ayah-${ayah.ayah_number}`}
            className={`relative inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors cursor-pointer ${
              personalNote
                ? "bg-amber-500/15 text-amber-800 dark:bg-white/15 dark:text-[#E0CEBA]"
                : "text-[var(--text-secondary)] hover:bg-black/5 hover:text-[var(--text-primary)] dark:hover:bg-white/10"
            }`}
          >
            <StickyNote className="h-4 w-4" />
            {personalNote && (
              <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-amber-600 dark:bg-[#E0CEBA]" />
            )}
          </button>
        </div>
      </div>

      {/* 1. Full Continuous Arabic Ayah */}
      {showArabicText && (
        <div className="mb-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/55 p-3.5 sm:p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900 dark:text-[#E0CEBA]">
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="font-bengali">{t("আরবি পাঠ (পূর্ণ আয়াত)", "Arabic Text (Full Ayah)")}</span>
            </div>
            {renderCollapsePill("arabic", arabicCollapsed)}
          </div>

          {arabicCollapsed ? (
            <p className="font-bengali text-xs italic text-[var(--text-secondary)]">
              {t("(গুটিয়ে রাখা হয়েছে)", "(Collapsed)")}
            </p>
          ) : (
            <p
              data-testid={`full-arabic-ayah-${ayah.ayah_number}`}
              className="font-arabic text-right leading-[2.25] text-[var(--text-primary)] py-1"
              style={{ fontSize: `${arabicFontPx}px` }}
              lang="ar"
              dir="rtl"
            >
              {arabicTokens.map((tok, idx) => {
                const pos = tok.wordPos;
                const isTokenActive = isPlayingThis && pos !== null && activeWordPos === pos;
                return pos !== null ? (
                  <span
                    key={idx}
                    role="button"
                    tabIndex={0}
                    onClick={() => onOpenWordExplorer(ayah, pos, tok.text)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onOpenWordExplorer(ayah, pos, tok.text);
                      }
                    }}
                    title={t(
                      "শব্দ ও রুট বিশ্লেষণ দেখতে ক্লিক করুন",
                      "Click to view word & root occurrences"
                    )}
                    className={`cursor-pointer transition-colors ${
                      isTokenActive
                        ? "rounded-md bg-blue-600/12 px-1 text-blue-700 dark:bg-sky-400/20 dark:text-sky-300"
                        : "hover:text-emerald-700 dark:hover:text-[#E0CEBA]"
                    }`}
                  >
                    {tok.text}{" "}
                  </span>
                ) : (
                  <span key={idx}>{tok.text} </span>
                );
              })}
              <span className="inline-block text-amber-700 dark:text-[#E0CEBA] text-[0.75em]">
                ﴿{toArabicIndicDigits(ayah.ayah_number)}﴾
              </span>
            </p>
          )}
        </div>
      )}

      {/* 2. Transliteration, 3. Ayah Translations, 4. Word-by-Word, 5. Personal Note & Tafsirs */}
      <div className="space-y-3">
        {(showTransliterationBn || showTransliteration) && (
          <div
            data-testid={`transliteration-block-${ayah.ayah_number}`}
            className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/55 px-4 py-3 space-y-1.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-amber-800 dark:text-[#E0CEBA]">
              <button
                type="button"
                onClick={() => onTogglePlayAyah(ayah.ayah_number)}
                className="inline-flex items-center gap-1.5 hover:underline cursor-pointer"
              >
                <Volume2 className="h-3.5 w-3.5 shrink-0" />
                <span className="font-bengali">
                  {t("উচ্চারণ (Transliteration)", "Transliteration")}
                </span>
              </button>
              {renderCollapsePill("translit", translitCollapsed)}
            </div>
            {translitCollapsed ? (
              <p className="font-bengali text-xs italic text-[var(--text-secondary)]">
                {t("(গুটিয়ে রাখা হয়েছে)", "(Collapsed)")}
              </p>
            ) : lang === "en" ? (
              ayah.transliteration ? (
                <p
                  className="font-medium italic text-[var(--text-primary)]"
                  style={{ fontSize: `${translitBnPx}px` }}
                >
                  {ayah.transliteration}
                </p>
              ) : (
                showTransliterationBn &&
                ayah.transliteration_bn && (
                  <p
                    className="font-bengali text-[var(--text-secondary)]"
                    style={{ fontSize: `${translitEnPx}px` }}
                  >
                    {ayah.transliteration_bn}
                  </p>
                )
              )
            ) : (
              <>
                {showTransliterationBn && ayah.transliteration_bn && (
                  <p
                    className="font-bengali font-medium text-[var(--text-primary)]"
                    style={{ fontSize: `${translitBnPx}px` }}
                  >
                    {ayah.transliteration_bn}
                  </p>
                )}
                {showTransliteration && ayah.transliteration && (
                  <p
                    className="italic text-[var(--text-secondary)]"
                    style={{ fontSize: `${translitEnPx}px` }}
                  >
                    {ayah.transliteration}
                  </p>
                )}
              </>
            )}
          </div>
        )}

        {/* 3. Interactive Word-by-Word Breakdown (After Full Arabic & Transliteration) */}
        {showWordByWord && hasWords && (
          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/55 p-2 sm:p-4">
            <div className="mb-2.5 sm:mb-3 flex flex-wrap items-center justify-between gap-2 px-1 sm:px-0">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900 dark:text-[#E0CEBA]">
                <BookOpen className="h-3.5 w-3.5 shrink-0" />
                <span className="font-bengali">{t("শব্দে শব্দে অনুবাদ", "Word-by-Word")}</span>
              </div>
              {renderCollapsePill("wbw", wbwCollapsed)}
            </div>

            {wbwCollapsed ? (
              <p className="font-bengali text-xs italic text-[var(--text-secondary)]">
                {t("(গুটিয়ে রাখা হয়েছে)", "(Collapsed)")}
              </p>
            ) : (
              <div
                data-testid={`wbw-grid-${ayah.ayah_number}`}
                className="flex flex-wrap gap-1.5 sm:gap-2.5 justify-start"
                dir="rtl"
              >
                {ayah.words!.map((word) => {
                  const isActiveWord = isPlayingThis && activeWordPos === word.word_position;
                  const wordKey = `${ayah.surah_number}:${ayah.ayah_number}:${word.word_position}`;
                  const canonicalWordAudio = buildWordAudioUrl(
                    ayah.surah_number,
                    ayah.ayah_number,
                    word.word_position
                  );
                  const isSpeakingThisWord = playingWordPos === word.word_position;
                  return (
                    <div
                      key={`${ayah.verse_key}-w-${word.word_position}`}
                      role="button"
                      tabIndex={0}
                      onPointerEnter={() => prefetchWordAudio(canonicalWordAudio)}
                      onPointerDown={() => prefetchWordAudio(canonicalWordAudio)}
                      onClick={() => onOpenWordExplorer(ayah, word.word_position, word.arabic_word)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onOpenWordExplorer(ayah, word.word_position, word.arabic_word);
                        }
                      }}
                      data-testid={`wbw-word-${ayah.ayah_number}-${word.word_position}`}
                      data-active-word={isActiveWord ? "true" : undefined}
                      title={t(
                        "এই শব্দ ও এর রুট কুরআনের কোন কোন আয়াতে আছে দেখুন",
                        "Click to find all Quran Ayahs containing this word & its root"
                      )}
                      className={`group relative flex w-auto min-w-[66px] max-w-[172px] grow sm:grow-0 sm:min-w-[116px] sm:max-w-[180px] flex-col items-center justify-center rounded-xl sm:rounded-2xl border px-2 pt-5 pb-2 sm:px-3 sm:pt-7 sm:pb-3 text-center transition-all duration-200 cursor-pointer ${
                        isActiveWord
                          ? "quran-word-active"
                          : "border-[var(--border-soft)] bg-[var(--bg-surface)] hover:border-emerald-600/50 dark:hover:border-white/45 hover:shadow-sm"
                      }`}
                      dir="ltr"
                    >
                      {(canonicalWordAudio || word.audio_url) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onPlayWordAudio(canonicalWordAudio, word.audio_url, wordKey);
                          }}
                          title={t("শব্দের উচ্চারণ শুনুন", "Play word audio")}
                          aria-label={t("শব্দের উচ্চারণ শুনুন", "Play word audio")}
                          data-testid={`wbw-speaker-${ayah.ayah_number}-${word.word_position}`}
                          className={`absolute top-1 right-1 sm:top-1.5 sm:right-1.5 rounded-full p-0.5 sm:p-1 transition-colors cursor-pointer ${
                            isSpeakingThisWord
                              ? "bg-blue-600/15 text-blue-700 dark:bg-sky-400/20 dark:text-sky-300 animate-pulse"
                              : "text-emerald-700/75 hover:bg-emerald-700/12 hover:text-emerald-800 dark:text-[#E0CEBA]/75 dark:hover:bg-white/15 dark:hover:text-[#E0CEBA]"
                          }`}
                        >
                          <Volume2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                        </button>
                      )}

                      <span
                        className={`quran-word-arabic font-arabic leading-[1.7] pb-0.5 ${
                          isActiveWord
                            ? "text-blue-700 dark:text-sky-300"
                            : "text-[var(--text-primary)] group-hover:text-emerald-700 dark:group-hover:text-[#E0CEBA]"
                        }`}
                        style={{ fontSize: `${wbwArabicPx}px` }}
                        lang="ar"
                        dir="rtl"
                      >
                        {word.arabic_word}
                      </span>

                      {(showTransliterationBn || showTransliteration) && (
                        <div className="mt-1 space-y-0.5">
                          {lang === "en" ? (
                            word.transliteration ? (
                              <div
                                className="font-semibold italic text-amber-700 dark:text-[#E0CEBA]"
                                style={{ fontSize: `${wbwTranslitPrimaryPx}px` }}
                              >
                                {word.transliteration}
                              </div>
                            ) : (
                              showTransliterationBn &&
                              word.transliteration_bn && (
                                <div
                                  className="font-bengali text-[var(--text-secondary)]"
                                  style={{ fontSize: `${wbwTranslitSubPx}px` }}
                                >
                                  {word.transliteration_bn}
                                </div>
                              )
                            )
                          ) : (
                            <>
                              {showTransliterationBn && word.transliteration_bn && (
                                <div
                                  className="font-bengali font-semibold text-amber-700 dark:text-[#E0CEBA]"
                                  style={{ fontSize: `${wbwTranslitPrimaryPx}px` }}
                                >
                                  {word.transliteration_bn}
                                </div>
                              )}
                              {showTransliteration && word.transliteration && (
                                <div
                                  className="italic text-[var(--text-secondary)]"
                                  style={{ fontSize: `${wbwTranslitSubPx}px` }}
                                >
                                  {word.transliteration}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )}

                      {lang === "en" ? (
                        word.meaning_en ? (
                          <div
                            className="mt-1 font-medium text-[var(--text-primary)]"
                            style={{ fontSize: `${wbwMeaningPrimaryPx}px` }}
                          >
                            {word.meaning_en}
                          </div>
                        ) : (
                          word.meaning_bn && (
                            <div
                              className="mt-1 font-medium text-[var(--text-primary)]"
                              style={{ fontSize: `${wbwMeaningPrimaryPx}px` }}
                            >
                              {instantTranslateBnToEnCached(word.meaning_bn)}
                            </div>
                          )
                        )
                      ) : (
                        <>
                          {showWordMeaningBn && word.meaning_bn && (
                            <div
                              className="mt-1 font-bengali font-medium text-[var(--text-primary)]"
                              style={{ fontSize: `${wbwMeaningPrimaryPx}px` }}
                            >
                              {word.meaning_bn}
                            </div>
                          )}
                          {showWordMeaningEn && word.meaning_en && (
                            <div
                              className="mt-0.5 text-[var(--text-secondary)]"
                              style={{ fontSize: `${wbwMeaningSubPx}px` }}
                            >
                              {word.meaning_en}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}

                {/* End-of-Ayah Ornamental Medallion */}
                <div
                  className="flex flex-col items-center justify-center px-2 py-1.5 sm:px-3 sm:py-2 text-center select-none"
                  dir="ltr"
                >
                  <button
                    type="button"
                    onClick={() => onTogglePlayAyah(ayah.ayah_number)}
                    title={t("আয়াত শুনুন", "Play Ayah")}
                    className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border border-emerald-700/30 bg-emerald-700/10 font-arabic text-xs sm:text-sm font-bold text-emerald-900 hover:bg-emerald-700/20 dark:border-[#E0CEBA]/35 dark:bg-white/10 dark:text-[#E0CEBA] cursor-pointer"
                  >
                    ﴿{toArabicIndicDigits(ayah.ayah_number)}﴾
                  </button>
                  <span className="mt-1 font-bengali text-[10px] sm:text-[11px] font-medium text-[var(--text-secondary)]">
                    {t("আয়াত", "Ayah")} {localizeDigits(ayah.ayah_number, lang)}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 4. Full Ayah Translations */}
        {(showBengaliTranslation || showEnglishTranslation) && (
          <div data-testid={`translations-block-${ayah.ayah_number}`} className="space-y-2.5">
            {lang === "en" ? (
              <>
                {enBlock}
                {bnBlock}
              </>
            ) : (
              <>
                {bnBlock}
                {enBlock}
              </>
            )}
          </div>
        )}

        {personalNote && (
          <div className="rounded-2xl border border-amber-500/35 bg-amber-500/[0.06] px-4 py-2.5 flex items-start justify-between gap-2 dark:border-[#E0CEBA]/30 dark:bg-white/[0.04]">
            <div className="space-y-0.5 text-xs">
              <div className="font-bengali font-semibold text-amber-800 dark:text-[#E0CEBA] inline-flex items-center gap-1">
                <StickyNote className="h-3.5 w-3.5" />
                <span>{t("ব্যক্তিগত নোট:", "Personal Note:")}</span>
              </div>
              <p className="font-bengali text-[var(--text-primary)] whitespace-pre-line">
                {personalNote}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenNoteAyah(ayah)}
              className="shrink-0 text-[11px] font-semibold text-emerald-700 hover:underline dark:text-[#E0CEBA] cursor-pointer"
            >
              {t("সম্পাদনা", "Edit")}
            </button>
          </div>
        )}

        {showTafsir && (showAmilusTafsir || showIbnKathir || showJalalayn) && (
          <div
            data-testid={`tafsir-section-${ayah.ayah_number}`}
            className="space-y-2.5 pt-2 border-t border-[var(--border-soft)]/70"
          >
            {/* 1. আমিলুস সালিহাত তাফসীর */}
            {showAmilusTafsir && (
              <div
                data-testid={`tafsir-row-amilus-${ayah.ayah_number}`}
                className="rounded-2xl border border-emerald-700/20 bg-emerald-700/[0.04] px-4 py-3 dark:border-[#E0CEBA]/30 dark:bg-white/[0.04]"
              >
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-emerald-800 dark:text-[#E0CEBA]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bengali">
                      {t("তাফসীর — আমিলুস সালিহাত", "Tafsir — Amilus Salihat")}
                    </span>
                    <span className="rounded-full border border-emerald-700/25 px-2 py-0.5 text-[10px] font-medium dark:border-[#E0CEBA]/30">
                      {t("সম্পাদনাযোগ্য", "Editorial")}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isAdmin && !isEditingTafsir && (
                      <button
                        type="button"
                        data-testid={`edit-amilus-tafsir-${ayah.ayah_number}`}
                        onClick={() => onStartEditTafsir(ayah)}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-700/30 px-2 py-0.5 text-[11px] hover:bg-emerald-700/10 dark:border-[#E0CEBA]/35 dark:hover:bg-white/10 cursor-pointer"
                      >
                        <Edit3 className="h-3 w-3" />
                        <span>{t("সম্পাদনা করুন", "Edit")}</span>
                      </button>
                    )}
                    {renderCollapsePill("tafsir", tafsirCollapsed)}
                  </div>
                </div>

                {tafsirCollapsed && !isEditingTafsir ? (
                  <p className="font-bengali text-xs italic text-[var(--text-secondary)]">
                    {t("(গুটিয়ে রাখা হয়েছে)", "(Collapsed)")}
                  </p>
                ) : isEditingTafsir ? (
                  <div className="space-y-2.5 pt-1">
                    <textarea
                      rows={3}
                      value={editingTafsirBn}
                      onChange={(e) => onChangeEditingTafsirBn(e.target.value)}
                      placeholder={t(
                        "বাংলায় আমিলুস সালিহাত তাফসীর লিখুন...",
                        "Enter Amilus Salihat Tafsir in Bengali..."
                      )}
                      className="font-bengali w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
                    />
                    <textarea
                      rows={3}
                      value={editingTafsirEn}
                      onChange={(e) => onChangeEditingTafsirEn(e.target.value)}
                      placeholder="Enter Amilus Salihat Tafsir in English..."
                      className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
                    />
                    {inlineTafsirError && (
                      <p className="text-xs text-red-600 dark:text-red-400">{inlineTafsirError}</p>
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={savingInlineTafsir}
                        onClick={() => onSaveInlineAmilusTafsir(ayah)}
                        className="btn-logo inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {savingInlineTafsir && <Loader2 className="h-3 w-3 animate-spin" />}
                        <span>{t("সংরক্ষণ করুন", "Save to D1")}</span>
                      </button>
                      <button
                        type="button"
                        disabled={savingInlineTafsir}
                        onClick={onCancelEditTafsir}
                        className="rounded-lg border border-[var(--border-soft)] px-3 py-1.5 text-xs text-[var(--text-secondary)] cursor-pointer"
                      >
                        {t("বাতিল", "Cancel")}
                      </button>
                    </div>
                  </div>
                ) : ayah.tafsir_note_bn || ayah.tafsir_note_en ? (
                  <div
                    className="space-y-1.5 text-[var(--text-secondary)] leading-relaxed whitespace-pre-line"
                    style={{ fontSize: `${tafsirFontPx}px` }}
                  >
                    {lang === "en" ? (
                      <p>
                        {ayah.tafsir_note_en ||
                          instantTranslateBnToEnCached(ayah.tafsir_note_bn || "")}
                      </p>
                    ) : (
                      <>
                        {ayah.tafsir_note_bn && (
                          <p className="font-bengali">{ayah.tafsir_note_bn}</p>
                        )}
                        {ayah.tafsir_note_en && <p>{ayah.tafsir_note_en}</p>}
                      </>
                    )}
                  </div>
                ) : (
                  <p
                    className="font-bengali italic text-[var(--text-secondary)]/85"
                    style={{ fontSize: `${Math.max(12, tafsirFontPx - 1)}px` }}
                  >
                    {t(
                      "এই আয়াতের আমিলুস সালিহাত তাফসীর পর্যায়ক্রমে যুক্ত করা হচ্ছে...",
                      "Amilus Salihat Tafsir for this Ayah is being added progressively..."
                    )}
                  </p>
                )}
              </div>
            )}

            {/* 2. তাফসীর ইবনে কাসীর */}
            {showIbnKathir && (
              <div
                data-testid={`tafsir-row-ibn-kathir-${ayah.ayah_number}`}
                className="rounded-2xl border border-amber-700/20 bg-amber-500/[0.04] px-4 py-3 dark:border-white/15 dark:bg-white/[0.03]"
              >
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-amber-800 dark:text-[#E0CEBA]">
                  <span className="font-bengali">
                    {activeIkIsEnglish
                      ? "Tafsir — Ibn Kathir (Hafiz Ibn Kathir)"
                      : "তাফসীর — ইবনে কাসীর (তাওহীদ পাবলিকেশন)"}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {ikBn && ikEn && lang === "bn" && (
                      <button
                        type="button"
                        onClick={onToggleIbnKathirLang}
                        className="rounded-full border border-amber-700/25 px-2 py-0.5 text-[10px] font-medium hover:bg-amber-700/10 dark:border-white/25 cursor-pointer"
                      >
                        {ibnKathirForceEn ? "বাংলা দেখুন" : "English"}
                      </button>
                    )}
                    {renderCollapsePill("tafsir", tafsirCollapsed)}
                  </div>
                </div>
                {tafsirCollapsed ? (
                  <p className="font-bengali text-xs italic text-[var(--text-secondary)]">
                    {t("(গুটিয়ে রাখা হয়েছে)", "(Collapsed)")}
                  </p>
                ) : activeIkText ? (
                  renderExpandableBody(
                    activeIkText,
                    `${ayah.verse_key}:ik:${activeIkIsEnglish ? "en" : "bn"}`,
                    activeIkIsEnglish,
                    isIkExpanded
                  )
                ) : (
                  <p className="text-xs italic text-[var(--text-secondary)]">
                    {tafsirLoading
                      ? t("তাফসীর লোড হচ্ছে...", "Loading tafsir...")
                      : t(
                          "এই আয়াতের তাফসীর পাওয়া যায়নি।",
                          "Tafsir unavailable for this Ayah."
                        )}
                  </p>
                )}
              </div>
            )}

            {/* 3. তাফসীর আল-জালালাইন */}
            {showJalalayn && (
              <div
                data-testid={`tafsir-row-jalalayn-${ayah.ayah_number}`}
                className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/40 px-4 py-3"
              >
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <span className="font-bengali">
                    {lang === "en"
                      ? "Tafsir — Al-Jalalayn (Al-Mahalli & Al-Suyuti)"
                      : "তাফসীর — আল-জালালাইন (Al-Mahalli & Al-Suyuti — English)"}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {jalAr && (
                      <button
                        type="button"
                        onClick={onToggleJalalaynArabic}
                        className="rounded-full border border-[var(--border-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        {jalalaynShowArabic
                          ? t("আরবি লুকান", "Hide Arabic")
                          : t("মূল আরবি দেখুন", "Show Arabic")}
                      </button>
                    )}
                    {renderCollapsePill("tafsir", tafsirCollapsed)}
                  </div>
                </div>
                {tafsirCollapsed ? (
                  <p className="font-bengali text-xs italic text-[var(--text-secondary)]">
                    {t("(গুটিয়ে রাখা হয়েছে)", "(Collapsed)")}
                  </p>
                ) : (
                  <>
                    {jalalaynShowArabic && jalAr && (
                      <p
                        className="font-arabic mb-2 border-b border-[var(--border-soft)]/70 pb-2 text-right leading-[2] text-[var(--text-primary)]"
                        style={{ fontSize: `${tafsirArabicPx}px` }}
                        lang="ar"
                        dir="rtl"
                      >
                        {jalAr}
                      </p>
                    )}
                    {jalEn ? (
                      renderExpandableBody(jalEn, `${ayah.verse_key}:jal:en`, true, isJalExpanded)
                    ) : jalAr ? (
                      <p
                        className="font-arabic text-right leading-[2] text-[var(--text-secondary)]"
                        style={{ fontSize: `${tafsirArabicPx}px` }}
                        lang="ar"
                        dir="rtl"
                      >
                        {jalAr}
                      </p>
                    ) : (
                      <p className="text-xs italic text-[var(--text-secondary)]">
                        {tafsirLoading
                          ? t("তাফসীর লোড হচ্ছে...", "Loading tafsir...")
                          : t(
                              "এই আয়াতের তাফসীর পাওয়া যায়নি।",
                              "Tafsir unavailable for this Ayah."
                            )}
                      </p>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

export const SurahAyahCard = memo(SurahAyahCardInner);
