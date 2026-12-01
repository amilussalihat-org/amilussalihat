import { type FormEvent, useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  BookOpen,
  CheckCircle2,
  Copy,
  HeartHandshake,
  Receipt,
  Search,
  ShieldCheck,
} from "lucide-react";
import type {
  DonationFrequency,
  DonationFund,
  DonationRecord,
  PaymentMethod,
} from "../../shared/types";
import { FundCard } from "../components/FundCard";
import { apiFetch } from "../lib/api";
import {
  formatBdt,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  toBengaliDigits,
  toQuranVersePath,
} from "../lib/format";

const PRESET_AMOUNTS = [100, 500, 1000, 3000, 5000, 10000];

const PAYMENT_INSTRUCTIONS: Record<PaymentMethod, string> = {
  bkash: "বিকাশ Send Money / Payment নির্দেশনা: ফর্ম সাবমিট করার পর প্রদত্ত রশিদ নম্বর ও আপনার ট্রানজেকশন আইডি (TrxID) সংরক্ষণ করুন।",
  nagad: "নগদ (Nagad) ট্রান্সফার নির্দেশনা: পেমেন্ট শেষে TrxID দিলে অ্যাডমিন দ্রুত যাচাই করে রশিদ আপডেট করবেন।",
  rocket: "রকেট (Rocket) ট্রান্সফার নির্দেশনা: আপনার ট্রানজেকশন নম্বরটি নিচে লিখুন অথবা অঙ্গীকার রশিদ রাখুন।",
  bank: "ব্যাংক ট্রান্সফার (ইসলামী ব্যাংকিং): ট্রান্সফার রেফারেন্স বা স্লিপ নম্বর নিচে উল্লেখ করুন।",
  pledge: "অঙ্গীকার ভিত্তিক দান: এই অপশনে এখনই রশিদ তৈরি হবে এবং আমাদের স্বেচ্ছাসেবক টিম আপনার সাথে যোগাযোগ করবে।",
};

export function DonatePage() {
  const { slug } = useParams<{ slug?: string }>();
  const [searchParams] = useSearchParams();

  const [funds, setFunds] = useState<DonationFund[]>([]);
  const [totalRaised, setTotalRaised] = useState(0);
  const [loading, setLoading] = useState(true);

  const [selectedSlug, setSelectedSlug] = useState(slug ?? "");
  const [frequency, setFrequency] = useState<DonationFrequency>(() => {
    const f = searchParams.get("frequency");
    return f === "daily" || f === "monthly" ? f : "one_time";
  });
  const [amount, setAmount] = useState<string>(() => searchParams.get("amount") || "1000");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("bkash");
  const [donorName, setDonorName] = useState("");
  const [donorContact, setDonorContact] = useState("");
  const [transactionRef, setTransactionRef] = useState("");
  const [note, setNote] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<DonationRecord | null>(null);
  const [copiedReceipt, setCopiedReceipt] = useState(false);

  const [lookupContact, setLookupContact] = useState("");
  const [lookupResults, setLookupResults] = useState<Partial<DonationRecord>[] | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  useEffect(() => {
    apiFetch<{
      funds: DonationFund[];
      summary: { total_raised: number };
    }>("/api/funds")
      .then((res) => {
        setFunds(res.funds);
        setTotalRaised(res.summary.total_raised);
        if (slug && res.funds.some((f) => f.slug === slug)) {
          setSelectedSlug(slug);
        } else if (!selectedSlug && res.funds.length > 0) {
          setSelectedSlug(res.funds[0].slug);
        }
      })
      .finally(() => setLoading(false));
  }, [slug]);

  const activeFund = useMemo(
    () => funds.find((f) => f.slug === selectedSlug) ?? funds[0] ?? null,
    [funds, selectedSlug]
  );

  async function handleSubmitDonation(e: FormEvent) {
    e.preventDefault();
    if (!activeFund) return;
    setSubmitting(true);
    setSubmitError(null);

    try {
      const numericAmount = Number.parseInt(amount, 10);
      if (!Number.isInteger(numericAmount) || numericAmount < 10) {
        throw new Error("অনুগ্রহ করে সর্বনিম্ন ৳১০ বা তার বেশি পূর্ণ সংখ্যা দিন।");
      }

      const res = await apiFetch<{ donation: DonationRecord }>("/api/donations", {
        method: "POST",
        body: JSON.stringify({
          fund_id: activeFund.id,
          fund_slug: activeFund.slug,
          donor_name: donorName.trim(),
          donor_contact: donorContact.trim(),
          amount: numericAmount,
          frequency,
          payment_method: paymentMethod,
          transaction_ref: transactionRef.trim(),
          note: note.trim(),
        }),
      });
      setReceipt(res.donation);
      setLookupContact(donorContact.trim());
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "অনুদান সাবমিট করা যায়নি।");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLookup(e: FormEvent) {
    e.preventDefault();
    setLookingUp(true);
    setLookupError(null);
    try {
      const res = await apiFetch<{ donations: Partial<DonationRecord>[] }>(
        `/api/donations/lookup?contact=${encodeURIComponent(lookupContact.trim())}`
      );
      setLookupResults(res.donations);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : "তথ্য পাওয়া যায়নি।");
    } finally {
      setLookingUp(false);
    }
  }

  async function copyReceiptCode() {
    if (!receipt) return;
    await navigator.clipboard.writeText(receipt.receipt_no);
    setCopiedReceipt(true);
    setTimeout(() => setCopiedReceipt(false), 1800);
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-12">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[var(--border-soft)] pb-6">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-[#E0CEBA]">
            <HeartHandshake className="h-4 w-4" />
            <span>কুরআনের আলোকে দান ও সমাজকল্যাণ তহবিল</span>
          </div>
          <h1 className="font-bengali text-3xl sm:text-4xl font-bold text-[var(--text-primary)]">
            আপনার অনুদান ও সাদাকায়ে জারিয়া প্রদান করুন
          </h1>
          <p className="font-bengali text-sm text-[var(--text-secondary)]">
            যাকাত, সদকা, এতিম-বিধবা সহায়তা, কুরআন শিক্ষা ও দুর্যোগ ত্রাণে কুরআনের নির্ধারিত খাতে
            স্বচ্ছতার সাথে অনুদান নথিভুক্ত করুন।
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-5 py-3 text-right">
          <div className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
            মোট গৃহীত তহবিল
          </div>
          <div className="text-xl font-bold text-emerald-800 dark:text-[#E0CEBA]">
            {formatBdt(totalRaised)}
          </div>
        </div>
      </div>

      {/* Main Donation Form + Active Fund Proof */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-6">
          {receipt ? (
            <div className="rounded-3xl border border-emerald-700/30 bg-[var(--bg-surface)] backdrop-blur-sm p-6 sm:p-8 space-y-5 shadow-lg dark:border-[#E0CEBA]/35">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-700 text-white dark:bg-gradient-to-b dark:from-[#626871] dark:to-[#2e3238] dark:text-[#E0CEBA]">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="font-bengali text-2xl font-bold text-[var(--text-primary)]">
                    জাযাকাল্লাহু খাইরান! অনুদান রশিদ তৈরি হয়েছে
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Cloudflare D1 ডাটাবেসে নিরাপদে সংরক্ষিত হয়েছে
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/65 p-5 space-y-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-soft)]">
                  <span className="text-xs text-[var(--text-secondary)]">রশিদ নম্বর (Receipt)</span>
                  <div className="flex items-center gap-2">
                    <code className="rounded-lg bg-[var(--bg-surface)] px-2.5 py-1 font-mono font-bold text-emerald-800 dark:text-[#E0CEBA]">
                      {receipt.receipt_no}
                    </code>
                    <button
                      type="button"
                      onClick={() => void copyReceiptCode()}
                      className="btn-logo-outline rounded-lg px-2 py-1 text-xs inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="h-3 w-3" />
                      <span>{copiedReceipt ? "কপি হয়েছে" : "কপি"}</span>
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-[var(--text-secondary)]">তহবিল:</span>{" "}
                    <span className="font-bold">{receipt.fund_title}</span>
                  </div>
                  <div>
                    <span className="text-[var(--text-secondary)]">পরিমাণ:</span>{" "}
                    <span className="font-bold">{formatBdt(receipt.amount)}</span>
                  </div>
                  <div>
                    <span className="text-[var(--text-secondary)]">দাতা:</span>{" "}
                    <span className="font-semibold">{receipt.donor_name}</span>
                  </div>
                  <div>
                    <span className="text-[var(--text-secondary)]">মাধ্যম:</span>{" "}
                    <span>{PAYMENT_METHOD_LABELS[receipt.payment_method]}</span>
                  </div>
                  <div>
                    <span className="text-[var(--text-secondary)]">স্ট্যাটাস:</span>{" "}
                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-800 dark:bg-white/10 dark:text-[#E0CEBA]">
                      {PAYMENT_STATUS_LABELS[receipt.payment_status]}
                    </span>
                  </div>
                  {receipt.transaction_ref && (
                    <div>
                      <span className="text-[var(--text-secondary)]">TrxID:</span>{" "}
                      <span className="font-mono">{receipt.transaction_ref}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setReceipt(null);
                    setTransactionRef("");
                    setNote("");
                  }}
                  className="btn-logo rounded-xl px-5 py-2.5 text-sm cursor-pointer"
                >
                  আরেকটি অনুদান দিন
                </button>
                <Link to="/activities" className="btn-logo-outline rounded-xl px-5 py-2.5 text-sm">
                  কার্যক্রম দেখুন
                </Link>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleSubmitDonation}
              className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] backdrop-blur-sm p-6 sm:p-8 space-y-6 shadow-sm"
            >
              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                  ১. অনুদান তহবিল নির্বাচন করুন *
                </label>
                <select
                  value={selectedSlug}
                  onChange={(e) => setSelectedSlug(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm font-medium"
                >
                  {funds.map((f) => (
                    <option key={f.id} value={f.slug}>
                      {f.title_bn} (সূরা {toBengaliDigits(f.quran_ref)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                  ২. অনুদানের ধরন (Frequency)
                </label>
                <div className="grid grid-cols-3 gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-1">
                  {[
                    { key: "one_time", label: "এককালীন" },
                    { key: "daily", label: "দৈনিক (নিয়মিত)" },
                    { key: "monthly", label: "মাসিক (নিয়মিত)" },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setFrequency(opt.key as DonationFrequency)}
                      className={`rounded-lg py-2 text-xs font-semibold cursor-pointer ${
                        frequency === opt.key ? "btn-logo" : "text-[var(--text-secondary)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                  ৩. অনুদানের পরিমাণ (৳) *
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {PRESET_AMOUNTS.map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setAmount(String(val))}
                      className={`rounded-xl py-2 text-xs font-bold cursor-pointer ${
                        amount === String(val) ? "btn-logo" : "btn-logo-outline"
                      }`}
                    >
                      {formatBdt(val)}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-[var(--text-secondary)]">
                    ৳
                  </span>
                  <input
                    type="number"
                    min={10}
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="অন্য পরিমাণ লিখুন"
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] py-2.5 pl-9 pr-3.5 text-sm font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    দাতার নাম (ঐচ্ছিক)
                  </label>
                  <input
                    type="text"
                    value={donorName}
                    onChange={(e) => setDonorName(e.target.value)}
                    placeholder="আপনার নাম বা নাম প্রকাশে অনিচ্ছুক"
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    মোবাইল নম্বর / ইমেইল *
                  </label>
                  <input
                    type="text"
                    required
                    value={donorContact}
                    onChange={(e) => setDonorContact(e.target.value)}
                    placeholder="017XXXXXXXX বা email@example.com"
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    পেমেন্ট মাধ্যম
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                  >
                    {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                      <option key={m} value={m}>
                        {PAYMENT_METHOD_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    ট্রানজেকশন আইডি / রেফারেন্স (ঐচ্ছিক)
                  </label>
                  <input
                    type="text"
                    value={transactionRef}
                    onChange={(e) => setTransactionRef(e.target.value)}
                    placeholder="যেমন: TrxID 9X7A..."
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-[var(--bg-subtle)]/70 px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                {PAYMENT_INSTRUCTIONS[paymentMethod]}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  দোয়া বা বিশেষ নোট (ঐচ্ছিক)
                </label>
                <textarea
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="যেকোনো নির্দেশনা বা সাদাকায়ে জারিয়ার উদ্দেশ্য লিখুন..."
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm"
                />
              </div>

              {submitError && (
                <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:border dark:border-white/30 dark:bg-white/10 dark:text-[#E0CEBA]">
                  {submitError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting || !activeFund}
                className="btn-cta w-full rounded-xl py-3.5 text-sm font-bold disabled:opacity-60 cursor-pointer"
              >
                {submitting ? "সংরক্ষণ হচ্ছে..." : "অনুদান নিশ্চিত করুন ও রশিদ নিন"}
              </button>
            </form>
          )}
        </div>

        {/* Right Column: Selected Fund Quranic Proof & Donor History Lookup */}
        <div className="lg:col-span-5 space-y-6">
          {activeFund && (
            <div className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] backdrop-blur-sm p-6 space-y-4 shadow-sm">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-emerald-800 dark:text-[#E0CEBA]">
                  <BookOpen className="h-4 w-4" />
                  <span>কুরআনিক দলীল ও তহবিল তথ্য</span>
                </span>
                <Link
                  to={toQuranVersePath(activeFund.quran_ref)}
                  className="font-semibold text-emerald-700 hover:underline dark:text-[#E0CEBA]"
                >
                  সূরা {toBengaliDigits(activeFund.quran_ref)} পড়ুন →
                </Link>
              </div>

              <h2 className="font-bengali text-xl font-bold text-[var(--text-primary)]">
                {activeFund.title_bn}
              </h2>

              {activeFund.quran_ayah_ar && (
                <p
                  className="font-arabic text-right text-xl leading-loose text-emerald-900 dark:text-[#E0CEBA] rounded-xl bg-[var(--bg-subtle)]/65 p-3"
                  lang="ar"
                  dir="rtl"
                >
                  {activeFund.quran_ayah_ar}
                </p>
              )}

              {activeFund.quran_ayah_bn && (
                <p className="font-bengali text-xs leading-relaxed text-[var(--text-secondary)] italic">
                  “{activeFund.quran_ayah_bn}”
                </p>
              )}

              <p className="font-bengali text-sm text-[var(--text-secondary)] leading-relaxed">
                {activeFund.description_bn}
              </p>

              <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/70 p-3 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                  <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-[#E0CEBA]" />
                  <span>স্বচ্ছতা ও আমানতদারিতা নীতি</span>
                </div>
                <p className="text-[var(--text-secondary)] leading-relaxed">
                  প্রতিটি তহবিলের অর্থ কুরআনের নির্ধারিত খাত অনুযায়ী (যাকাতের জন্য ৯:৬০) পৃথকভাবে
                  সংরক্ষণ ও ব্যয় করা হয়।
                </p>
              </div>
            </div>
          )}

          {/* Receipt & Donation History Lookup */}
          <div className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] backdrop-blur-sm p-6 space-y-4 shadow-sm">
            <div className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-emerald-700 dark:text-[#E0CEBA]" />
              <h3 className="font-bengali text-lg font-bold text-[var(--text-primary)]">
                আপনার অনুদানের ইতিহাস ও রশিদ দেখুন
              </h3>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              পূর্বে যে মোবাইল নম্বর বা ইমেইল দিয়ে অনুদান দিয়েছেন, সেটি লিখে আপনার রশিদ ও যাচাইয়ের
              অবস্থা দেখুন।
            </p>

            <form onSubmit={handleLookup} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" />
                <input
                  type="text"
                  required
                  value={lookupContact}
                  onChange={(e) => setLookupContact(e.target.value)}
                  placeholder="মোবাইল বা ইমেইল..."
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] py-2 pl-9 pr-3 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={lookingUp}
                className="btn-logo rounded-xl px-4 py-2 text-xs cursor-pointer"
              >
                {lookingUp ? "..." : "খুঁজুন"}
              </button>
            </form>

            {lookupError && (
              <p className="text-xs text-rose-600 dark:text-[#E0CEBA]">{lookupError}</p>
            )}

            {lookupResults !== null && (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {lookupResults.length === 0 ? (
                  <p className="text-xs text-[var(--text-secondary)]">
                    এই নম্বর বা ইমেইলে এখনো কোনো অনুদান পাওয়া যায়নি।
                  </p>
                ) : (
                  lookupResults.map((row) => (
                    <div
                      key={row.receipt_no}
                      className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between font-bold">
                        <span className="font-mono">{row.receipt_no}</span>
                        <span>{formatBdt(row.amount ?? 0)}</span>
                      </div>
                      <div className="flex items-center justify-between text-[var(--text-secondary)]">
                        <span className="truncate">{row.fund_title}</span>
                        <span className="shrink-0">
                          {row.payment_status ? PAYMENT_STATUS_LABELS[row.payment_status] : ""}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* All Funds Showcase Grid */}
      <section className="space-y-6 pt-2">
        <div className="space-y-1">
          <h2 className="font-bengali text-2xl font-bold text-[var(--text-primary)]">
            সকল অনুদান তহবিলসমূহ ({toBengaliDigits(funds.length)}টি)
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            যেকোনো তহবিল নির্বাচন করে সরাসরি দান করতে পারেন।
          </p>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-64 animate-pulse rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {funds.map((fund) => (
              <FundCard
                key={fund.id}
                fund={fund}
                selected={activeFund?.id === fund.id}
                onSelect={(f) => {
                  setSelectedSlug(f.slug);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
