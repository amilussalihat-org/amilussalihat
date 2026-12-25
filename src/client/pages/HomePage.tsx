import { lazy, startTransition, Suspense, type FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  HandHeart,
  HeartHandshake,
  Sparkles,
} from "lucide-react";
import type {
  Article,
  DonationFund,
  DonationRecord,
  PaymentMethod,
  SocialActivity,
} from "../../shared/types";
import { useApp, usePageCopy } from "../context/AppContext";
import { apiFetch } from "../lib/api";
import { getHomeBootstrapData } from "../lib/home-bootstrap";
import { instantTranslateBnToEnCached, localizeDigits } from "../lib/translate-runtime";
import { formatBdt, getPaymentMethodLabel } from "../lib/format";

const BanglaQrPaymentCard = lazy(() =>
  import("../components/BanglaQrPaymentCard").then((m) => ({
    default: m.BanglaQrPaymentCard,
  }))
);

const HomeBelowFold = lazy(() =>
  import("../components/HomeBelowFold").then((m) => ({
    default: m.HomeBelowFold,
  }))
);

export function HomePage() {
  const { lang } = useApp();
  const t = usePageCopy("home");
  const [funds, setFunds] = useState<DonationFund[]>([]);
  const [totalRaised, setTotalRaised] = useState(0);
  const [activities, setActivities] = useState<SocialActivity[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [belowFoldReady, setBelowFoldReady] = useState(false);
  const [lastRead, setLastRead] = useState<{
    surah: number;
    ayah: number;
    name: string;
    nameEn?: string;
  } | null>(null);

  const [quickFundSlug, setQuickFundSlug] = useState("");
  const [quickContact, setQuickContact] = useState("");
  const [quickAmount, setQuickAmount] = useState("500");
  const [quickMethod, setQuickMethod] = useState<PaymentMethod>("bkash");
  const [quickTransactionRef, setQuickTransactionRef] = useState("");
  const [quickSubmitting, setQuickSubmitting] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [quickReceipt, setQuickReceipt] = useState<DonationRecord | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("amilus_last_read");
      if (saved) setLastRead(JSON.parse(saved));
    } catch {
      // Ignore storage error
    }

    const win = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    let timerId: number | undefined;
    let idleId: number | undefined;
    let cancelled = false;

    const triggerBelowFold = () => {
      if (cancelled) return;
      const cssLink = document.querySelector<HTMLLinkElement>("link[data-amilus-css]");
      if (cssLink && cssLink.dataset.loaded !== "1" && cssLink.media !== "all" && !cssLink.sheet) {
        const onReady = () => {
          if (!cancelled) startTransition(() => setBelowFoldReady(true));
        };
        cssLink.addEventListener("load", onReady, { once: true });
        cssLink.addEventListener("error", onReady, { once: true });
        timerId = window.setTimeout(onReady, 350);
        return;
      }
      startTransition(() => setBelowFoldReady(true));
    };

    if (typeof win.requestIdleCallback === "function") {
      idleId = win.requestIdleCallback(triggerBelowFold, { timeout: 600 });
    } else {
      timerId = window.setTimeout(triggerBelowFold, 60);
    }

    getHomeBootstrapData()
      .then(async (boot) => {
        if (boot) {
          startTransition(() => {
            setFunds(boot.funds);
            setTotalRaised(boot.total_raised);
            if (boot.funds.length > 0) {
              setQuickFundSlug(boot.funds[0].slug);
            }
            setActivities(boot.activities);
            setArticles(boot.articles);
          });
          return;
        }
        const [fundRes, actRes, artRes] = await Promise.all([
          apiFetch<{ funds: DonationFund[]; summary: { total_raised: number } }>("/api/funds"),
          apiFetch<{ activities: SocialActivity[] }>("/api/activities?featured=1"),
          apiFetch<{ articles: Article[] }>("/api/articles?limit=3"),
        ]);
        startTransition(() => {
          setFunds(fundRes.funds);
          setTotalRaised(fundRes.summary.total_raised);
          if (fundRes.funds.length > 0) {
            setQuickFundSlug(fundRes.funds[0].slug);
          }
          setActivities(actRes.activities);
          setArticles(artRes.articles);
        });
      })
      .finally(() => setLoading(false));

    return () => {
      cancelled = true;
      if (idleId !== undefined) win.cancelIdleCallback?.(idleId);
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, []);

  async function handleQuickDonate(e: FormEvent) {
    e.preventDefault();
    setQuickError(null);
    setQuickReceipt(null);

    const targetFundSlug = quickFundSlug || funds[0]?.slug || "";
    if (!targetFundSlug) {
      setQuickError(
        t("অনুগ্রহ করে একটি অনুদান তহবিল নির্বাচন করুন।", "Please select a donation fund.")
      );
      return;
    }

    const cleanContact = quickContact.trim();
    if (cleanContact.length < 5) {
      setQuickError(
        t(
          "অনুগ্রহ করে সঠিক মোবাইল নম্বর বা ইমেইল ঠিকানা দিন।",
          "Please enter a valid mobile number or email address."
        )
      );
      return;
    }

    const parsedAmount = Number.parseInt(quickAmount, 10);
    if (!Number.isInteger(parsedAmount) || parsedAmount < 10) {
      setQuickError(
        t("সর্বনিম্ন অনুদান ৳১০ বা তার বেশি দিন।", "Minimum donation amount is BDT 10.")
      );
      return;
    }

    const cleanTxRef = quickTransactionRef.trim();
    if (quickMethod === "bangla_qr" && cleanTxRef.length < 4) {
      setQuickError(
        t(
          "বাংলা QR স্ক্যান ও পেমেন্ট শেষে অনুগ্রহ করে সঠিক ট্রানজেকশন আইডি (Transaction ID) দিন।",
          "Please enter the valid Transaction ID after completing your Bangla QR payment."
        )
      );
      return;
    }

    setQuickSubmitting(true);
    try {
      const res = await apiFetch<{ donation: DonationRecord }>("/api/donations", {
        method: "POST",
        body: JSON.stringify({
          fund_slug: targetFundSlug,
          donor_contact: cleanContact,
          amount: parsedAmount,
          frequency: "one_time",
          payment_method: quickMethod,
          transaction_ref: quickMethod === "bangla_qr" ? cleanTxRef : "",
        }),
      });
      setQuickReceipt(res.donation);
      setQuickContact("");
      setQuickTransactionRef("");
    } catch (err) {
      setQuickError(
        err instanceof Error
          ? lang === "en"
            ? instantTranslateBnToEnCached(err.message)
            : err.message
          : t("অনুদান নথিভুক্ত করা যায়নি।", "Could not record donation.")
      );
    } finally {
      setQuickSubmitting(false);
    }
  }

  return (
    <div className="space-y-16 pb-4">
      {/* 1. Hero Section: Quranic Society + Humanitarian Mission */}
      <section className="relative overflow-hidden border-b border-[var(--border-soft)] bg-gradient-to-b from-emerald-900/[0.06] via-transparent to-transparent text-[var(--text-primary)] dark:from-white/[0.04] dark:via-transparent dark:to-transparent">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(15,92,77,0.08),transparent_65%)] dark:bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.06),transparent_65%)]" />
        <div className="relative mx-auto max-w-7xl px-4 pt-12 pb-16 sm:px-6 sm:pt-16 sm:pb-20 lg:px-8">
          <div className="mx-auto max-w-4xl text-center space-y-6">
            <Link
              to="/surah/16?ayah=90"
              className="inline-flex items-center gap-2 rounded-full border border-emerald-700/25 bg-emerald-700/10 px-4 py-1 text-xs font-medium text-emerald-800 hover:underline dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>
                {t(
                  "সূরা আন-নাহল ১৬:৯০ • ন্যায়বিচার, অনুগ্রহ ও কুরআনিক সমাজ বিনির্মাণ",
                  "Surah An-Nahl 16:90 • Justice, Excellence & Quranic Society Building"
                )}
              </span>
            </Link>

            <div className="min-h-[6.5rem] sm:min-h-[4.75rem] flex items-center justify-center">
              <p
                className="font-arabic text-2xl sm:text-4xl leading-loose text-emerald-800 dark:text-[#E0CEBA]"
                lang="ar"
                dir="rtl"
              >
                إِنَّ ٱللَّهَ يَأْمُرُ بِٱلْعَدْلِ وَٱلْإِحْسَـٰنِ وَإِيتَآئِ ذِى ٱلْقُرْبَىٰ
              </p>
            </div>

            <h1 className="font-bengali text-3xl sm:text-5xl font-bold tracking-tight leading-tight">
              {t(
                "আমিলুস সালিহাত — কুরআনের আলোকে সমাজ গঠন ও মানবসেবা",
                "Amilus Salihat — Building a Society Guided by the Quran & Compassion"
              )}
            </h1>

            <p className="mx-auto max-w-3xl font-bengali text-base sm:text-lg text-[var(--text-secondary)] leading-relaxed">
              {t(
                "কুরআনুল কারীমের শব্দে শব্দে শিক্ষা ও তাদাব্বুরের মাধ্যমে কুরআন-ভিত্তিক নৈতিক সমাজ গঠনের তাগিদ এবং এতিম, অভাবগ্রস্ত, শিক্ষা ও দুর্যোগ মোকাবিলায় কুরআনের নির্দেশিত খাতে সামাজিক কার্যক্রম পরিচালনার অলাভজনক ডিজিটাল প্ল্যাটফর্ম।",
                "A non-profit digital platform advancing word-by-word Quran study, Tadabbur, and humanitarian welfare for orphans, education, and disaster relief in strict alignment with Quranic guidance."
              )}
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link
                to="/donate"
                className="btn-cta inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-bold"
              >
                <HeartHandshake className="h-4 w-4" />
                <span>{t("এখনই দান করুন", "Donate Now", "hero_btn_donate")}</span>
              </Link>
              <Link
                to="/quran"
                className="btn-logo inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold"
              >
                <BookOpen className="h-4 w-4" />
                <span>{t("কুরআন অধ্যয়ন (১১৪ সূরা)", "Study Al-Quran (114 Surahs)")}</span>
              </Link>
              <Link
                to="/activities"
                className="btn-logo-outline inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm"
              >
                <span>{t("সামাজিক কার্যক্রমসমূহ", "Social Activities")}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-16 -mt-8">
        {/* 2. Quick Donation Bar */}
        <section
          id="quick-donate"
          className="rounded-3xl border border-amber-500/35 bg-[var(--bg-surface)] p-5 sm:p-7 shadow-xl dark:border-[#E0CEBA]/30"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 mb-4 border-b border-[var(--border-soft)]">
            <div className="flex items-center gap-2">
              <HandHeart className="h-5 w-5 text-emerald-700 dark:text-[#E0CEBA]" />
              <h2 className="font-bengali text-lg sm:text-xl font-bold text-[var(--text-primary)]">
                {t(
                  "আপনার অনুদান প্রদান করুন (দ্রুত অনুদান ফর্ম)",
                  "Make Your Contribution (Quick Donation)"
                )}
              </h2>
            </div>
            <div className="text-xs font-semibold text-emerald-800 dark:text-[#E0CEBA]">
              {t("মোট সংগৃহীত তহবিল:", "Total Funds Raised:")} {formatBdt(totalRaised, lang)}
            </div>
          </div>

          <form
            onSubmit={handleQuickDonate}
            toolname="submit_quick_donation"
            tooldescription="Submit a quick charity or sadaqah pledge for an active Amilus Salihat donation fund."
            className="grid grid-cols-1 gap-3 md:grid-cols-12 items-end"
          >
            <div className={quickMethod === "bangla_qr" ? "md:col-span-4" : "md:col-span-3"}>
              <label
                htmlFor="quick-donate-fund"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                {t("তহবিল নির্বাচন করুন *", "Select Fund *")}
              </label>
              <select
                id="quick-donate-fund"
                name="fund_slug"
                required
                value={quickFundSlug}
                onChange={(e) => setQuickFundSlug(e.target.value)}
                toolparamdescription="Slug identifier of the target donation fund."
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm font-medium"
              >
                {funds.map((f) => (
                  <option key={f.id} value={f.slug}>
                    {lang === "en" ? f.title_en : f.title_bn} ({localizeDigits(f.quran_ref, lang)})
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <label
                htmlFor="quick-donate-contact"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                {t("মোবাইল বা ইমেইল *", "Mobile or Email *")}
              </label>
              <input
                id="quick-donate-contact"
                name="donor_contact"
                type="text"
                required
                value={quickContact}
                onChange={(e) => setQuickContact(e.target.value)}
                placeholder="017XXXXXXXX / email"
                toolparamdescription="Donor phone number or email address for the receipt."
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm"
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="quick-donate-amount"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                {t("পরিমাণ (৳) *", "Amount (BDT) *")}
              </label>
              <input
                id="quick-donate-amount"
                name="amount"
                type="number"
                min={10}
                required
                value={quickAmount}
                onChange={(e) => setQuickAmount(e.target.value)}
                toolparamdescription="Donation amount in BDT (minimum 10)."
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm font-bold"
              />
            </div>

            <div className={quickMethod === "bangla_qr" ? "md:col-span-3" : "md:col-span-2"}>
              <label
                htmlFor="quick-donate-method"
                className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
              >
                {t("মাধ্যম", "Method")}
              </label>
              <select
                id="quick-donate-method"
                name="payment_method"
                value={quickMethod}
                onChange={(e) => setQuickMethod(e.target.value as PaymentMethod)}
                aria-label="Payment method"
                toolparamdescription="Payment method: bkash, nagad, rocket, bangla_qr, bank, or pledge."
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2.5 py-2.5 text-xs font-medium"
              >
                <option value="bkash">bKash</option>
                <option value="nagad">Nagad</option>
                <option value="rocket">Rocket</option>
                <option value="bangla_qr">{t("Bangla QR (বাংলা QR)", "Bangla QR")}</option>
                <option value="bank">Bank</option>
                <option value="pledge">{t("অঙ্গীকার", "Pledge")}</option>
              </select>
            </div>

            {quickMethod === "bangla_qr" && (() => {
              const selectedFund = funds.find((f) => f.slug === quickFundSlug) ?? funds[0];
              const fundTitle = selectedFund
                ? lang === "en"
                  ? selectedFund.title_en
                  : selectedFund.title_bn
                : "";
              return (
                <Suspense
                  fallback={
                    <div className="md:col-span-12 h-64 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/70" />
                  }
                >
                  <BanglaQrPaymentCard
                    lang={lang}
                    t={t}
                    fundSlug={quickFundSlug || funds[0]?.slug || ""}
                    fundTitle={fundTitle}
                    amount={quickAmount}
                    donorContact={quickContact}
                    transactionRef={quickTransactionRef}
                    onTransactionRefChange={setQuickTransactionRef}
                    txRequired
                  />
                </Suspense>
              );
            })()}

            <div className={quickMethod === "bangla_qr" ? "md:col-span-12 flex justify-end pt-1" : "md:col-span-2"}>
              <button
                type="submit"
                disabled={quickSubmitting || funds.length === 0}
                data-testid="quick-donate-submit-btn"
                className={`btn-cta rounded-xl py-2.5 text-sm font-bold cursor-pointer disabled:opacity-60 ${
                  quickMethod === "bangla_qr" ? "w-full sm:w-auto sm:min-w-[220px] px-6 py-3" : "w-full"
                }`}
              >
                {quickSubmitting
                  ? t("সংরক্ষণ...", "Saving...")
                  : quickMethod === "bangla_qr"
                    ? t("অনুদান নিশ্চিত করুন", "Confirm Donation", "quick_donate_confirm")
                    : t("দান করুন", "Donate", "quick_donate_submit")}
              </button>
            </div>
          </form>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span>{t("দ্রুত পরিমাণ:", "Quick amounts:")}</span>
              {[500, 1000, 3000, 5000].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setQuickAmount(String(val))}
                  className="btn-logo-outline rounded-full px-2.5 py-0.5 text-[11px] cursor-pointer"
                >
                  {formatBdt(val, lang)}
                </button>
              ))}
            </div>
            <Link
              to="/donate"
              className="font-semibold text-emerald-700 hover:underline dark:text-[#E0CEBA]"
            >
              {t(
                "রশিদ খুঁজুন বা বিস্তারিত ফর্ম দেখুন →",
                "Lookup receipt or open full donation form →"
              )}
            </Link>
          </div>

          {quickError && (
            <p className="mt-3 rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:border dark:border-white/30 dark:bg-white/10 dark:text-[#E0CEBA]">
              {lang === "en" ? instantTranslateBnToEnCached(quickError) : quickError}
            </p>
          )}

          {quickReceipt && (
            <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-emerald-600/30 bg-emerald-700/10 p-4 text-xs dark:border-[#E0CEBA]/35 dark:bg-white/10">
              <div className="flex items-center gap-2 text-emerald-900 dark:text-[#E0CEBA]">
                <CheckCircle2 className="h-5 w-5 shrink-0" />
                <span>
                  {t("জাযাকাল্লাহু খাইরান! রশিদ", "JazakAllahu Khayran! Receipt")}{" "}
                  <strong>{quickReceipt.receipt_no}</strong> ({formatBdt(quickReceipt.amount, lang)}{" "}
                  — {lang === "en" ? instantTranslateBnToEnCached(quickReceipt.fund_title) : quickReceipt.fund_title} •{" "}
                  {getPaymentMethodLabel(quickReceipt.payment_method, lang)}
                  {quickReceipt.transaction_ref ? ` • TrxID: ${quickReceipt.transaction_ref}` : ""}){" "}
                  {t("নথিভুক্ত হয়েছে।", "has been recorded.")}
                </span>
              </div>
              <Link
                to="/donate"
                className="btn-logo rounded-lg px-3 py-1.5 text-xs shrink-0 self-start"
              >
                {t("রশিদ ও ইতিহাস দেখুন", "View Receipt & History")}
              </Link>
            </div>
          )}
        </section>

        {belowFoldReady && (
          <Suspense fallback={<div className="min-h-[600px]" aria-hidden="true" />}>
            <HomeBelowFold
              lang={lang}
              t={t}
              loading={loading}
              activities={activities}
              funds={funds}
              articles={articles}
              lastRead={lastRead}
            />
          </Suspense>
        )}
      </div>
    </div>
  );
}
