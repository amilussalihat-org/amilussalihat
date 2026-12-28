import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Minus,
  Music,
  Play,
  Plus,
  Share2,
  StickyNote,
  X,
} from "lucide-react";
import type { Ayah, AyahTranslation, Surah } from "../../shared/types";
import { QURAN_RECITERS } from "../../shared/reciters";
import { localizeDigits } from "../lib/translate-runtime";
import {
  buildAyahAudioUrls,
  cacheAudioUrl,
  getCachedAudioResponse,
} from "../lib/quran-audio";

export async function copyTextWithFallback(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }
  if (typeof document === "undefined") return false;
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

const QDC_SURAH_MP3_SLUG: Record<string, string> = {
  Alafasy_128kbps: "mishari_al_afasy/murattal",
  Husary_128kbps: "khalil_al_husary/murattal",
  Abdul_Basit_Murattal_192kbps: "abdul_baset/murattal",
};

interface SurahShareModalProps {
  open: boolean;
  onClose: () => void;
  surah: Surah | null;
  ayahs: Ayah[];
  initialAyah: number;
  lang: "bn" | "en";
  t: (bn: string, en: string) => string;
  getTranslationsForAyah: (ayah: Ayah) => { bn: AyahTranslation[]; en: AyahTranslation[] };
  onCopied?: (msg: string) => void;
}

export function SurahShareModal({
  open,
  onClose,
  surah,
  ayahs,
  initialAyah,
  lang,
  t,
  getTranslationsForAyah,
  onCopied,
}: SurahShareModalProps) {
  const maxAyah = Math.max(1, surah?.ayah_count ?? ayahs.length ?? 1);
  const [fromAyah, setFromAyah] = useState(initialAyah);
  const [toAyah, setToAyah] = useState(initialAyah);
  const [includeArabic, setIncludeArabic] = useState(true);
  const [includeTranslit, setIncludeTranslit] = useState(false);
  const [includeBn, setIncludeBn] = useState(true);
  const [includeEn, setIncludeEn] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (!open) return;
    const clamped = Math.min(maxAyah, Math.max(1, initialAyah || 1));
    setFromAyah(clamped);
    setToAyah(clamped);
    setCopiedText(false);
    setCopiedLink(false);
  }, [open, initialAyah, maxAyah]);

  const safeFrom = Math.min(Math.max(1, fromAyah), maxAyah);
  const safeTo = Math.min(Math.max(safeFrom, toAyah), maxAyah);

  const shareUrl = useMemo(() => {
    const sNum = surah?.surah_number ?? 1;
    const origin =
      typeof window !== "undefined" ? window.location.origin : "https://www.amilussalihat.org";
    return `${origin}/surah/${sNum}?ayah=${safeFrom}`;
  }, [surah?.surah_number, safeFrom]);

  const compiledText = useMemo(() => {
    const selected = ayahs.filter(
      (a) => a.ayah_number >= safeFrom && a.ayah_number <= safeTo
    );
    const title = surah
      ? lang === "en"
        ? `Surah ${surah.name_simple} (${surah.surah_number}:${safeFrom}${safeTo > safeFrom ? `-${safeTo}` : ""})`
        : `সূরা ${surah.name_bengali} (${localizeDigits(surah.surah_number, "bn")}:${localizeDigits(safeFrom, "bn")}${safeTo > safeFrom ? `–${localizeDigits(safeTo, "bn")}` : ""})`
      : "";

    const body = selected
      .map((a) => {
        const parts: string[] = [];
        if (selected.length > 1) {
          parts.push(`[${localizeDigits(a.surah_number, lang)}:${localizeDigits(a.ayah_number, lang)}]`);
        }
        if (includeArabic) parts.push(a.arabic_text);
        if (includeTranslit && (a.transliteration_bn || a.transliteration)) {
          parts.push(
            lang === "en"
              ? a.transliteration || a.transliteration_bn
              : a.transliteration_bn || a.transliteration
          );
        }
        const { bn, en } = getTranslationsForAyah(a);
        if (includeBn && bn.length > 0) {
          parts.push(
            bn
              .map((tr) => (bn.length > 1 ? `(${tr.name_bn}) ${tr.translation_text}` : tr.translation_text))
              .join("\n")
          );
        }
        if (includeEn && en.length > 0) {
          parts.push(
            en
              .map((tr) => (en.length > 1 ? `(${tr.name_en}) ${tr.translation_text}` : tr.translation_text))
              .join("\n")
          );
        }
        return parts.join("\n");
      })
      .filter(Boolean)
      .join("\n\n");

    return [title, body, `— আমিলুস সালিহাত (Amilus Salihat)\n${shareUrl}`]
      .filter(Boolean)
      .join("\n\n");
  }, [
    ayahs,
    getTranslationsForAyah,
    includeArabic,
    includeBn,
    includeEn,
    includeTranslit,
    lang,
    safeFrom,
    safeTo,
    shareUrl,
    surah,
  ]);

  if (!open) return null;

  const copyShareText = async () => {
    const ok = await copyTextWithFallback(compiledText);
    if (ok) {
      setCopiedText(true);
      onCopied?.(t("আয়াত শেয়ার টেক্সট কপি হয়েছে ✓", "Share text copied ✓"));
      window.setTimeout(() => setCopiedText(false), 1800);
    }
  };

  const copyShareUrl = async () => {
    const ok = await copyTextWithFallback(shareUrl);
    if (ok) {
      setCopiedLink(true);
      onCopied?.(t("আয়াতের লিংক কপি হয়েছে ✓", "Ayah link copied ✓"));
      window.setTimeout(() => setCopiedLink(false), 1800);
    }
  };

  const triggerNativeShare = async () => {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: surah ? `${surah.name_bengali} (${safeFrom})` : "Amilus Salihat",
          text: compiledText,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    await copyShareText();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-4 backdrop-blur-xs"
      onClick={onClose}
      data-testid="surah-share-modal"
    >
      <div
        className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-3">
          <div className="flex items-center gap-2">
            <Share2 className="h-4 w-4 text-emerald-700 dark:text-[#E0CEBA]" />
            <h3 className="font-bengali text-base font-bold text-[var(--text-primary)]">
              {t("আয়াত বা সূরা শেয়ার করুন", "Share Ayah or Range")}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("বন্ধ করুন", "Close")}
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Range Selectors */}
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="space-y-1">
            <label className="font-bengali block font-semibold text-[var(--text-secondary)]">
              {t("শুরুর আয়াত (From)", "From Ayah")}
            </label>
            <div className="flex items-center gap-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2 py-1">
              <button
                type="button"
                onClick={() => setFromAyah((v) => Math.max(1, v - 1))}
                className="rounded-lg p-1 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <input
                type="number"
                min={1}
                max={maxAyah}
                value={safeFrom}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(maxAyah, Number.parseInt(e.target.value, 10) || 1));
                  setFromAyah(val);
                  if (toAyah < val) setToAyah(val);
                }}
                className="w-full bg-transparent text-center font-bold focus:outline-none"
              />
              <button
                type="button"
                onClick={() =>
                  setFromAyah((v) => {
                    const next = Math.min(maxAyah, v + 1);
                    if (toAyah < next) setToAyah(next);
                    return next;
                  })
                }
                className="rounded-lg p-1 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label className="font-bengali block font-semibold text-[var(--text-secondary)]">
              {t("শেষ আয়াত (To)", "To Ayah")}
            </label>
            <div className="flex items-center gap-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2 py-1">
              <button
                type="button"
                onClick={() => setToAyah((v) => Math.max(safeFrom, v - 1))}
                className="rounded-lg p-1 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <input
                type="number"
                min={safeFrom}
                max={maxAyah}
                value={safeTo}
                onChange={(e) => {
                  const val = Math.max(
                    safeFrom,
                    Math.min(maxAyah, Number.parseInt(e.target.value, 10) || safeFrom)
                  );
                  setToAyah(val);
                }}
                className="w-full bg-transparent text-center font-bold focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setToAyah((v) => Math.min(maxAyah, v + 1))}
                className="rounded-lg p-1 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Quick Range Pills */}
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          {[
            { label: t(`শুধু আয়াত ${localizeDigits(safeFrom, "bn")}`, `Only Ayah ${safeFrom}`), end: safeFrom },
            { label: `+${localizeDigits(3, lang)} ${t("আয়াত", "Ayahs")}`, end: Math.min(maxAyah, safeFrom + 2) },
            { label: `+${localizeDigits(5, lang)} ${t("আয়াত", "Ayahs")}`, end: Math.min(maxAyah, safeFrom + 4) },
            {
              label: t(
                `পুরো সূরা (১–${localizeDigits(maxAyah, "bn")})`,
                `Full Surah (1–${maxAyah})`
              ),
              start: 1,
              end: maxAyah,
            },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                if (preset.start) setFromAyah(preset.start);
                setToAyah(preset.end);
              }}
              className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2.5 py-1 font-medium hover:border-emerald-600/50 cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Layers */}
        <div className="flex flex-wrap gap-2 text-xs">
          {[
            { checked: includeArabic, set: setIncludeArabic, label: t("আরবি পাঠ", "Arabic") },
            { checked: includeTranslit, set: setIncludeTranslit, label: t("উচ্চারণ", "Transliteration") },
            { checked: includeBn, set: setIncludeBn, label: t("আমিলুস সালিহাত (বাং)", "Amilus Salihat (BN)") },
            { checked: includeEn, set: setIncludeEn, label: t("আমিলুস সালিহাত (En)", "Amilus Salihat (EN)") },
          ].map((opt) => (
            <label
              key={opt.label}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 cursor-pointer ${
                opt.checked
                  ? "border-emerald-700/40 bg-emerald-700/10 text-emerald-900 dark:border-white/35 dark:bg-white/15 dark:text-[#E0CEBA]"
                  : "border-[var(--border-soft)] text-[var(--text-secondary)]"
              }`}
            >
              <input
                type="checkbox"
                checked={opt.checked}
                onChange={(e) => opt.set(e.target.checked)}
                className="accent-emerald-700"
              />
              <span>{opt.label}</span>
            </label>
          ))}
        </div>

        {/* Text Preview */}
        <textarea
          readOnly
          rows={6}
          value={compiledText}
          className="font-bengali w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-3 text-xs leading-relaxed text-[var(--text-primary)]"
        />

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => void copyShareUrl()}
            className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs cursor-pointer"
          >
            {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedLink ? t("লিংক কপি হয়েছে", "Link Copied") : t("লিংক কপি", "Copy Link")}</span>
          </button>
          <button
            type="button"
            onClick={() => void copyShareText()}
            className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs cursor-pointer"
          >
            {copiedText ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedText ? t("কপি হয়েছে", "Copied") : t("টেক্সট কপি", "Copy Text")}</span>
          </button>
          <button
            type="button"
            onClick={() => void triggerNativeShare()}
            className="btn-logo inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs cursor-pointer"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>{t("শেয়ার করুন", "Share")}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface AyahEmbedModalProps {
  ayah: Ayah | null;
  surah: Surah | null;
  onClose: () => void;
  t: (bn: string, en: string) => string;
  onCopied?: (msg: string) => void;
}

export function AyahEmbedModal({
  ayah,
  surah,
  onClose,
  t,
  onCopied,
}: AyahEmbedModalProps) {
  const [embedTheme, setEmbedTheme] = useState<"light" | "dark">("light");
  const [showWbw, setShowWbw] = useState(true);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    setCopiedCode(false);
  }, [ayah?.verse_key]);

  if (!ayah) return null;

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://www.amilussalihat.org";
  const embedSrc = `${origin}/surah/${ayah.surah_number}?ayah=${ayah.ayah_number}&embed=1&theme=${embedTheme}&wbw=${showWbw ? "1" : "0"}`;
  const iframeSnippet = `<iframe src="${embedSrc}" width="100%" height="360" style="border:1px solid #d7c7b0;border-radius:16px;" loading="lazy" title="আমিলুস সালিহাত — ${surah?.name_bengali ?? ""} ${ayah.verse_key}"></iframe>`;

  const copyEmbedCode = async () => {
    const ok = await copyTextWithFallback(iframeSnippet);
    if (ok) {
      setCopiedCode(true);
      onCopied?.(t("এম্বেড কোড কপি হয়েছে ✓", "Embed code copied ✓"));
      window.setTimeout(() => setCopiedCode(false), 1800);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-4 backdrop-blur-xs"
      onClick={onClose}
      data-testid="ayah-embed-modal"
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-3">
          <div className="flex items-center gap-2">
            <Code2 className="h-4 w-4 text-emerald-700 dark:text-[#E0CEBA]" />
            <h3 className="font-bengali text-base font-bold text-[var(--text-primary)]">
              {t(
                `আয়াত এম্বেড উইজেট (${ayah.verse_key})`,
                `Embed Ayah Widget (${ayah.verse_key})`
              )}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("বন্ধ করুন", "Close")}
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="inline-flex rounded-xl border border-[var(--border-soft)] p-0.5">
            {(["light", "dark"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setEmbedTheme(mode)}
                className={`rounded-lg px-3 py-1 font-semibold cursor-pointer ${
                  embedTheme === mode ? "btn-logo" : "text-[var(--text-secondary)]"
                }`}
              >
                {mode === "light" ? t("সেপিয়া / লাইট", "Light / Cream") : t("ডার্ক", "Dark")}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-1.5 font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={showWbw}
              onChange={(e) => setShowWbw(e.target.checked)}
              className="accent-emerald-700"
            />
            <span>{t("শব্দে শব্দে অর্থ", "Word-by-Word")}</span>
          </label>
        </div>

        <div
          className={`rounded-xl border p-4 space-y-2 ${
            embedTheme === "dark"
              ? "border-[#E0CEBA]/25 bg-[#26292E] text-[#E0CEBA]"
              : "border-[var(--border-soft)] bg-[#FFF3E3] text-[#17201c]"
          }`}
        >
          <p className="font-arabic text-right text-xl leading-loose" dir="rtl" lang="ar">
            {ayah.arabic_text}
          </p>
          {ayah.translation_bn && (
            <p className="font-bengali text-xs opacity-90">{ayah.translation_bn}</p>
          )}
          <div className="text-[10px] opacity-70">
            আমিলুস সালিহাত • {surah?.name_bengali ?? ""} ({ayah.verse_key})
          </div>
        </div>

        <textarea
          readOnly
          rows={3}
          value={iframeSnippet}
          className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-2.5 text-[11px] font-mono text-[var(--text-primary)]"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <a
            href={embedSrc}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>{t("নতুন ট্যাবে দেখুন", "Preview Tab")}</span>
          </a>
          <button
            type="button"
            onClick={() => void copyEmbedCode()}
            className="btn-logo inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs cursor-pointer"
          >
            {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedCode ? t("কোড কপি হয়েছে", "Code Copied") : t("কোড কপি করুন", "Copy Code")}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface AyahNoteModalProps {
  ayah: Ayah | null;
  initialNote: string;
  onSave: (ayah: Ayah, note: string) => Promise<void>;
  onClose: () => void;
  t: (bn: string, en: string) => string;
}

export function AyahNoteModal({
  ayah,
  initialNote,
  onSave,
  onClose,
  t,
}: AyahNoteModalProps) {
  const [draft, setDraft] = useState(initialNote);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(initialNote);
  }, [ayah?.verse_key, initialNote]);

  if (!ayah) return null;

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onSave(ayah, draft.trim());
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-4 backdrop-blur-xs"
      onClick={onClose}
      data-testid="ayah-note-modal"
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-5 shadow-2xl space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-2.5">
          <div className="flex items-center gap-2">
            <StickyNote className="h-4 w-4 text-emerald-700 dark:text-[#E0CEBA]" />
            <h3 className="font-bengali text-sm font-bold text-[var(--text-primary)]">
              {t(`ব্যক্তিগত নোট — আয়াত ${ayah.verse_key}`, `Personal Note — Ayah ${ayah.verse_key}`)}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("বন্ধ করুন", "Close")}
            className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <textarea
          rows={4}
          maxLength={500}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t(
            "এই আয়াত সম্পর্কে আপনার নোট বা শিক্ষা লিখে রাখুন...",
            "Write your personal note or reflection for this Ayah..."
          )}
          className="font-bengali w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-3 text-sm text-[var(--text-primary)] focus:border-emerald-700 focus:outline-none"
        />

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="btn-logo-outline rounded-xl px-3 py-1.5 text-xs cursor-pointer"
          >
            {t("বাতিল", "Cancel")}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="btn-logo rounded-xl px-4 py-1.5 text-xs cursor-pointer disabled:opacity-50"
          >
            {saving ? t("সংরক্ষণ হচ্ছে...", "Saving...") : t("সংরক্ষণ করুন", "Save Note")}
          </button>
        </div>
      </div>
    </div>
  );
}

interface SurahMp3ModalProps {
  open: boolean;
  onClose: () => void;
  surah: Surah | null;
  surahNum: number;
  ayahsCount: number;
  activeAyahNum: number;
  reciterId: string;
  onChangeReciter: (id: string) => void;
  onStartSequentialPlay: () => void;
  lang: "bn" | "en";
  t: (bn: string, en: string) => string;
}

export function SurahMp3Modal({
  open,
  onClose,
  surah,
  surahNum,
  ayahsCount,
  activeAyahNum,
  reciterId,
  onChangeReciter,
  onStartSequentialPlay,
  lang,
  t,
}: SurahMp3ModalProps) {
  const [cachedFullSrc, setCachedFullSrc] = useState<string | null>(null);
  const [cachingFullMp3, setCachingFullMp3] = useState(false);

  const qdcPath = QDC_SURAH_MP3_SLUG[reciterId] ?? QDC_SURAH_MP3_SLUG.Alafasy_128kbps;
  const fullSurahMp3Url = `https://download.quranicaudio.com/qdc/${qdcPath}/${surahNum}.mp3`;
  const ayahMp3Url = buildAyahAudioUrls(
    surahNum,
    Math.min(Math.max(1, activeAyahNum || 1), Math.max(1, ayahsCount)),
    reciterId
  )[0];
  const sPad = String(surahNum).padStart(3, "0");

  useEffect(() => {
    if (!cachedFullSrc) return;
    return () => {
      URL.revokeObjectURL(cachedFullSrc);
    };
  }, [cachedFullSrc]);

  useEffect(() => {
    if (!open) {
      setCachedFullSrc(null);
      return;
    }
    let cancelled = false;
    setCachedFullSrc(null);
    void getCachedAudioResponse(fullSurahMp3Url).then(async (resp) => {
      if (!resp || cancelled) return;
      try {
        const blob = await resp.blob();
        if (cancelled) return;
        setCachedFullSrc(URL.createObjectURL(blob));
      } catch {
        // Ignore blob read error
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, fullSurahMp3Url]);

  if (!open) return null;

  const handleSaveFullMp3Offline = async () => {
    if (cachingFullMp3) return;
    setCachingFullMp3(true);
    try {
      const ok = await cacheAudioUrl(fullSurahMp3Url);
      if (ok) {
        const resp = await getCachedAudioResponse(fullSurahMp3Url);
        if (resp) {
          const blob = await resp.blob();
          setCachedFullSrc(URL.createObjectURL(blob));
        }
      }
    } finally {
      setCachingFullMp3(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-4 backdrop-blur-xs"
      onClick={onClose}
      data-testid="surah-mp3-modal"
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-5 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-3">
          <div className="flex items-center gap-2">
            <Music className="h-4 w-4 text-emerald-700 dark:text-[#E0CEBA]" />
            <h3 className="font-bengali text-base font-bold text-[var(--text-primary)]">
              {t(
                `সূরা MP3 তিলাওয়াত ও ডাউনলোড (${surah?.name_bengali ?? ""})`,
                `Surah MP3 Audio & Download (${surah?.name_simple ?? ""})`
              )}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("বন্ধ করুন", "Close")}
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2 text-xs">
          <label className="font-bengali block font-semibold text-[var(--text-secondary)]">
            {t("কারী নির্বাচন করুন:", "Select Reciter:")}
          </label>
          <select
            value={reciterId}
            onChange={(e) => onChangeReciter(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-medium text-[var(--text-primary)]"
          >
            {QURAN_RECITERS.map((r) => (
              <option key={r.id} value={r.id}>
                {lang === "en" ? r.nameEn : r.nameBn}
              </option>
            ))}
          </select>
        </div>

        <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/70 p-3 space-y-2">
          <div className="font-bengali text-xs font-semibold text-emerald-800 dark:text-[#E0CEBA]">
            {t(
              `পূর্ণ সূরা MP3 (${localizeDigits(ayahsCount, lang)} আয়াত)`,
              `Full Surah MP3 (${ayahsCount} Ayahs)`
            )}
          </div>
          <audio
            controls
            preload="metadata"
            src={cachedFullSrc ?? fullSurahMp3Url}
            className="w-full h-10"
          />
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleSaveFullMp3Offline()}
              disabled={cachingFullMp3 || Boolean(cachedFullSrc)}
              data-testid="cache-full-surah-mp3-btn"
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                cachedFullSrc
                  ? "border border-emerald-600/40 bg-emerald-500/15 text-emerald-800 dark:border-[#E0CEBA]/35 dark:bg-white/10 dark:text-[#E0CEBA]"
                  : "btn-logo disabled:opacity-60"
              }`}
            >
              {cachedFullSrc ? <Check className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
              <span>
                {cachingFullMp3
                  ? t("অফলাইনে সেভ হচ্ছে...", "Saving Offline...")
                  : cachedFullSrc
                    ? t("অফলাইন MP3 প্রস্তুত ✓", "Offline MP3 Ready ✓")
                    : t("অফলাইনে সেভ করুন", "Save Offline MP3")}
              </span>
            </button>
            <a
              href={fullSurahMp3Url}
              download={`surah-${sPad}.mp3`}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="download-full-surah-mp3"
              className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t("পূর্ণ সূরা MP3 ডাউনলোড", "Download Full Surah MP3")}</span>
            </a>
            {ayahMp3Url && (
              <a
                href={ayahMp3Url}
                download={`surah-${sPad}-ayah-${activeAyahNum}.mp3`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                <span>
                  {t(
                    `আয়াত ${localizeDigits(activeAyahNum, "bn")} MP3`,
                    `Ayah ${activeAyahNum} MP3`
                  )}
                </span>
              </a>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border-soft)] pt-3">
          <button
            type="button"
            onClick={() => {
              onStartSequentialPlay();
              onClose();
            }}
            className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs cursor-pointer"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>{t("শব্দে শব্দে হাইলাইটসহ শুনুন", "Play With Word Highlight")}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {t("বন্ধ করুন", "Close")}
          </button>
        </div>
      </div>
    </div>
  );
}
