import { memo, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  Loader2,
  Pause,
  Play,
  Volume2,
} from "lucide-react";
import type { Ayah, AyahTranslation, TranslationSource } from "../../shared/types";
import { toArabicIndicDigits } from "../../shared/transliteration";
import { instantTranslateBnToEn, localizeDigits } from "../lib/auto-translate";
import {
  buildWordAudioUrl,
  prefetchWordAudio,
  tokenizeArabicTextWithPositions,
} from "../lib/quran-audio";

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
  const visibleTranslations = useMemo<{ bn: AyahTranslation[]; en: AyahTranslation[] }>(() => {
    const list = ayah.translations ?? [];
    const bnList = list.filter((tr) => tr.language === "bn" && tr.translation_text.trim().length > 0);
    const enList = list.filter((tr) => tr.language === "en" && tr.translation_text.trim().length > 0);

    const bnFiltered = bnList.filter(
      (tr) => selectedBnSlugs.size === 0 || selectedBnSlugs.has(tr.source_slug)
    );
    const enFiltered = enList.filter(
      (tr) => selectedEnSlugs.size === 0 || selectedEnSlugs.has(tr.source_slug)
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
    () => (showWordByWord ? [] : tokenizeArabicTextWithPositions(ayah.arabic_text)),
    [showWordByWord, ayah.arabic_text]
  );

  const selectedBnSourcesPending =
    visibleTranslations.bn.length === 0
      ? bnSources.filter((s) => selectedBnSlugs.has(s.slug))
      : [];
  const selectedEnSourcesPending =
    visibleTranslations.en.length === 0
      ? enSources.filter((s) => selectedEnSlugs.has(s.slug))
      : [];

  const bnBlock =
    showBengaliTranslation &&
    (visibleTranslations.bn.length > 0 ? (
      <div className="space-y-2.5">
        {visibleTranslations.bn.map((tr) => (
          <div
            key={tr.source_slug}
            className="rounded-xl border border-emerald-700/15 bg-emerald-700/[0.03] px-4 py-3 dark:border-white/15 dark:bg-white/[0.03]"
          >
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-emerald-800 dark:text-[#E0CEBA]">
              <span className="font-bengali">
                {lang === "en" ? `Bengali — ${tr.name_en}` : `বাংলা অনুবাদ — ${tr.name_bn}`}
              </span>
              {(lang === "en" ? tr.author_en : tr.author_bn) && (
                <span className="font-bengali font-normal opacity-75">
                  {lang === "en" ? tr.author_en : tr.author_bn}
                </span>
              )}
            </div>
            <p
              className="font-bengali leading-relaxed text-[var(--text-primary)]"
              style={{ fontSize: `${translationBnPx}px` }}
            >
              {tr.translation_text}
            </p>
          </div>
        ))}
      </div>
    ) : selectedBnSourcesPending.length > 0 ? (
      <div className="rounded-xl border border-dashed border-emerald-700/20 bg-emerald-700/[0.02] px-4 py-2.5 dark:border-white/15 dark:bg-white/[0.02]">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-emerald-800 dark:text-[#E0CEBA]">
          <span className="font-bengali">
            {lang === "en"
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
        {visibleTranslations.en.map((tr) => (
          <div
            key={tr.source_slug}
            className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/35 px-4 py-3"
          >
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[var(--text-secondary)]">
              <span>English — {tr.name_en}</span>
              {tr.author_en && <span className="font-normal opacity-75">{tr.author_en}</span>}
            </div>
            <p
              className="leading-relaxed text-[var(--text-secondary)]"
              style={{ fontSize: `${translationEnPx}px` }}
            >
              {tr.translation_text}
            </p>
          </div>
        ))}
      </div>
    ) : selectedEnSourcesPending.length > 0 ? (
      <div className="rounded-xl border border-dashed border-[var(--border-soft)] bg-[var(--bg-subtle)]/20 px-4 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[var(--text-secondary)]">
          <span>English — {selectedEnSourcesPending.map((s) => s.name_en).join(", ")}</span>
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

  return (
    <article
      id={`ayah-${ayah.ayah_number}`}
      className={`scroll-mt-56 lg:scroll-mt-44 rounded-2xl border bg-[var(--bg-surface)] p-5 sm:p-6 transition-all ${
        isPlayingThis
          ? "border-emerald-600 ring-2 ring-emerald-600/25 dark:border-[#E0CEBA] dark:ring-[#E0CEBA]/25"
          : isHighlighted
            ? "border-emerald-600 ring-2 ring-emerald-500/20 dark:border-white/60 dark:ring-white/20"
            : "border-[var(--border-soft)]"
      }`}
    >
      {/* Ayah Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[var(--border-soft)]/70">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center rounded-lg bg-emerald-700/10 px-2.5 py-1 text-xs font-bold text-emerald-800 dark:border dark:border-white/20 dark:bg-white/10 dark:text-[#E0CEBA]">
            {ayah.verse_key}
            {lang === "bn"
              ? ` • ${localizeDigits(ayah.surah_number, "bn")}:${localizeDigits(ayah.ayah_number, "bn")}`
              : ""}
          </span>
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

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onTogglePlayAyah(ayah.ayah_number)}
            data-testid={`play-ayah-${ayah.ayah_number}`}
            title={
              isActivelyReciting
                ? t("তিলাওয়াত পজ করুন", "Pause Ayah")
                : isPlayingThis
                  ? t("পুনরায় শুনুন", "Resume Ayah")
                  : t("এই আয়াত থেকে তিলাওয়াত শুনুন", "Play recitation from this Ayah")
            }
            aria-label={isActivelyReciting ? t("পজ", "Pause") : t("শুনুন", "Play")}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold border transition-colors cursor-pointer ${
              isPlayingThis
                ? "btn-logo"
                : "border-[var(--border-soft)] text-emerald-800 hover:bg-emerald-700/8 dark:text-[#E0CEBA] dark:hover:bg-white/10"
            }`}
          >
            {isBufferingThis ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : isActivelyReciting ? (
              <Pause className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" />
            )}
            <span>
              {isBufferingThis
                ? t("লোড হচ্ছে", "Loading")
                : isActivelyReciting
                  ? t("পজ", "Pause")
                  : isPlayingThis
                    ? t("চালু করুন", "Resume")
                    : t("শুনুন", "Play")}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onToggleBookmark(ayah)}
            title={isBookmarked ? "Remove bookmark" : "Bookmark Ayah"}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs border transition-colors cursor-pointer ${
              isBookmarked
                ? "border-amber-500/50 bg-amber-500/15 text-amber-800 dark:border-white/50 dark:bg-white/15 dark:text-[#E0CEBA]"
                : "border-[var(--border-soft)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {isBookmarked ? t("সংরক্ষিত", "Saved") : t("বুকমার্ক", "Bookmark")}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onCopyAyah(ayah)}
            title="Copy Ayah text and translations"
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-soft)] px-2 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {isCopied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-[#E0CEBA]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">
              {isCopied ? t("কপি হয়েছে", "Copied") : t("কপি", "Copy")}
            </span>
          </button>

          {isAdmin && (
            <Link
              to={`/admin?tab=quran&surah=${ayah.surah_number}&ayah=${ayah.ayah_number}`}
              className="btn-logo-outline inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>Edit</span>
            </Link>
          )}
        </div>
      </div>

      {/* Main Arabic Text */}
      <div className="py-5">
        <p
          className="font-arabic text-right leading-[2.3] text-[var(--text-primary)]"
          style={{ fontSize: `${arabicFontPx}px` }}
          lang="ar"
          dir="rtl"
        >
          {!showWordByWord
            ? arabicTokens.map((tok, idx) => {
                const pos = tok.wordPos;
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
                    className="cursor-pointer transition-colors hover:text-emerald-700 dark:hover:text-[#E0CEBA]"
                  >
                    {tok.text}{" "}
                  </span>
                ) : (
                  <span key={idx}>{tok.text} </span>
                );
              })
            : `${ayah.arabic_text} `}
          <span className="inline-block text-amber-700 dark:text-[#E0CEBA] text-[0.75em]">
            ﴿{toArabicIndicDigits(ayah.ayah_number)}﴾
          </span>
        </p>
      </div>

      {/* Word-by-Word Interactive Breakdown */}
      {showWordByWord && ayah.words && ayah.words.length > 0 && (
        <div className="mb-5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/70 p-3.5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            <span>
              {t(
                "শব্দে শব্দে বিশ্লেষণ (শব্দ ও রুট দেখতে কার্ডে ক্লিক করুন • 🔊-এ উচ্চারণ)",
                "Word-by-Word (Click word for Root & Ayahs • 🔊 for audio)"
              )}
            </span>
            <span>
              {localizeDigits(ayah.words.length, lang)} {t("শব্দ", "words")}
            </span>
          </div>
          <div className="flex flex-wrap gap-2.5 justify-start" dir="rtl">
            {ayah.words.map((word) => {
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
                  className={`group flex min-w-[92px] max-w-[170px] flex-col items-center rounded-xl border px-3 py-2.5 text-center transition-colors duration-200 cursor-pointer ${
                    isActiveWord
                      ? "quran-word-active"
                      : "border-[var(--border-soft)] bg-[var(--bg-surface)] hover:border-emerald-600/50 dark:hover:border-white/45 hover:shadow-sm"
                  }`}
                  dir="ltr"
                >
                  <div className="flex items-center gap-1.5">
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
                        className={`rounded-full p-1 transition-colors cursor-pointer ${
                          isSpeakingThisWord
                            ? "bg-blue-600/15 text-blue-700 dark:bg-sky-400/20 dark:text-sky-300 animate-pulse"
                            : "text-emerald-700/75 hover:bg-emerald-700/12 hover:text-emerald-800 dark:text-[#E0CEBA]/75 dark:hover:bg-white/15 dark:hover:text-[#E0CEBA]"
                        }`}
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {(showTransliterationBn || showTransliteration) && (
                    <div className="mt-1.5 space-y-0.5">
                      {lang === "en" ? (
                        <>
                          {showTransliteration && word.transliteration && (
                            <div
                              className="font-semibold italic text-amber-700 dark:text-[#E0CEBA]"
                              style={{ fontSize: `${wbwTranslitPrimaryPx}px` }}
                            >
                              {word.transliteration}
                            </div>
                          )}
                          {showTransliterationBn && word.transliteration_bn && (
                            <div
                              className="font-bengali text-[var(--text-secondary)]"
                              style={{ fontSize: `${wbwTranslitSubPx}px` }}
                            >
                              {word.transliteration_bn}
                            </div>
                          )}
                        </>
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
                    <>
                      {showWordMeaningEn && word.meaning_en && (
                        <div
                          className="mt-1.5 font-medium text-[var(--text-primary)]"
                          style={{ fontSize: `${wbwMeaningPrimaryPx}px` }}
                        >
                          {word.meaning_en}
                        </div>
                      )}
                      {showWordMeaningBn && word.meaning_bn && (
                        <div
                          className="mt-0.5 font-bengali text-[var(--text-secondary)]"
                          style={{ fontSize: `${wbwMeaningSubPx}px` }}
                        >
                          {word.meaning_bn}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      {showWordMeaningBn && word.meaning_bn && (
                        <div
                          className="mt-1.5 font-bengali font-medium text-[var(--text-primary)]"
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
          </div>
        </div>
      )}

      {/* Full Ayah Transliteration & Translations */}
      <div className="space-y-3 pt-1">
        {(showTransliterationBn || showTransliteration) && (
          <div className="rounded-xl bg-[var(--bg-subtle)]/60 px-4 py-2.5 space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-800 dark:text-[#E0CEBA]">
              {t("উচ্চারণ (Transliteration)", "Transliteration")}
            </div>
            {lang === "en" ? (
              <>
                {showTransliteration && ayah.transliteration && (
                  <p
                    className="font-medium italic text-[var(--text-primary)]"
                    style={{ fontSize: `${translitBnPx}px` }}
                  >
                    {ayah.transliteration}
                  </p>
                )}
                {showTransliterationBn && ayah.transliteration_bn && (
                  <p
                    className="font-bengali text-[var(--text-secondary)]"
                    style={{ fontSize: `${translitEnPx}px` }}
                  >
                    {ayah.transliteration_bn}
                  </p>
                )}
              </>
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

        {showTafsir && (showAmilusTafsir || showIbnKathir || showJalalayn) && (
          <div
            data-testid={`tafsir-section-${ayah.ayah_number}`}
            className="space-y-2.5 pt-2 border-t border-[var(--border-soft)]/70"
          >
            {/* 1. আমিলুস সালিহাত তাফসীর */}
            {showAmilusTafsir && (
              <div
                data-testid={`tafsir-row-amilus-${ayah.ayah_number}`}
                className="rounded-xl border border-emerald-700/20 bg-emerald-700/[0.04] px-4 py-3 dark:border-[#E0CEBA]/30 dark:bg-white/[0.04]"
              >
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-emerald-800 dark:text-[#E0CEBA]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bengali">
                      {t("তাফসীর — আমিলুস সালিহাত", "Tafsir — Amilus Salihat")}
                    </span>
                    <span className="rounded-full border border-emerald-700/25 px-2 py-0.5 text-[10px] font-medium dark:border-[#E0CEBA]/30">
                      {t("সম্পাদনাযোগ্য", "Editorial")}
                    </span>
                  </div>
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
                </div>

                {isEditingTafsir ? (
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
                          instantTranslateBnToEn(ayah.tafsir_note_bn || "")}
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
                className="rounded-xl border border-amber-700/20 bg-amber-500/[0.04] px-4 py-3 dark:border-white/15 dark:bg-white/[0.03]"
              >
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-amber-800 dark:text-[#E0CEBA]">
                  <span className="font-bengali">
                    {activeIkIsEnglish
                      ? "Tafsir — Ibn Kathir (Hafiz Ibn Kathir)"
                      : "তাফসীর — ইবনে কাসীর (তাওহীদ পাবলিকেশন)"}
                  </span>
                  {ikBn && ikEn && lang === "bn" && (
                    <button
                      type="button"
                      onClick={onToggleIbnKathirLang}
                      className="rounded-full border border-amber-700/25 px-2 py-0.5 text-[10px] font-medium hover:bg-amber-700/10 dark:border-white/25 cursor-pointer"
                    >
                      {ibnKathirForceEn ? "বাংলা দেখুন" : "English"}
                    </button>
                  )}
                </div>
                {activeIkText ? (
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
                className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/40 px-4 py-3"
              >
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[var(--text-primary)]">
                  <span className="font-bengali">
                    {lang === "en"
                      ? "Tafsir — Al-Jalalayn (Al-Mahalli & Al-Suyuti)"
                      : "তাফসীর — আল-জালালাইন (Al-Mahalli & Al-Suyuti — English)"}
                  </span>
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
                </div>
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
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

export const SurahAyahCard = memo(SurahAyahCardInner);
