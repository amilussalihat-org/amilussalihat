import { type FormEvent, useEffect, useState } from "react";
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
import { apiFetch } from "../lib/api";
import { formatBdt, toBengaliDigits, toQuranVersePath } from "../lib/format";

const DAILY_PRESETS = [10, 20, 30, 50, 100];

const FEATURED_SURAHS = [
  { number: 1, nameBn: "আল-ফাতিহা", nameAr: "الفاتحة", topic: "সালাত ও হিদায়াতের প্রার্থনা" },
  { number: 2, nameBn: "আল-বাকারাহ", nameAr: "البقرة", topic: "সৎকর্ম ও ইনফাকের মূলনীতি (২:১৭৭, ২৬১)" },
  { number: 16, nameBn: "আন-নাহল", nameAr: "النحل", topic: "ন্যায়বিচার, ইহসান ও প্রজ্ঞাপূর্ণ দাওয়াহ" },
  { number: 67, nameBn: "আল-মুলক", nameAr: "الملك", topic: "সৃষ্টিতত্ত্ব ও আমলের পরীক্ষা" },
  { number: 76, nameBn: "আল-ইনসান", nameAr: "الإنسان", topic: "নিঃস্বার্থ অন্নদান ও মানবসেবা" },
  { number: 103, nameBn: "আল-আসর", nameAr: "العصر", topic: "ঈমান, আমলে সালেহ ও সত্যের দাওয়াত" },
];

export function HomePage() {
  const [funds, setFunds] = useState<DonationFund[]>([]);
  const [totalRaised, setTotalRaised] = useState(0);
  const [activities, setActivities] = useState<SocialActivity[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastRead, setLastRead] = useState<{ surah: number; ayah: number; name: string } | null>(
    null
  );

  // Quick Donation Widget state (matching assunnahfoundation.org hero donation bar)
  const [quickFundSlug, setQuickFundSlug] = useState("");
  const [quickContact, setQuickContact] = useState("");
  const [quickAmount, setQuickAmount] = useState("500");
  const [quickMethod, setQuickMethod] = useState<PaymentMethod>("bkash");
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

    const parsedAmount = Number.parseInt(quickAmount, 10);
    if (!Number.isInteger(parsedAmount) || parsedAmount < 10) {
      setQuickError("সর্বনিম্ন অনুদান ৳১০ বা তার বেশি দিন।");
      return;
    }

    setQuickSubmitting(true);
    try {
      const res = await apiFetch<{ donation: DonationRecord }>("/api/donations", {
        method: "POST",
        body: JSON.stringify({
          fund_slug: quickFundSlug || funds[0]?.slug || "general",
          donor_contact: quickContact.trim(),
          amount: parsedAmount,
          frequency: "one_time",
          payment_method: quickMethod,
        }),
      });
      setQuickReceipt(res.donation);
      setQuickContact("");
    } catch (err) {
      setQuickError(err instanceof Error ? err.message : "অনুদান নথিভুক্ত করা যায়নি।");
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
              <span>সূরা আন-নাহল ১৬:৯০ • ন্যায়বিচার, অনুগ্রহ ও কুরআনিক সমাজ বিনির্মাণ</span>
            </Link>

            <p
              className="font-arabic text-2xl sm:text-4xl leading-loose text-emerald-800 dark:text-[#E0CEBA]"
              lang="ar"
              dir="rtl"
            >
              إِنَّ ٱللَّهَ يَأْمُرُ بِٱلْعَدْلِ وَٱلْإِحْسَـٰنِ وَإِيتَآئِ ذِى ٱلْقُرْبَىٰ
            </p>

            <h1 className="font-bengali text-3xl sm:text-5xl font-bold tracking-tight leading-tight">
              আমিলুস সালিহাত — কুরআনের আলোকে সমাজ গঠন ও মানবসেবা
            </h1>

            <p className="mx-auto max-w-3xl font-bengali text-base sm:text-lg text-[var(--text-secondary)] leading-relaxed">
              কুরআনুল কারীমের শব্দে শব্দে শিক্ষা ও তাদাব্বুরের মাধ্যমে কুরআন-ভিত্তিক নৈতিক সমাজ
              গঠনের তাগিদ এবং এতিম, অভাবগ্রস্ত, শিক্ষা ও দুর্যোগ মোকাবিলায় কুরআনের নির্দেশিত
              খাতে সামাজিক কার্যক্রম পরিচালনার অলাভজনক ডিজিটাল প্ল্যাটফর্ম।
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link
                to="/donate"
                className="btn-cta inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-bold"
              >
                <HeartHandshake className="h-4 w-4" />
                <span>এখনই দান করুন</span>
              </Link>
              <Link
                to="/quran"
                className="btn-logo inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-semibold"
              >
                <BookOpen className="h-4 w-4" />
                <span>কুরআন অধ্যয়ন (১১৪ সূরা)</span>
              </Link>
              <Link
                to="/activities"
                className="btn-logo-outline inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm"
              >
                <span>সামাজিক কার্যক্রমসমূহ</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-16 -mt-8">
        {/* 2. Quick Donation Bar (Following assunnahfoundation.org horizontal widget) */}
        <section
          id="quick-donate"
          className="rounded-3xl border border-amber-500/35 bg-[var(--bg-surface)] backdrop-blur-md p-5 sm:p-7 shadow-xl dark:border-[#E0CEBA]/30"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 mb-4 border-b border-[var(--border-soft)]">
            <div className="flex items-center gap-2">
              <HandHeart className="h-5 w-5 text-emerald-700 dark:text-[#E0CEBA]" />
              <h2 className="font-bengali text-lg sm:text-xl font-bold text-[var(--text-primary)]">
                আপনার অনুদান প্রদান করুন (দ্রুত অনুদান ফর্ম)
              </h2>
            </div>
            <div className="text-xs font-semibold text-emerald-800 dark:text-[#E0CEBA]">
              মোট সংগৃহীত তহবিল: {formatBdt(totalRaised)}
            </div>
          </div>

          <form onSubmit={handleQuickDonate} className="grid grid-cols-1 gap-3 md:grid-cols-12 items-end">
            <div className="md:col-span-4">
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                তহবিল নির্বাচন করুন *
              </label>
              <select
                value={quickFundSlug}
                onChange={(e) => setQuickFundSlug(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm font-medium"
              >
                {funds.map((f) => (
                  <option key={f.id} value={f.slug}>
                    {f.title_bn} ({toBengaliDigits(f.quran_ref)})
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                মোবাইল বা ইমেইল *
              </label>
              <input
                type="text"
                required
                value={quickContact}
                onChange={(e) => setQuickContact(e.target.value)}
                placeholder="017XXXXXXXX / email"
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                পরিমাণ (৳) *
              </label>
              <input
                type="number"
                min={10}
                required
                value={quickAmount}
                onChange={(e) => setQuickAmount(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm font-bold"
              />
            </div>

            <div className="md:col-span-1">
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                মাধ্যম
              </label>
              <select
                value={quickMethod}
                onChange={(e) => setQuickMethod(e.target.value as PaymentMethod)}
                aria-label="Payment method"
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2 py-2.5 text-xs"
              >
                <option value="bkash">bKash</option>
                <option value="nagad">Nagad</option>
                <option value="rocket">Rocket</option>
                <option value="bank">Bank</option>
                <option value="pledge">অঙ্গীকার</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={quickSubmitting || funds.length === 0}
                className="btn-cta w-full rounded-xl py-2.5 text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                {quickSubmitting ? "সংরক্ষণ..." : "দান করুন"}
              </button>
            </div>
          </form>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span>দ্রুত পরিমাণ:</span>
              {[500, 1000, 3000, 5000].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setQuickAmount(String(val))}
                  className="btn-logo-outline rounded-full px-2.5 py-0.5 text-[11px] cursor-pointer"
                >
                  {formatBdt(val)}
                </button>
              ))}
            </div>
            <Link
              to="/donate"
              className="font-semibold text-emerald-700 hover:underline dark:text-[#E0CEBA]"
            >
              রশিদ খুঁজুন বা বিস্তারিত ফর্ম দেখুন →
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
                  জাযাকাল্লাহু খাইরান! রশিদ <strong>{quickReceipt.receipt_no}</strong> (
                  {formatBdt(quickReceipt.amount)} — {quickReceipt.fund_title}) D1-এ নথিভুক্ত হয়েছে।
                </span>
              </div>
              <Link
                to="/donate"
                className="btn-logo rounded-lg px-3 py-1.5 text-xs shrink-0 self-start"
              >
                রশিদ ও ইতিহাস দেখুন
              </Link>
            </div>
          )}
        </section>

        {/* 3. Three Core Pillars: "কুরআনের আলোকে, উম্মাহর কল্যাণে" */}
        <section className="space-y-6">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <h2 className="font-bengali text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
              কুরআনের আলোকে, উম্মাহর কল্যাণে
            </h2>
            <p className="font-bengali text-sm text-[var(--text-secondary)]">
              ঈমান ও আমলে সালেহের সমন্বয়ে কুরআন-ভিত্তিক আদর্শ সমাজ গঠনে আমাদের তিনটি মৌলিক কর্মক্ষেত্র
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {[
              {
                icon: GraduationCap,
                title: "কুরআন শিক্ষা ও গবেষণা",
                ref: "96:1",
                desc: "শব্দে শব্দে কুরআন ও তাদাব্বুরের উন্মুক্ত রিডার, শিশু-কিশোর মক্তব ও বিনামূল্যে কুরআন বিতরণ।",
                to: "/quran",
                cta: "কুরআন পড়ুন",
              },
              {
                icon: HeartHandshake,
                title: "মানবকল্যাণ ও সমাজসেবা",
                ref: "2:177",
                desc: "এতিম, বিধবা, অভাবগ্রস্ত ও দুর্যোগপীড়িত মানুষের মাঝে খাদ্য, চিকিৎসা, বিশুদ্ধ পানি ও স্বাবলম্বীকরণ সেবা।",
                to: "/activities",
                cta: "কার্যক্রম দেখুন",
              },
              {
                icon: Megaphone,
                title: "নৈতিক দাওয়াহ ও সমাজ গঠন",
                ref: "16:125",
                desc: "ন্যায়বিচার, আমানতদারিতা ও ভ্রাতৃত্বপূর্ণ আদর্শ সমাজ গঠনে কুরআনিক প্রবন্ধ, হালাকা ও পরামর্শ।",
                to: "/articles",
                cta: "প্রবন্ধ পড়ুন",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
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
                      সূরা {toBengaliDigits(item.ref)}
                    </Link>
                  </div>
                  <h3 className="font-bengali text-xl font-bold text-[var(--text-primary)]">
                    {item.title}
                  </h3>
                  <p className="font-bengali text-sm text-[var(--text-secondary)] leading-relaxed">
                    {item.desc}
                  </p>
                  <Link
                    to={item.to}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:underline dark:text-[#E0CEBA]"
                  >
                    <span>{item.cta}</span>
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
                <span>চলমান সামাজিক কার্যক্রমসমূহ</span>
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                কুরআনের প্রতিটি নির্দেশনা বাস্তবে রূপ দিতে পরিচালিত মাঠপর্যায়ের উদ্যোগসমূহ
              </p>
            </div>
            <Link
              to="/activities"
              className="btn-logo inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs self-start"
            >
              <span>সকল কার্যক্রম</span>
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

        {/* 5. Donation Funds Showcase ("চলুন একসাথে পরিবর্তন আনি") */}
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="font-bengali text-2xl sm:text-3xl font-bold text-[var(--text-primary)] flex items-center gap-2">
                <HeartHandshake className="h-6 w-6 text-emerald-700 dark:text-[#E0CEBA]" />
                <span>অনুদান তহবিলসমূহ — চলুন একসাথে পরিবর্তন আনি</span>
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                আপনার যাকাত, সাদকাহ জারিয়াহ ও সাধারণ অনুদান পৌঁছে দিন সঠিক কুরআনিক খাতে
              </p>
            </div>
            <Link
              to="/donate"
              className="btn-logo inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs self-start"
            >
              <span>সকল তহবিল ({toBengaliDigits(funds.length)})</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {funds.slice(0, 6).map((fund) => (
              <FundCard key={fund.id} fund={fund} />
            ))}
          </div>
        </section>

        {/* 6. Daily Regular Sadaqah Calculator (Inspired by Assunnah Regular Donation Widget) */}
        <section className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] backdrop-blur-md p-6 sm:p-10 shadow-md">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-center">
            <div className="lg:col-span-7 space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full bg-emerald-700/10 px-3 py-1 text-xs font-semibold text-emerald-800 dark:border dark:border-white/20 dark:bg-white/10 dark:text-[#E0CEBA]">
                <CalendarHeart className="h-3.5 w-3.5" />
                <span>নিয়মিত সাদাকা • আল্লাহর নিকট সবচেয়ে প্রিয় নিয়মিত নেক আমল</span>
              </div>
              <h2 className="font-bengali text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
                প্রতিদিন সামান্য দান হলেও গড়ে তুলুন স্থায়ী সাদাকায়ে জারিয়া
              </h2>
              <p className="font-bengali text-sm text-[var(--text-secondary)] leading-relaxed">
                কুরআনে (সূরা হাদীদ ৫৭:১৮ ও বাকারাহ ২:২৬১) দানশীলদের সম্পদ বহু গুণ বৃদ্ধির প্রতিশ্রুতি
                দেওয়া হয়েছে। আপনার সামর্থ্য অনুযায়ী দৈনিক একটি পরিমাণ বেছে নিয়ে নিয়মিত দাতা হিসেবে
                যুক্ত হোন।
              </p>
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/85 p-5 space-y-4">
              <div className="text-xs font-semibold text-[var(--text-secondary)]">
                দৈনিক অনুদানের পরিমাণ নির্বাচন করুন:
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
                    ৳{toBengaliDigits(amt)}
                  </button>
                ))}
              </div>
              <div className="rounded-xl bg-[var(--bg-subtle)]/75 p-3 text-center text-xs sm:text-sm font-bengali">
                প্রতিদিন <strong>{formatBdt(dailyAmount)}</strong> দিলে মাসে হয়{" "}
                <strong className="text-emerald-800 dark:text-[#E0CEBA]">
                  {formatBdt(dailyAmount * 30)}
                </strong>{" "}
                এবং বছরে <strong>{formatBdt(dailyAmount * 365)}</strong>
              </div>
              <Link
                to={`/donate/general?frequency=daily&amount=${dailyAmount}`}
                className="btn-cta w-full inline-flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold"
              >
                <span>প্রতিদিন {formatBdt(dailyAmount)} চালু করুন</span>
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
                <span>কুরআনুল কারীম — শব্দে শব্দে অর্থ ও তাদাব্বুর</span>
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                সমাজ ও আত্মগঠনের মূল উৎস সরাসরি কুরআনের শব্দার্থ ও তাফসীরসহ অধ্যয়ন করুন
              </p>
            </div>
            <Link
              to="/quran"
              className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs self-start"
            >
              <span>সকল ১১৪ সূরা দেখুন</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {lastRead && (
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-2xl border border-emerald-600/25 bg-emerald-700/5 p-5 dark:border-white/20 dark:bg-[var(--bg-surface)]">
              <div className="flex items-center gap-3">
                <Bookmark className="h-5 w-5 text-emerald-700 dark:text-[#E0CEBA]" />
                <div>
                  <div className="text-xs font-semibold text-emerald-700 dark:text-[#E0CEBA]">
                    সর্বশেষ পঠিত
                  </div>
                  <div className="font-bengali text-sm font-bold">
                    সূরা {lastRead.name} — আয়াত {toBengaliDigits(lastRead.ayah)}
                  </div>
                </div>
              </div>
              <Link
                to={`/surah/${lastRead.surah}?ayah=${lastRead.ayah}`}
                className="btn-logo inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
              >
                <span>পাঠ চালিয়ে যান</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURED_SURAHS.map((s) => (
              <Link
                key={s.number}
                to={`/surah/${s.number}`}
                className="group flex items-center justify-between rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] backdrop-blur-sm p-4 hover:-translate-y-0.5 hover:border-emerald-600/50 dark:hover:border-white/40 transition-all"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-xs font-bold text-emerald-800 dark:text-[#E0CEBA]">
                    {toBengaliDigits(s.number)}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bengali font-bold text-sm text-[var(--text-primary)] truncate">
                      সূরা {s.nameBn}
                    </div>
                    <div className="font-bengali text-xs text-[var(--text-secondary)] truncate">
                      {s.topic}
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

        {/* 8. Get Involved Section (Mirroring Assunnah Foundation 4-card pattern) */}
        <section className="space-y-6">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <h2 className="font-bengali text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
              আমাদের সাথে যুক্ত হোন
            </h2>
            <p className="font-bengali text-sm text-[var(--text-secondary)]">
              নিচের যেকোনো মাধ্যমে আমাদের সাথে যুক্ত হয়ে কুরআন-ভিত্তিক মানবকল্যাণে অংশ নিতে পারেন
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
                    নিয়মিত দাতা (মাসিক / দৈনিক)
                  </h3>
                  <p className="font-bengali text-xs sm:text-sm text-[var(--text-secondary)]">
                    নিয়মিত মাসিক বা দৈনিক অনুদানের মাধ্যমে চলমান এতিম ও শিক্ষা প্রকল্প সচল রাখুন।
                  </p>
                </div>
              </div>
              <span className="btn-logo inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs shrink-0 self-start sm:self-center">
                <span>যুক্ত হোন</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </div>
          </Link>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {[
              {
                icon: Users,
                title: "আজীবন ও দাতা সদস্য",
                desc: "সদস্য অ্যাকাউন্ট তৈরি করে D1-এ কুরআন বুকমার্ক সংরক্ষণ ও কমিউনিটিতে যোগ দিন।",
                to: "/get-involved",
              },
              {
                icon: UserPlus,
                title: "স্বেচ্ছাসেবক (Volunteer)",
                desc: "ত্রাণ, কুরআন মক্তব, চিকিৎসা সেবা বা আইটি টিমে স্বেচ্ছাসেবক হিসেবে আবেদন করুন।",
                to: "/get-involved?tab=volunteer",
              },
              {
                icon: FileText,
                title: "কুরআনিক চিন্তা ও দাওয়াহ",
                desc: "কুরআন-ভিত্তিক সমাজ গঠনের প্রবন্ধ ও তাফসীর চিন্তা পড়ুন ও সবার মাঝে শেয়ার করুন।",
                to: "/articles",
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <Link
                  key={card.title}
                  to={card.to}
                  className="rounded-2xl border border-dashed border-[var(--border-soft)] bg-[var(--bg-surface)] backdrop-blur-sm p-6 space-y-3 hover:-translate-y-0.5 hover:border-emerald-700/50 dark:hover:border-[#E0CEBA]/50 transition-all"
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-emerald-800 dark:text-[#E0CEBA]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="font-bengali text-lg font-bold text-[var(--text-primary)]">
                    {card.title}
                  </h3>
                  <p className="font-bengali text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                    {card.desc}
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
                <span>ব্লগ ও কুরআনিক সমাজ চিন্তা</span>
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                কুরআনের শিক্ষা ও আদর্শ সমাজ বিনির্মাণ বিষয়ে প্রকাশিত সাম্প্রতিক প্রবন্ধসমূহ
              </p>
            </div>
            <Link
              to="/articles"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:underline dark:text-[#E0CEBA]"
            >
              <span>সব প্রবন্ধ দেখুন</span>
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
                      {article.category}
                    </span>
                    <span className="text-[var(--text-secondary)]">
                      {toBengaliDigits(article.reading_time_minutes)} মিনিট পাঠ
                    </span>
                  </div>
                  <h3 className="font-bengali text-lg font-bold text-[var(--text-primary)] line-clamp-2">
                    {article.title_bn || article.title}
                  </h3>
                  <p className="font-bengali text-sm text-[var(--text-secondary)] line-clamp-3">
                    {article.excerpt}
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-[var(--border-soft)] pt-3 text-xs text-[var(--text-secondary)]">
                  <span>{article.author_name}</span>
                  <span className="font-semibold text-emerald-700 dark:text-[#E0CEBA]">
                    পড়ুন →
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
                <span>আমিলুস সালিহাত সমাজকল্যাণ ও কুরআন মিশন</span>
              </div>
              <h2 className="font-bengali text-2xl sm:text-3xl font-bold">
                কুরআনের আদর্শে একটি দয়ালু ও ন্যায়নিষ্ঠ সমাজ গড়তে আজই অংশ নিন
              </h2>
              <p className="font-bengali text-sm text-emerald-100/90 dark:text-[#E0CEBA]">
                আপনার যাকাত, সাদকাহ ও স্বেচ্ছাশ্রমের মাধ্যমে প্রতিটি পরিবারে পৌঁছাক কুরআনের আলো ও
                মানবিক সহমর্মিতা।
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                to="/donate"
                className="btn-cta inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm"
              >
                <HeartHandshake className="h-4 w-4" />
                <span>এখনই দান করুন</span>
              </Link>
              <Link
                to="/get-involved?tab=volunteer"
                className="btn-logo-outline inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm"
              >
                <Users className="h-4 w-4" />
                <span>স্বেচ্ছাসেবক হোন</span>
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
