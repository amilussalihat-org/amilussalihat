import { type FormEvent, lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";

const BanglaQrPaymentCard = lazy(() =>
  import("../components/BanglaQrPaymentCard").then((m) => ({
    default: m.BanglaQrPaymentCard,
  }))
);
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
import { useApp, usePageCopy } from "../context/AppContext";
import { apiFetch } from "../lib/api";
import {
  instantTranslateBnToEnCached as instantTranslateBnToEn,
  localizeDigits,
  useTranslationVersion,
} from "../lib/translate-runtime";
import {
  formatBdt,
  getPaymentMethodLabel,
  getPaymentStatusLabel,
  PAYMENT_METHOD_LABELS,
  toQuranVersePath,
} from "../lib/format";

const PRESET_AMOUNTS = [100, 500, 1000, 3000, 5000, 10000];

const PAYMENT_INSTRUCTIONS: Record<PaymentMethod, { bn: string; en: string }> = {
  bkash: {
    bn: "বিকাশ Send Money / Payment নির্দেশনা: ফর্ম সাবমিট করার পর প্রদত্ত রশিদ নম্বর ও আপনার ট্রানজেকশন আইডি (TrxID) সংরক্ষণ করুন।",
    en: "bKash Transfer Guide: Keep your receipt number and Transaction ID (TrxID) handy after submitting the donation form.",
  },
  nagad: {
    bn: "নগদ (Nagad) ট্রান্সফার নির্দেশনা: পেমেন্ট শেষে TrxID দিলে অ্যাডমিন দ্রুত যাচাই করে রশিদ আপডেট করবেন।",
    en: "Nagad Transfer Guide: Submit your TrxID after payment so admins can promptly verify and update your receipt.",
  },
  rocket: {
    bn: "রকেট (Rocket) ট্রান্সফার নির্দেশনা: আপনার ট্রানজেকশন নম্বরটি নিচে লিখুন অথবা অঙ্গীকার রশিদ রাখুন।",
    en: "Rocket Transfer Guide: Enter your transaction reference below or submit as a pledged donation receipt.",
  },
  bangla_qr: {
    bn: "বাংলা QR নির্দেশনা: নিচের Bangla QR কোডটি যেকোনো ব্যাংক বা বিকাশ, নগদ, রকেট ও উপায় অ্যাপ থেকে স্ক্যান করে পেমেন্টের পর ট্রানজেকশন আইডি (Transaction ID) দিন।",
    en: "Bangla QR Guide: Scan the Bangla QR below using any Bank or MFS app (bKash, Nagad, Rocket, Upay), then enter your Transaction ID.",
  },
  bank: {
    bn: "ব্যাংক ট্রান্সফার (ইসলামী ব্যাংকিং): ট্রান্সফার রেফারেন্স বা স্লিপ নম্বর নিচে উল্লেখ করুন।",
    en: "Bank Transfer (Islamic Banking): Mention your bank transfer reference or deposit slip number below.",
  },
  pledge: {
    bn: "অঙ্গীকার ভিত্তিক দান: এই অপশনে এখনই রশিদ তৈরি হবে এবং আমাদের স্বেচ্ছাসেবক টিম আপনার সাথে যোগাযোগ করবে।",
    en: "Pledged Donation: Generates a pledge receipt immediately, and our volunteer coordination team will follow up with you.",
  },
};

export function DonatePage() {
  useTranslationVersion();
  const { slug } = useParams<{ slug?: string }>();
  const [searchParams] = useSearchParams();
  const { lang } = useApp();
  const t = usePageCopy("donate");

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
        throw new Error(
          t(
            "অনুগ্রহ করে সর্বনিম্ন ৳১০ বা তার বেশি পূর্ণ সংখ্যা দিন।",
            "Please enter a whole amount of at least BDT 10."
          )
        );
      }

      if (paymentMethod === "bangla_qr" && transactionRef.trim().length < 4) {
        throw new Error(
          t(
            "বাংলা QR পেমেন্টের পর অনুগ্রহ করে সঠিক ট্রানজেকশন আইডি (Transaction ID) দিন।",
            "Please enter the valid Transaction ID after completing your Bangla QR payment."
          )
        );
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
      setSubmitError(
        err instanceof Error
          ? lang === "en"
            ? instantTranslateBnToEn(err.message)
            : err.message
          : t("অনুদান সাবমিট করা যায়নি।", "Could not submit donation.")
      );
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
      setLookupError(
        err instanceof Error
          ? lang === "en"
            ? instantTranslateBnToEn(err.message)
            : err.message
          : t("তথ্য পাওয়া যায়নি।", "No records found.")
      );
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
            <span>
              {t(
                "কুরআনের আলোকে দান ও সমাজকল্যাণ তহবিল",
                "Quran-Guided Charity & Welfare Funds"
              )}
            </span>
          </div>
          <h1 className="font-bengali text-3xl sm:text-4xl font-bold text-[var(--text-primary)]">
            {t(
              "আপনার অনুদান ও সাদাকায়ে জারিয়া প্রদান করুন",
              "Contribute Your Donation & Sadaqah Jariyah"
            )}
          </h1>
          <p className="font-bengali text-sm text-[var(--text-secondary)]">
            {t(
              "যাকাত, সদকা, এতিম-বিধবা সহায়তা, কুরআন শিক্ষা ও দুর্যোগ ত্রাণে কুরআনের নির্ধারিত খাতে স্বচ্ছতার সাথে অনুদান নথিভুক্ত করুন।",
              "Transparently contribute Zakat, Sadaqah, orphan care, Quran education, and disaster relief across Quranically designated funds."
            )}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-5 py-3 text-right">
          <div className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
            {t("মোট গৃহীত তহবিল", "Total Raised")}
          </div>
          <div className="text-xl font-bold text-emerald-800 dark:text-[#E0CEBA]">
            {formatBdt(totalRaised, lang)}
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
                    {t(
                      "জাযাকাল্লাহু খাইরান! অনুদান রশিদ তৈরি হয়েছে",
                      "JazakAllahu Khayran! Donation Receipt Generated"
                    )}
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {t(
                      "Cloudflare D1 ডাটাবেসে নিরাপদে সংরক্ষিত হয়েছে",
                      "Securely saved to Cloudflare D1 database"
                    )}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/65 p-5 space-y-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-soft)]">
                  <span className="text-xs text-[var(--text-secondary)]">
                    {t("রশিদ নম্বর (Receipt)", "Receipt Number")}
                  </span>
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
                      <span>{copiedReceipt ? t("কপি হয়েছে", "Copied") : t("কপি", "Copy")}</span>
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-[var(--text-secondary)]">{t("তহবিল:", "Fund:")}</span>{" "}
                    <span className="font-bold">
                      {lang === "en" ? instantTranslateBnToEn(receipt.fund_title) : receipt.fund_title}
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--text-secondary)]">
                      {t("পরিমাণ:", "Amount:")}
                    </span>{" "}
                    <span className="font-bold">{formatBdt(receipt.amount, lang)}</span>
                  </div>
                  <div>
                    <span className="text-[var(--text-secondary)]">{t("দাতা:", "Donor:")}</span>{" "}
                    <span className="font-semibold">
                      {lang === "en" ? instantTranslateBnToEn(receipt.donor_name) : receipt.donor_name}
                    </span>
                  </div>
                  <div>
                    <span className="text-[var(--text-secondary)]">{t("মাধ্যম:", "Method:")}</span>{" "}
                    <span>{getPaymentMethodLabel(receipt.payment_method, lang)}</span>
                  </div>
                  <div>
                    <span className="text-[var(--text-secondary)]">
                      {t("স্ট্যাটাস:", "Status:")}
                    </span>{" "}
                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-800 dark:bg-white/10 dark:text-[#E0CEBA]">
                      {getPaymentStatusLabel(receipt.payment_status, lang)}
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
                  {t("আরেকটি অনুদান দিন", "Make Another Donation")}
                </button>
                <Link to="/activities" className="btn-logo-outline rounded-xl px-5 py-2.5 text-sm">
                  {t("কার্যক্রম দেখুন", "View Activities")}
                </Link>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleSubmitDonation}
              toolname="submit_donation_pledge"
              tooldescription="Record a donation or recurring Sadaqah pledge into an active Amilus Salihat Quran-grounded welfare fund."
              className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] backdrop-blur-sm p-6 sm:p-8 space-y-6 shadow-sm"
            >
              <div>
                <label
                  htmlFor="donate-fund-select"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                >
                  {t("১. অনুদান তহবিল নির্বাচন করুন *", "1. Select Donation Fund *")}
                </label>
                <select
                  id="donate-fund-select"
                  name="fund_slug"
                  value={selectedSlug}
                  onChange={(e) => setSelectedSlug(e.target.value)}
                  toolparamdescription="Slug of the target Quran-grounded donation fund."
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm font-medium"
                >
                  {funds.map((f) => (
                    <option key={f.id} value={f.slug}>
                      {lang === "en" ? f.title_en : f.title_bn} ({t("সূরা", "Surah")}{" "}
                      {localizeDigits(f.quran_ref, lang)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                  {t("২. অনুদানের ধরন (Frequency)", "2. Donation Frequency")}
                </label>
                <div className="grid grid-cols-3 gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-1">
                  {[
                    { key: "one_time", bn: "এককালীন", en: "One-Time" },
                    { key: "daily", bn: "দৈনিক (নিয়মিত)", en: "Daily (Recurring)" },
                    { key: "monthly", bn: "মাসিক (নিয়মিত)", en: "Monthly (Recurring)" },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setFrequency(opt.key as DonationFrequency)}
                      className={`rounded-lg py-2 text-xs font-semibold cursor-pointer ${
                        frequency === opt.key ? "btn-logo" : "text-[var(--text-secondary)]"
                      }`}
                    >
                      {t(opt.bn, opt.en)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                  {t("৩. অনুদানের পরিমাণ (৳) *", "3. Donation Amount (BDT) *")}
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
                      {formatBdt(val, lang)}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-[var(--text-secondary)]">
                    {lang === "en" ? "BDT" : "৳"}
                  </span>
                  <input
                    id="donate-amount"
                    name="amount"
                    type="number"
                    min={10}
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder={t("অন্য পরিমাণ লিখুন", "Enter custom amount")}
                    aria-label={t("অনুদানের পরিমাণ", "Donation amount in BDT")}
                    toolparamdescription="Donation amount in Bangladeshi Taka (minimum 10)."
                    className={`w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] py-2.5 ${
                      lang === "en" ? "pl-14" : "pl-9"
                    } pr-3.5 text-sm font-semibold`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="donate-donor-name"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    {t("দাতার নাম (ঐচ্ছিক)", "Donor Name (Optional)")}
                  </label>
                  <input
                    id="donate-donor-name"
                    name="donor_name"
                    type="text"
                    value={donorName}
                    onChange={(e) => setDonorName(e.target.value)}
                    placeholder={t("আপনার নাম বা নাম প্রকাশে অনিচ্ছুক", "Your name or remain anonymous")}
                    toolparamdescription="Optional donor name (defaults to anonymous if blank)."
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="donate-donor-contact"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    {t("মোবাইল নম্বর / ইমেইল *", "Mobile Number / Email *")}
                  </label>
                  <input
                    id="donate-donor-contact"
                    name="donor_contact"
                    type="text"
                    required
                    value={donorContact}
                    onChange={(e) => setDonorContact(e.target.value)}
                    placeholder={t("017XXXXXXXX বা email@example.com", "017XXXXXXXX or email@example.com")}
                    toolparamdescription="Donor phone number or email address for receipt lookup."
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className={paymentMethod === "bangla_qr" ? "sm:col-span-2" : ""}>
                  <label
                    htmlFor="donate-payment-method"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                  >
                    {t("পেমেন্ট মাধ্যম", "Payment Method")}
                  </label>
                  <select
                    id="donate-payment-method"
                    name="payment_method"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    toolparamdescription="Payment method: bkash, nagad, rocket, bangla_qr, bank, or pledge."
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                  >
                    {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                      <option key={m} value={m}>
                        {getPaymentMethodLabel(m, lang)}
                      </option>
                    ))}
                  </select>
                </div>
                {paymentMethod !== "bangla_qr" && (
                  <div>
                    <label
                      htmlFor="donate-transaction-ref"
                      className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                    >
                      {t("ট্রানজেকশন আইডি / রেফারেন্স (ঐচ্ছিক)", "Transaction ID / Reference (Optional)")}
                    </label>
                    <input
                      id="donate-transaction-ref"
                      name="transaction_ref"
                      type="text"
                      value={transactionRef}
                      onChange={(e) => setTransactionRef(e.target.value)}
                      placeholder={t("যেমন: TrxID 9X7A...", "e.g. TrxID 9X7A...")}
                      toolparamdescription="Optional payment transaction ID or reference code."
                      className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                    />
                  </div>
                )}
              </div>

              {paymentMethod === "bangla_qr" ? (
                <Suspense
                  fallback={
                    <div className="h-64 animate-pulse rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/70" />
                  }
                >
                  <BanglaQrPaymentCard
                    lang={lang}
                    t={t}
                    fundSlug={activeFund?.slug || ""}
                    fundTitle={activeFund ? (lang === "en" ? activeFund.title_en : activeFund.title_bn) : ""}
                    amount={amount}
                    donorContact={donorContact}
                    transactionRef={transactionRef}
                    onTransactionRefChange={setTransactionRef}
                    txRequired
                  />
                </Suspense>
              ) : (
                <div className="rounded-xl bg-[var(--bg-subtle)]/70 px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                  {t(PAYMENT_INSTRUCTIONS[paymentMethod].bn, PAYMENT_INSTRUCTIONS[paymentMethod].en)}
                </div>
              )}

              <div>
                <label
                  htmlFor="donate-note"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  {t("দোয়া বা বিশেষ নোট (ঐচ্ছিক)", "Dua or Special Note (Optional)")}
                </label>
                <textarea
                  id="donate-note"
                  name="note"
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t(
                    "যেকোনো নির্দেশনা বা সাদাকায়ে জারিয়ার উদ্দেশ্য লিখুন...",
                    "Write any instructions or intention for this Sadaqah..."
                  )}
                  toolparamdescription="Optional dua or special intention note."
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
                {submitting
                  ? t("সংরক্ষণ হচ্ছে...", "Saving...")
                  : t("অনুদান নিশ্চিত করুন ও রশিদ নিন", "Confirm Donation & Get Receipt")}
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
                  <span>{t("কুরআনিক দলীল ও তহবিল তথ্য", "Quranic Evidence & Fund Details")}</span>
                </span>
                <Link
                  to={toQuranVersePath(activeFund.quran_ref)}
                  className="font-semibold text-emerald-700 hover:underline dark:text-[#E0CEBA]"
                >
                  {t("সূরা", "Surah")} {localizeDigits(activeFund.quran_ref, lang)}{" "}
                  {t("পড়ুন →", "Read →")}
                </Link>
              </div>

              <h2 className="font-bengali text-xl font-bold text-[var(--text-primary)]">
                {lang === "en" ? activeFund.title_en : activeFund.title_bn}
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
                  {lang === "en"
                    ? `"${instantTranslateBnToEn(activeFund.quran_ayah_bn)}"`
                    : `“${activeFund.quran_ayah_bn}”`}
                </p>
              )}

              <p className="font-bengali text-sm text-[var(--text-secondary)] leading-relaxed">
                {lang === "en"
                  ? activeFund.description_en || activeFund.description_bn
                  : activeFund.description_bn}
              </p>

              <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/70 p-3 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                  <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-[#E0CEBA]" />
                  <span>
                    {t("স্বচ্ছতা ও আমানতদারিতা নীতি", "Transparency & Stewardship Policy")}
                  </span>
                </div>
                <p className="text-[var(--text-secondary)] leading-relaxed">
                  {t(
                    "প্রতিটি তহবিলের অর্থ কুরআনের নির্ধারিত খাত অনুযায়ী (যাকাতের জন্য ৯:৬০) পৃথকভাবে সংরক্ষণ ও ব্যয় করা হয়।",
                    "Every fund is maintained and distributed separately according to Quranic stewardship rules (9:60 for Zakat)."
                  )}
                </p>
              </div>
            </div>
          )}

          {/* Receipt & Donation History Lookup */}
          <div className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] backdrop-blur-sm p-6 space-y-4 shadow-sm">
            <div className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-emerald-700 dark:text-[#E0CEBA]" />
              <h3 className="font-bengali text-lg font-bold text-[var(--text-primary)]">
                {t(
                  "আপনার অনুদানের ইতিহাস ও রশিদ দেখুন",
                  "Check Your Donation History & Receipts"
                )}
              </h3>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              {t(
                "পূর্বে যে মোবাইল নম্বর বা ইমেইল দিয়ে অনুদান দিয়েছেন, সেটি লিখে আপনার রশিদ ও যাচাইয়ের অবস্থা দেখুন।",
                "Enter the phone number or email you used previously to look up your receipts and verification status."
              )}
            </p>

            <form
              onSubmit={handleLookup}
              toolname="lookup_donation_receipt"
              tooldescription="Look up previous donation receipts and verification statuses using a donor phone number or email address."
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" />
                <input
                  name="contact"
                  type="text"
                  required
                  value={lookupContact}
                  onChange={(e) => setLookupContact(e.target.value)}
                  placeholder={t("মোবাইল বা ইমেইল...", "Phone or email...")}
                  aria-label={t("দাতার মোবাইল বা ইমেইল", "Donor phone number or email")}
                  toolparamdescription="Phone number or email address used during donation."
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] py-2 pl-9 pr-3 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={lookingUp}
                className="btn-logo rounded-xl px-4 py-2 text-xs cursor-pointer"
              >
                {lookingUp ? "..." : t("খুঁজুন", "Search")}
              </button>
            </form>

            {lookupError && (
              <p className="text-xs text-rose-600 dark:text-[#E0CEBA]">{lookupError}</p>
            )}

            {lookupResults !== null && (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {lookupResults.length === 0 ? (
                  <p className="text-xs text-[var(--text-secondary)]">
                    {t(
                      "এই নম্বর বা ইমেইলে এখনো কোনো অনুদান পাওয়া যায়নি।",
                      "No donations found for this phone number or email yet."
                    )}
                  </p>
                ) : (
                  lookupResults.map((row) => (
                    <div
                      key={row.receipt_no}
                      className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between font-bold">
                        <span className="font-mono">{row.receipt_no}</span>
                        <span>{formatBdt(row.amount ?? 0, lang)}</span>
                      </div>
                      <div className="flex items-center justify-between text-[var(--text-secondary)]">
                        <span className="truncate">
                          {lang === "en"
                            ? instantTranslateBnToEn(row.fund_title ?? "")
                            : row.fund_title}
                        </span>
                        <span className="shrink-0">
                          {row.payment_status
                            ? getPaymentStatusLabel(row.payment_status, lang)
                            : ""}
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
            {t("সকল অনুদান তহবিলসমূহ", "All Donation Funds")} (
            {localizeDigits(funds.length, lang)}
            {t("টি", "")})
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            {t(
              "যেকোনো তহবিল নির্বাচন করে সরাসরি দান করতে পারেন।",
              "Select any fund below to contribute directly."
            )}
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
