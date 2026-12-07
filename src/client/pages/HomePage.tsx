import { type FormEvent, lazy, Suspense, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  CalendarHeart,
  CheckCircle2,
  Compass,
  FileText,
  GraduationCap,
  HandHeart,
  HeartHandshake,
  Megaphone,
  Sparkles,
  UserPlus,
  Users,
} from "lucide-react";
import type {
  Article,
  DonationFund,
  DonationRecord,
  PaymentMethod,
  SocialActivity,
} from "../../shared/types";
import { ActivityCard } from "../components/ActivityCard";
import { FundCard } from "../components/FundCard";
import { useApp } from "../context/AppContext";
import { apiFetch, prefetchSurah } from "../lib/api";
import { instantTranslateBnToEn, localizeDigits, translateSurahNameBnToEn } from "../lib/auto-translate";
import { formatBdt, formatNumber, getPaymentMethodLabel, toQuranVersePath } from "../lib/format";

const BanglaQrPaymentCard = lazy(() =>
  import("../components/BanglaQrPaymentCard").then((m) => ({
    default: m.BanglaQrPaymentCard,
  }))
);

const DAILY_PRESETS = [10, 20, 30, 50, 100];

const FEATURED_SURAHS = [
  {
    number: 1,
    nameBn: "আল-ফাতিহা",
    nameEn: "Al-Fatihah",
    nameAr: "الفاتحة",
    topicBn: "সালাত ও হিদায়াতের প্রার্থনা",
    topicEn: "Prayer and Seeking Guidance",
  },
  {
    number: 2,
    nameBn: "আল-বাকারাহ",
    nameEn: "Al-Baqarah",
    nameAr: "البقرة",
    topicBn: "সৎকর্ম ও ইনফাকের মূলনীতি (২:১৭৭, ২৬১)",
    topicEn: "Principles of Righteousness & Infaq (2:177, 261)",
  },
  {
    number: 16,
    nameBn: "আন-নাহল",
    nameEn: "An-Nahl",
    nameAr: "النحل",
    topicBn: "ন্যায়বিচার, ইহসান ও প্রজ্ঞাপূর্ণ দাওয়াহ",
    topicEn: "Justice, Excellence & Wise Da'wah",
  },
  {
    number: 67,
    nameBn: "আল-মুলক",
    nameEn: "Al-Mulk",
    nameAr: "الملك",
    topicBn: "সৃষ্টিতত্ত্ব ও আমলের পরীক্ষা",
    topicEn: "Sovereignty of Creation & Moral Test",
  },
  {
    number: 76,
    nameBn: "আল-ইনসান",
    nameEn: "Al-Insan",
    nameAr: "الإنسان",
    topicBn: "নিঃস্বার্থ অন্নদান ও মানবসেবা",
    topicEn: "Selfless Feeding & Humanitarian Service",
  },
  {
    number: 103,
    nameBn: "আল-আসর",
    nameEn: "Al-Asr",
    nameAr: "العصر",
    topicBn: "ঈমান, আমলে সালেহ ও সত্যের দাওয়াত",
    topicEn: "Faith, Righteous Deeds & Counsel in Truth",
  },
];

export function HomePage() {
  const { lang, t } = useApp();
  const [funds, setFunds] = useState<DonationFund[]>([]);
  const [totalRaised, setTotalRaised] = useState(0);
  const [activities, setActivities] = useState<SocialActivity[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastRead, setLastRead] = useState<{
    surah: number;
    ayah: number;
    name: string;
    nameEn?: string;
  } | null>(null);

  // Quick Donation Widget state (matching assunnahfoundation.org hero donation bar)
  const [quickFundSlug, setQuickFundSlug] = useState("");
  const [quickContact, setQuickContact] = useState("");
  const [quickAmount, setQuickAmount] = useState("500");
  const [quickMethod, setQuickMethod] = useState<PaymentMethod>("bkash");
  const [quickTransactionRef, setQuickTransactionRef] = useState("");
  const [quickSubmitting, setQuickSubmitting] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [quickReceipt, setQuickReceipt] = useState<DonationRecord | null>(null);

  // Daily Regular Sadaqah Calculator state
  const [dailyAmount, setDailyAmount] = useState(30);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("amilus_last_read");
      if (saved) setLastRead(JSON.parse(saved));
    } catch {
      // Ignore storage error
    }

    Promise.all([
      apiFetch<{ funds: DonationFund[]; summary: { total_raised: number } }>("/api/funds"),
      apiFetch<{ activities: SocialActivity[] }>("/api/activities?featured=1"),
      apiFetch<{ articles: Article[] }>("/api/articles?limit=3"),
    ])
      .then(([fundRes, actRes, artRes]) => {
        setFunds(fundRes.funds);
        setTotalRaised(fundRes.summary.total_raised);
        if (fundRes.funds.length > 0) {
          setQuickFundSlug(fundRes.funds[0].slug);
        }
        setActivities(actRes.activities);
        setArticles(artRes.articles);
      })
      .finally(() => setLoading(false));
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
            ? instantTranslateBnToEn(err.message)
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
              className="inline-flex items-center gap-2 rounded-full border border-emerald-700/25 bg-emerald-700/10 px-4 py-1 text-xs font-medium text-emerald-800 hover:underline dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA] backdrop-blur-sm"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>
                {t(
                  "সূরা আন-নাহল ১৬:৯০ • ন্যায়বিচার, অনুগ্রহ ও কুরআনিক সমাজ বিনির্মাণ",
                  "Surah An-Nahl 16:90 • Justice, Excellence & Quranic Society Building"
                )}
              </span>
            </Link>

            <p
              className="font-arabic text-2xl sm:text-4xl leading-loose text-emerald-800 dark:text-[#E0CEBA]"
              lang="ar"
              dir="rtl"
            >
              إِنَّ ٱللَّهَ يَأْمُرُ بِٱلْعَدْلِ وَٱلْإِحْسَـٰنِ وَإِيتَآئِ ذِى ٱلْقُرْبَىٰ
            </p>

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
                <span>{t("এখনই দান করুন", "Donate Now")}</span>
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
          className="rounded-3xl border border-amber-500/35 bg-[var(--bg-surface)] backdrop-blur-md p-5 sm:p-7 shadow-xl dark:border-[#E0CEBA]/30"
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
                    <div className="md:col-span-12 h-64 animate-pulse rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/70" />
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
                    ? t("অনুদান নিশ্চিত করুন", "Confirm Donation")
                    : t("দান করুন", "Donate")}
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
              {quickError}
            </p>
          )}

          {quickReceipt && (
            <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-emerald-600/30 bg-emerald-700/10 p-4 text-xs dark:border-[#E0CEBA]/35 dark:bg-white/10">
              <div className="flex items-center gap-2 text-emerald-900 dark:text-[#E0CEBA]">
                <CheckCircle2 className="h-5 w-5 shrink-0" />
                <span>
                  {t("জাযাকাল্লাহু খাইরান! রশিদ", "JazakAllahu Khayran! Receipt")}{" "}
                  <strong>{quickReceipt.receipt_no}</strong> ({formatBdt(quickReceipt.amount, lang)}{" "}
                  — {lang === "en" ? instantTranslateBnToEn(quickReceipt.fund_title) : quickReceipt.fund_title} •{" "}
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

        {/* 3. Three Core Pillars */}
        <section className="space-y-6">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <h2 className="font-bengali text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
              {t("কুরআনের আলোকে, উম্মাহর কল্যাণে", "Guided by the Quran, Serving Humanity")}
            </h2>
            <p className="font-bengali text-sm text-[var(--text-secondary)]">
              {t(
                "ঈমান ও আমলে সালেহের সমন্বয়ে কুরআন-ভিত্তিক আদর্শ সমাজ গঠনে আমাদের তিনটি মৌলিক কর্মক্ষেত্র",
                "Three core pillars combining Faith and Righteous Action to build an ethical Quran-centered community"
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {[
              {
                icon: GraduationCap,
                titleBn: "কুরআন শিক্ষা ও গবেষণা",
                titleEn: "Quran Literacy & Research",
                ref: "96:1",
                descBn:
                  "শব্দে শব্দে কুরআন ও তাদাব্বুরের উন্মুক্ত রিডার, শিশু-কিশোর মক্তব ও বিনামূল্যে কুরআন বিতরণ।",
                descEn:
                  "Open word-by-word Quran study reader with Tadabbur, youth maktabs, and free printed Mushaf distribution.",
                to: "/quran",
                ctaBn: "কুরআন পড়ুন",
                ctaEn: "Read Quran",
              },
              {
                icon: HeartHandshake,
                titleBn: "মানবকল্যাণ ও সমাজসেবা",
                titleEn: "Humanitarian & Social Welfare",
                ref: "2:177",
                descBn:
                  "এতিম, বিধবা, অভাবগ্রস্ত ও দুর্যোগপীড়িত মানুষের মাঝে খাদ্য, চিকিৎসা, বিশুদ্ধ পানি ও স্বাবলম্বীকরণ সেবা।",
                descEn:
                  "Providing food, medical care, clean water, and livelihood empowerment for orphans, widows, and disaster-hit families.",
                to: "/activities",
                ctaBn: "কার্যক্রম দেখুন",
                ctaEn: "Explore Activities",
              },
              {
                icon: Megaphone,
                titleBn: "নৈতিক দাওয়াহ ও সমাজ গঠন",
                titleEn: "Ethical Da'wah & Society",
                ref: "16:125",
                descBn:
                  "ন্যায়বিচার, আমানতদারিতা ও ভ্রাতৃত্বপূর্ণ আদর্শ সমাজ গঠনে কুরআনিক প্রবন্ধ, হালাকা ও পরামর্শ।",
                descEn:
                  "Spreading justice, trustworthiness, and brotherhood through Quranic articles, study circles, and mutual counsel.",
                to: "/articles",
                ctaBn: "প্রবন্ধ পড়ুন",
                ctaEn: "Read Articles",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.ref}
                  className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] backdrop-blur-sm p-6 sm:p-7 space-y-4 shadow-sm hover:-translate-y-0.5 transition-all"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-700/10 text-emerald-700 dark:border dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]">
                      <Icon className="h-6 w-6" />
                    </div>
                    <Link
                      to={toQuranVersePath(item.ref)}
                      className="rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-800 hover:underline dark:border dark:border-white/20 dark:bg-white/10 dark:text-[#E0CEBA]"
                    >
                      {t("সূরা", "Surah")} {localizeDigits(item.ref, lang)}
                    </Link>
                  </div>
                  <h3 className="font-bengali text-xl font-bold text-[var(--text-primary)]">
                    {t(item.titleBn, item.titleEn)}
                  </h3>
                  <p className="font-bengali text-sm text-[var(--text-secondary)] leading-relaxed">
                    {t(item.descBn, item.descEn)}
                  </p>
                  <Link
                    to={item.to}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:underline dark:text-[#E0CEBA]"
                  >
                    <span>{t(item.ctaBn, item.ctaEn)}</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              );
            })}
          </div>
        </section>

        {/* 4. Ongoing Social Activities */}
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="font-bengali text-2xl sm:text-3xl font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Compass className="h-6 w-6 text-emerald-700 dark:text-[#E0CEBA]" />
                <span>{t("চলমান সামাজিক কার্যক্রমসমূহ", "Ongoing Social Activities")}</span>
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                {t(
                  "কুরআনের প্রতিটি নির্দেশনা বাস্তবে রূপ দিতে পরিচালিত মাঠপর্যায়ের উদ্যোগসমূহ",
                  "Grassroots humanitarian initiatives putting every Quranic principle into compassionate action"
                )}
              </p>
            </div>
            <Link
              to="/activities"
              className="btn-logo inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs self-start"
            >
              <span>{t("সকল কার্যক্রম", "All Activities")}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-64 animate-pulse rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {activities.slice(0, 6).map((act) => (
                <ActivityCard key={act.id} activity={act} />
              ))}
            </div>
          )}
        </section>

        {/* 5. Donation Funds Showcase */}
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="font-bengali text-2xl sm:text-3xl font-bold text-[var(--text-primary)] flex items-center gap-2">
                <HeartHandshake className="h-6 w-6 text-emerald-700 dark:text-[#E0CEBA]" />
                <span>
                  {t(
                    "অনুদান তহবিলসমূহ — চলুন একসাথে পরিবর্তন আনি",
                    "Donation Funds — Let's Create Impact Together"
                  )}
                </span>
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                {t(
                  "আপনার যাকাত, সাদকাহ জারিয়াহ ও সাধারণ অনুদান পৌঁছে দিন সঠিক কুরআনিক খাতে",
                  "Direct your Zakat, Sadaqah Jariyah, and general donations to Quran-prescribed welfare causes"
                )}
              </p>
            </div>
            <Link
              to="/donate"
              className="btn-logo inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs self-start"
            >
              <span>
                {t("সকল তহবিল", "All Funds")} ({formatNumber(funds.length, lang)})
              </span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {funds.slice(0, 6).map((fund) => (
              <FundCard key={fund.id} fund={fund} />
            ))}
          </div>
        </section>

        {/* 6. Daily Regular Sadaqah Calculator */}
        <section className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] backdrop-blur-md p-6 sm:p-10 shadow-md">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-center">
            <div className="lg:col-span-7 space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full bg-emerald-700/10 px-3 py-1 text-xs font-semibold text-emerald-800 dark:border dark:border-white/20 dark:bg-white/10 dark:text-[#E0CEBA]">
                <CalendarHeart className="h-3.5 w-3.5" />
                <span>
                  {t(
                    "নিয়মিত সাদাকা • আল্লাহর নিকট সবচেয়ে প্রিয় নিয়মিত নেক আমল",
                    "Daily Sadaqah • The Most Beloved Deeds Are Those Done Consistently"
                  )}
                </span>
              </div>
              <h2 className="font-bengali text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
                {t(
                  "প্রতিদিন সামান্য দান হলেও গড়ে তুলুন স্থায়ী সাদাকায়ে জারিয়া",
                  "Even a Small Daily Charity Builds Lasting Sadaqah Jariyah"
                )}
              </h2>
              <p className="font-bengali text-sm text-[var(--text-secondary)] leading-relaxed">
                {t(
                  "কুরআনে (সূরা হাদীদ ৫৭:১৮ ও বাকারাহ ২:২৬১) দানশীলদের সম্পদ বহু গুণ বৃদ্ধির প্রতিশ্রুতি দেওয়া হয়েছে। আপনার সামর্থ্য অনুযায়ী দৈনিক একটি পরিমাণ বেছে নিয়ে নিয়মিত দাতা হিসেবে যুক্ত হোন।",
                  "In the Quran (Al-Hadid 57:18 & Al-Baqarah 2:261), Allah promises manifold blessings for sincere givers. Choose a daily amount within your means and build consistent impact."
                )}
              </p>
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/85 p-5 space-y-4">
              <div className="text-xs font-semibold text-[var(--text-secondary)]">
                {t("দৈনিক অনুদানের পরিমাণ নির্বাচন করুন:", "Select Daily Charity Amount:")}
              </div>
              <div className="grid grid-cols-5 gap-2">
                {DAILY_PRESETS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setDailyAmount(amt)}
                    className={`rounded-xl py-2 text-xs font-bold cursor-pointer ${
                      dailyAmount === amt ? "btn-logo" : "btn-logo-outline"
                    }`}
                  >
                    {lang === "en" ? `${amt}` : `৳${formatNumber(amt, lang)}`}
                  </button>
                ))}
              </div>
              <div className="rounded-xl bg-[var(--bg-subtle)]/75 p-3 text-center text-xs sm:text-sm font-bengali">
                {t("প্রতিদিন", "Giving")}{" "}
                <strong>{formatBdt(dailyAmount, lang)}</strong>{" "}
                {t("দিলে মাসে হয়", "daily reaches")}{" "}
                <strong className="text-emerald-800 dark:text-[#E0CEBA]">
                  {formatBdt(dailyAmount * 30, lang)}
                </strong>{" "}
                {t("এবং বছরে", "monthly &")}{" "}
                <strong>{formatBdt(dailyAmount * 365, lang)}</strong>{" "}
                {t("", "yearly")}
              </div>
              <Link
                to={`/donate/general?frequency=daily&amount=${dailyAmount}`}
                className="btn-cta w-full inline-flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold"
              >
                <span>
                  {t("প্রতিদিন", "Start Giving")} {formatBdt(dailyAmount, lang)}{" "}
                  {t("চালু করুন", "Daily")}
                </span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>

        {/* 7. Word-by-Word Quran Study Quick Section */}
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="font-bengali text-2xl sm:text-3xl font-bold text-[var(--text-primary)] flex items-center gap-2">
                <BookOpen className="h-6 w-6 text-emerald-700 dark:text-[#E0CEBA]" />
                <span>
                  {t(
                    "কুরআনুল কারীম — শব্দে শব্দে অর্থ ও তাদাব্বুর",
                    "The Noble Quran — Word-by-Word Meaning & Tadabbur"
                  )}
                </span>
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                {t(
                  "সমাজ ও আত্মগঠনের মূল উৎস সরাসরি কুরআনের শব্দার্থ ও তাফসীরসহ অধ্যয়ন করুন",
                  "Study the original source of personal and social reform directly with word-by-word meanings and translations"
                )}
              </p>
            </div>
            <Link
              to="/quran"
              className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs self-start"
            >
              <span>{t("সকল ১১৪ সূরা দেখুন", "Browse All 114 Surahs")}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {lastRead && (
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-2xl border border-emerald-600/25 bg-emerald-700/5 p-5 dark:border-white/20 dark:bg-[var(--bg-surface)]">
              <div className="flex items-center gap-3">
                <Bookmark className="h-5 w-5 text-emerald-700 dark:text-[#E0CEBA]" />
                <div>
                  <div className="text-xs font-semibold text-emerald-700 dark:text-[#E0CEBA]">
                    {t("সর্বশেষ পঠিত", "Last Read")}
                  </div>
                  <div className="font-bengali text-sm font-bold">
                    {t("সূরা", "Surah")}{" "}
                    {lang === "en"
                      ? lastRead.nameEn || translateSurahNameBnToEn(lastRead.surah, lastRead.name)
                      : lastRead.name}{" "}
                    — {t("আয়াত", "Ayah")} {formatNumber(lastRead.ayah, lang)}
                  </div>
                </div>
              </div>
              <Link
                to={`/surah/${lastRead.surah}?ayah=${lastRead.ayah}`}
                onMouseEnter={() => prefetchSurah(lastRead.surah)}
                onTouchStart={() => prefetchSurah(lastRead.surah)}
                onFocus={() => prefetchSurah(lastRead.surah)}
                className="btn-logo inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
              >
                <span>{t("পাঠ চালিয়ে যান", "Continue Reading")}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURED_SURAHS.map((s) => (
              <Link
                key={s.number}
                to={`/surah/${s.number}`}
                onMouseEnter={() => prefetchSurah(s.number)}
                onTouchStart={() => prefetchSurah(s.number)}
                onFocus={() => prefetchSurah(s.number)}
                className="group flex items-center justify-between rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] backdrop-blur-sm p-4 hover:-translate-y-0.5 hover:border-emerald-600/50 dark:hover:border-white/40 transition-all"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-xs font-bold text-emerald-800 dark:text-[#E0CEBA]">
                    {formatNumber(s.number, lang)}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bengali font-bold text-sm text-[var(--text-primary)] truncate">
                      {t(`সূরা ${s.nameBn}`, `Surah ${s.nameEn}`)}
                    </div>
                    <div className="font-bengali text-xs text-[var(--text-secondary)] truncate">
                      {t(s.topicBn, s.topicEn)}
                    </div>
                  </div>
                </div>
                <span className="font-arabic text-xl text-emerald-800 dark:text-[#E0CEBA] shrink-0">
                  {s.nameAr}
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* 8. Get Involved Section */}
        <section className="space-y-6">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <h2 className="font-bengali text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
              {t("আমাদের সাথে যুক্ত হোন", "Get Involved With Us")}
            </h2>
            <p className="font-bengali text-sm text-[var(--text-secondary)]">
              {t(
                "নিচের যেকোনো মাধ্যমে আমাদের সাথে যুক্ত হয়ে কুরআন-ভিত্তিক মানবকল্যাণে অংশ নিতে পারেন",
                "Partner with us through any of the avenues below to advance Quran-inspired humanitarian service"
              )}
            </p>
          </div>

          <Link
            to="/donate?frequency=monthly"
            className="block rounded-3xl border border-dashed border-emerald-700/45 bg-emerald-700/10 p-6 sm:p-7 hover:-translate-y-0.5 transition-all dark:border-[#E0CEBA]/40 dark:bg-white/5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-700 text-white dark:bg-gradient-to-b dark:from-[#626871] dark:to-[#2e3238] dark:text-[#E0CEBA]">
                  <CalendarHeart className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="font-bengali text-xl font-bold text-[var(--text-primary)]">
                    {t(
                      "নিয়মিত দাতা (মাসিক / দৈনিক)",
                      "Recurring Donor (Monthly / Daily)"
                    )}
                  </h3>
                  <p className="font-bengali text-xs sm:text-sm text-[var(--text-secondary)]">
                    {t(
                      "নিয়মিত মাসিক বা দৈনিক অনুদানের মাধ্যমে চলমান এতিম ও শিক্ষা প্রকল্প সচল রাখুন।",
                      "Sustain ongoing orphan care and Quran literacy projects through recurring monthly or daily charity."
                    )}
                  </p>
                </div>
              </div>
              <span className="btn-logo inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs shrink-0 self-start sm:self-center">
                <span>{t("যুক্ত হোন", "Join Now")}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </div>
          </Link>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {[
              {
                icon: Users,
                titleBn: "আজীবন ও দাতা সদস্য",
                titleEn: "Lifetime & Donor Member",
                descBn:
                  "সদস্য অ্যাকাউন্ট তৈরি করে D1-এ কুরআন বুকমার্ক সংরক্ষণ ও কমিউনিটিতে যোগ দিন।",
                descEn:
                  "Create your member account to save Quran bookmarks, track reflections, and support the mission.",
                to: "/get-involved",
              },
              {
                icon: UserPlus,
                titleBn: "স্বেচ্ছাসেবক (Volunteer)",
                titleEn: "Volunteer With Us",
                descBn:
                  "ত্রাণ, কুরআন মক্তব, চিকিৎসা সেবা বা আইটি টিমে স্বেচ্ছাসেবক হিসেবে আবেদন করুন।",
                descEn:
                  "Apply as a volunteer in emergency relief, maktab teaching, healthcare, or technology support.",
                to: "/get-involved?tab=volunteer",
              },
              {
                icon: FileText,
                titleBn: "কুরআনিক চিন্তা ও দাওয়াহ",
                titleEn: "Quranic Reflections & Da'wah",
                descBn:
                  "কুরআন-ভিত্তিক সমাজ গঠনের প্রবন্ধ ও তাফসীর চিন্তা পড়ুন ও সবার মাঝে শেয়ার করুন।",
                descEn:
                  "Read and share authentic essays on Quranic society, Tadabbur, and compassionate stewardship.",
                to: "/articles",
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <Link
                  key={card.to + card.titleEn}
                  to={card.to}
                  className="rounded-2xl border border-dashed border-[var(--border-soft)] bg-[var(--bg-surface)] backdrop-blur-sm p-6 space-y-3 hover:-translate-y-0.5 hover:border-emerald-700/50 dark:hover:border-[#E0CEBA]/50 transition-all"
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-emerald-800 dark:text-[#E0CEBA]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="font-bengali text-lg font-bold text-[var(--text-primary)]">
                    {t(card.titleBn, card.titleEn)}
                  </h3>
                  <p className="font-bengali text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                    {t(card.descBn, card.descEn)}
                  </p>
                </Link>
              );
            })}
          </div>
        </section>

        {/* 9. Recent Quranic Articles */}
        <section className="space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-bengali text-2xl font-bold text-[var(--text-primary)] flex items-center gap-2">
                <FileText className="h-6 w-6 text-emerald-700 dark:text-[#E0CEBA]" />
                <span>{t("ব্লগ ও কুরআনিক সমাজ চিন্তা", "Articles & Quranic Reflections")}</span>
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                {t(
                  "কুরআনের শিক্ষা ও আদর্শ সমাজ বিনির্মাণ বিষয়ে প্রকাশিত সাম্প্রতিক প্রবন্ধসমূহ",
                  "Recent articles on Quranic guidance, character, and building a compassionate society"
                )}
              </p>
            </div>
            <Link
              to="/articles"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:underline dark:text-[#E0CEBA]"
            >
              <span>{t("সব প্রবন্ধ দেখুন", "View All Articles")}</span>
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
                      {lang === "en" ? instantTranslateBnToEn(article.category) : article.category}
                    </span>
                    <span className="text-[var(--text-secondary)]">
                      {formatNumber(article.reading_time_minutes, lang)}{" "}
                      {t("মিনিট পাঠ", "min read")}
                    </span>
                  </div>
                  <h3 className="font-bengali text-lg font-bold text-[var(--text-primary)] line-clamp-2">
                    {lang === "en"
                      ? instantTranslateBnToEn(article.title || article.title_bn)
                      : article.title_bn || article.title}
                  </h3>
                  <p className="font-bengali text-sm text-[var(--text-secondary)] line-clamp-3">
                    {lang === "en" ? instantTranslateBnToEn(article.excerpt) : article.excerpt}
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-[var(--border-soft)] pt-3 text-xs text-[var(--text-secondary)]">
                  <span>
                    {lang === "en" ? instantTranslateBnToEn(article.author_name) : article.author_name}
                  </span>
                  <span className="font-semibold text-emerald-700 dark:text-[#E0CEBA]">
                    {t("পড়ুন →", "Read →")}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* 10. Closing CTA Banner */}
        <section className="rounded-3xl border border-[var(--border-soft)] bg-gradient-to-r from-emerald-900 to-teal-900 p-8 sm:p-10 text-white dark:text-[#E0CEBA] shadow-lg dark:border-[#E0CEBA]/25 dark:from-[#32363c]/92 dark:via-[#26292e]/92 dark:to-[#383c43]/92 dark:backdrop-blur-md">
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300 dark:text-[#E0CEBA]">
                <HeartHandshake className="h-4 w-4" />
                <span>
                  {t(
                    "আমিলুস সালিহাত সমাজকল্যাণ ও কুরআন মিশন",
                    "Amilus Salihat Social Welfare & Quran Mission"
                  )}
                </span>
              </div>
              <h2 className="font-bengali text-2xl sm:text-3xl font-bold">
                {t(
                  "কুরআনের আদর্শে একটি দয়ালু ও ন্যায়নিষ্ঠ সমাজ গড়তে আজই অংশ নিন",
                  "Join Today to Build a Compassionate & Just Society Inspired by the Quran"
                )}
              </h2>
              <p className="font-bengali text-sm text-emerald-100/90 dark:text-[#E0CEBA]">
                {t(
                  "আপনার যাকাত, সাদকাহ ও স্বেচ্ছাশ্রমের মাধ্যমে প্রতিটি পরিবারে পৌঁছাক কুরআনের আলো ও মানবিক সহমর্মিতা।",
                  "May the light of the Quran and human compassion reach every household through your Zakat, Sadaqah, and volunteer service."
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                to="/donate"
                className="btn-cta inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm"
              >
                <HeartHandshake className="h-4 w-4" />
                <span>{t("এখনই দান করুন", "Donate Now")}</span>
              </Link>
              <Link
                to="/get-involved?tab=volunteer"
                className="btn-logo-outline inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm"
              >
                <Users className="h-4 w-4" />
                <span>{t("স্বেচ্ছাসেবক হোন", "Become a Volunteer")}</span>
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
