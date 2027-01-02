import { useEffect, useId, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Download, QrCode, ShieldCheck } from "lucide-react";
import type { SiteLanguage } from "../../shared/types";
import { toBengaliDigits } from "../../shared/transliteration";
import { usePageCopy } from "../context/AppContext";
import {
  buildBanglaQrDownloadPngDataUrl,
  buildBanglaQrPayload,
  renderBanglaQrDataUrl,
} from "../lib/bangla-qr";

export interface BanglaQrPaymentCardProps {
  lang: SiteLanguage;
  t: (bn: string, en: string) => string;
  fundSlug: string;
  fundTitle: string;
  amount: string;
  donorContact: string;
  transactionRef: string;
  onTransactionRefChange: (next: string) => void;
  txRequired?: boolean;
  onSelectPresetAmount?: (val: number) => void;
}

const SUPPORTED_APPS = ["bKash", "Nagad", "Rocket", "Upay", "NexusPay", "CellFin", "Bank Apps"];

export function formatInlineBdtCompact(amount: number, lang: SiteLanguage): string {
  const safe = Math.max(0, Math.round(amount));
  if (lang === "en") {
    return `BDT ${new Intl.NumberFormat("en-US").format(safe)}`;
  }
  return `৳${toBengaliDigits(new Intl.NumberFormat("en-IN").format(safe))}`;
}

export function BanglaQrPaymentCard({
  lang,
  fundSlug,
  fundTitle,
  amount,
  donorContact,
  transactionRef,
  onTransactionRefChange,
  txRequired = true,
}: BanglaQrPaymentCardProps) {
  const t = usePageCopy("donate");
  const txInputId = useId();
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [downloading, setDownloading] = useState(false);

  const parsedAmount = Number.parseInt(amount, 10);
  const hasFund = fundSlug.trim().length > 0;
  const isAmountValid = Number.isInteger(parsedAmount) && parsedAmount >= 10;
  const isContactValid = donorContact.trim().length >= 5;
  const canGenerateQr = hasFund && isAmountValid;

  const formattedAmount = useMemo(
    () => (isAmountValid ? formatInlineBdtCompact(parsedAmount, lang) : formatInlineBdtCompact(0, lang)),
    [isAmountValid, parsedAmount, lang]
  );

  const payload = useMemo(() => {
    if (!canGenerateQr) return "";
    return buildBanglaQrPayload({
      amount: parsedAmount,
      fundSlug,
    });
  }, [canGenerateQr, parsedAmount, fundSlug]);

  useEffect(() => {
    let cancelled = false;
    if (!payload) {
      setQrDataUrl("");
      return;
    }
    void renderBanglaQrDataUrl(payload)
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl("");
      });
    return () => {
      cancelled = true;
    };
  }, [payload]);

  async function handleDownloadQr() {
    if (!payload || downloading) return;
    setDownloading(true);
    try {
      const pngUrl = await buildBanglaQrDownloadPngDataUrl({
        payload,
        amountLabel: formattedAmount,
        fundTitle: fundTitle || t("আমিলুস সালিহাত অনুদান তহবিল", "Amilus Salihat Donation Fund"),
      });
      const link = document.createElement("a");
      link.href = pngUrl;
      link.download = `amilus-salihat-bangla-qr-${parsedAmount}bdt.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div
      data-testid="bangla-qr-card"
      className="animate-amilus-reveal md:col-span-12 rounded-2xl border border-[#362616]/25 bg-gradient-to-br from-[#C8B297] via-[#B8A186] to-[#AD9579] p-4 sm:p-5 shadow-md dark:border-[#E0CEBA]/30 dark:from-[#2e3238] dark:via-[#2a2e33] dark:to-[#24272c]"
    >
      {/* Official Bangla QR Branded Frame Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 mb-4 border-b border-[#1B4332]/15 dark:border-[#E0CEBA]/20">
        <div className="flex items-center gap-2.5 min-w-0">
          {/* Official-style Bangla QR emblem */}
          <div
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#006A4E]/25 bg-white shadow-sm dark:border-[#E0CEBA]/30 dark:bg-[#23262b]"
          >
            <svg viewBox="0 0 36 36" className="h-7 w-7" fill="none">
              <rect x="3" y="3" width="12" height="12" rx="2.5" stroke="#006A4E" strokeWidth="2.4" />
              <rect x="6.8" y="6.8" width="4.4" height="4.4" rx="1" fill="#F42A41" />
              <rect x="21" y="3" width="12" height="12" rx="2.5" stroke="#006A4E" strokeWidth="2.4" />
              <rect x="24.8" y="6.8" width="4.4" height="4.4" rx="1" fill="#006A4E" />
              <rect x="3" y="21" width="12" height="12" rx="2.5" stroke="#006A4E" strokeWidth="2.4" />
              <rect x="6.8" y="24.8" width="4.4" height="4.4" rx="1" fill="#006A4E" />
              <rect x="21" y="21" width="4.5" height="4.5" rx="1" fill="#1B4332" />
              <rect x="28.5" y="21" width="4.5" height="4.5" rx="1" fill="#F42A41" />
              <rect x="21" y="28.5" width="4.5" height="4.5" rx="1" fill="#006A4E" />
              <rect x="28.5" y="28.5" width="4.5" height="4.5" rx="1" fill="#1B4332" />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bengali text-base font-bold text-[#1B4332] dark:text-[#E0CEBA]">
                {t("বাংলা QR (Bangla QR)", "Bangla QR Payment")}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#006A4E]/25 bg-[#006A4E]/10 px-2 py-0.5 text-[10px] font-bold text-[#1B4332] dark:border-[#E0CEBA]/35 dark:bg-white/10 dark:text-[#E0CEBA]">
                <QrCode className="h-3 w-3" />
                <span>NPSB • EMVCo</span>
              </span>
            </div>
            <p className="font-bengali text-xs text-[var(--text-secondary)] truncate">
              {fundTitle
                ? `${t("তহবিল:", "Fund:")} ${fundTitle}`
                : t("আমিলুস সালিহাত | Amilus Salihat", "Amilus Salihat Foundation")}
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-700/20 bg-emerald-700/10 px-3 py-1 text-xs font-semibold text-[#1B4332] dark:border-[#E0CEBA]/30 dark:bg-white/10 dark:text-[#E0CEBA]">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>{t("সকল ব্যাংক ও MFS সমর্থিত", "All Banks & MFS Supported")}</span>
        </div>
      </div>

      {/* Main Content Grid: QR Display + Instructions & Transaction ID */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        {/* Left: Branded QR Frame & Download Button */}
        <div className="lg:col-span-5 flex flex-col items-center text-center">
          {/* Dynamic Amount Display above QR */}
          <div
            data-testid="bangla-qr-amount-display"
            className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#1B4332]/20 bg-white px-4 py-1.5 text-sm font-bold text-[#1B4332] shadow-xs dark:border-[#E0CEBA]/35 dark:bg-[#23262b] dark:text-[#E0CEBA]"
          >
            <span className="font-bengali">
              {t(`পেমেন্টের পরিমাণ: ${formattedAmount}`, `Payment Amount: ${formattedAmount}`)}
            </span>
          </div>

          {canGenerateQr && qrDataUrl ? (
            <div className="relative rounded-2xl border-2 border-[#1B4332]/20 bg-white p-3.5 shadow-sm dark:border-[#E0CEBA]/40">
              {/* Top red-green Bangla QR accent strip */}
              <div className="mb-2 flex items-center justify-between gap-2 border-b border-stone-200 pb-1.5 text-[10px] font-bold tracking-wide text-[#1B4332]">
                <span className="flex items-center gap-1">
                  <span className="inline-block h-2 w-2 rounded-full bg-[#006A4E]" />
                  <span className="inline-block h-2 w-2 rounded-full bg-[#F42A41]" />
                  <span>BANGLA QR</span>
                </span>
                <span className="text-stone-500">AMILUS SALIHAT</span>
              </div>

              <img
                src={qrDataUrl}
                alt={t(
                  `আমিলুস সালিহাত বাংলা QR — ${formattedAmount}`,
                  `Amilus Salihat Bangla QR — ${formattedAmount}`
                )}
                data-testid="bangla-qr-image"
                className="h-44 w-44 sm:h-48 sm:w-48 rounded-lg object-contain mx-auto"
              />
            </div>
          ) : (
            <div
              data-testid="bangla-qr-validation-box"
              className="flex h-52 w-52 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-amber-600/40 bg-amber-500/5 p-4 text-center"
            >
              <AlertCircle className="mb-2 h-6 w-6 text-amber-700 dark:text-[#E0CEBA]" />
              <p className="font-bengali text-xs font-medium text-[var(--text-secondary)] leading-relaxed">
                {!hasFund
                  ? t(
                      "অনুগ্রহ করে প্রথমে একটি অনুদান তহবিল নির্বাচন করুন।",
                      "Please select a donation fund first."
                    )
                  : t(
                      "ডাইনামিক বাংলা QR তৈরি করতে উপরে কমপক্ষে ৳১০ পরিমাণ দিন।",
                      "Enter an amount of at least BDT 10 above to generate the Bangla QR."
                    )}
              </p>
            </div>
          )}

          <button
            type="button"
            disabled={!canGenerateQr || !qrDataUrl || downloading}
            onClick={() => void handleDownloadQr()}
            data-testid="bangla-qr-download-btn"
            className="btn-logo-outline mt-3 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>
              {downloading
                ? t("তৈরি হচ্ছে...", "Preparing QR...")
                : t("QR ডাউনলোড করুন", "Download QR")}
            </span>
          </button>
        </div>

        {/* Right: Helper Instructions, Supported Apps & Required Transaction ID */}
        <div className="lg:col-span-7 space-y-4">
          {/* Supported Apps Badges */}
          <div>
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              {t("সমর্থিত পেমেন্ট অ্যাপসমূহ", "Supported Payment Apps")}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SUPPORTED_APPS.map((appName) => (
                <span
                  key={appName}
                  className="inline-flex items-center rounded-full border border-[#1B4332]/15 bg-white/85 px-2.5 py-1 text-[11px] font-semibold text-[#1B4332] dark:border-[#E0CEBA]/25 dark:bg-white/10 dark:text-[#E0CEBA]"
                >
                  {appName}
                </span>
              ))}
            </div>
          </div>

          {/* Required Bengali Helper Text */}
          <div className="rounded-xl border border-[#1B4332]/15 bg-[#1B4332]/[0.05] px-3.5 py-3 text-xs leading-relaxed text-[var(--text-primary)] dark:border-[#E0CEBA]/20 dark:bg-white/[0.05]">
            <p className="font-bengali font-medium">
              {t(
                "যেকোনো ব্যাংক অ্যাপ অথবা বিকাশ, নগদ, রকেট ও উপায় অ্যাপ থেকে 'Scan QR' ব্যবহার করে পেমেন্ট সম্পন্ন করুন।",
                "Scan using any Bank app or bKash, Nagad, Rocket, and Upay app ('Scan QR') to complete your payment."
              )}
            </p>
          </div>

          {!isContactValid && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:border-[#E0CEBA]/35 dark:bg-white/10 dark:text-[#E0CEBA]">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span className="font-bengali">
                {t(
                  "অনুদান নিশ্চিত করার আগে উপরে আপনার সঠিক মোবাইল নম্বর বা ইমেইল দিন।",
                  "Please enter your mobile number or email above before confirming the donation."
                )}
              </span>
            </div>
          )}

          {/* Transaction ID Input */}
          <div>
            <label
              htmlFor={txInputId}
              className="block font-bengali text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
            >
              {t("ট্রানজেকশন আইডি (Transaction ID) *", "Transaction ID *")}
            </label>
            <input
              id={txInputId}
              name="transaction_ref"
              type="text"
              required={txRequired}
              minLength={4}
              maxLength={120}
              value={transactionRef}
              onChange={(e) => onTransactionRefChange(e.target.value)}
              placeholder={t(
                "যেমন: 9X7A2B4C বা ব্যাংক ট্রানজেকশন রেফারেন্স",
                "e.g. TrxID 9X7A2B4C or Bank reference"
              )}
              toolparamdescription="Transaction ID or payment reference obtained after scanning and paying with Bangla QR."
              className="w-full rounded-xl border border-[#1B4332]/25 bg-white px-3.5 py-2.5 text-sm font-mono text-[var(--text-primary)] focus:border-[#1B4332] focus:outline-none dark:border-[#E0CEBA]/30 dark:bg-[var(--bg-canvas)] dark:focus:border-[#E0CEBA]"
            />
            {transactionRef.trim().length >= 4 && (
              <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-[#E0CEBA]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>
                  {t(
                    "ট্রানজেকশন আইডি যুক্ত হয়েছে — এখন নিচের 'অনুদান নিশ্চিত করুন' বাটনে ক্লিক করুন।",
                    "Transaction ID added — click 'Confirm Donation' below to finish."
                  )}
                </span>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
