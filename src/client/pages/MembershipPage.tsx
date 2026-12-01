import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  Bookmark,
  CheckCircle2,
  Crown,
  LogIn,
  Mail,
  Shield,
  Sparkles,
  Trash2,
  UserPlus,
} from "lucide-react";
import type { MemberBookmark, MemberProfile, MembershipTier } from "../../shared/types";
import { toBengaliDigits } from "../../shared/transliteration";
import { useApp } from "../context/AppContext";
import { apiFetch } from "../lib/api";

const TIERS: Array<{
  id: MembershipTier;
  titleBn: string;
  titleEn: string;
  priceLabel: string;
  features: string[];
}> = [
  {
    id: "free",
    titleBn: "ফ্রি পাঠক (Free Reader)",
    titleEn: "Community Member",
    priceLabel: "চিরতরে ফ্রি / Free",
    features: [
      "সম্পূর্ণ কুরআন ও শব্দে শব্দে অনুবাদ পাঠ",
      "ক্লাউড সিঙ্কড আয়াত বুকমার্ক",
      "সাপ্তাহিক বাংলা ও ইংরেজি রিফ্লেকশন নিউজলেটার",
    ],
  },
  {
    id: "supporter",
    titleBn: "সহযোগী সদস্য (Supporter)",
    titleEn: "Dawah Supporter",
    priceLabel: "Extensible Tier",
    features: [
      "ফ্রি মেম্বারের সকল সুবিধা",
      "গবেষণা ও বাংলা শব্দার্থ মানোন্নয়ন প্রকল্পে সহায়তা",
      "আগামী পেমেন্ট গেটওয়ে / রিকারিং সাপোর্টের জন্য প্রস্তুত",
    ],
  },
  {
    id: "patron",
    titleBn: "পৃষ্ঠপোষক (Patron)",
    titleEn: "Benefactor Patron",
    priceLabel: "Extensible Tier",
    features: [
      "সকল প্রিমিয়াম কুরআন স্টাডি টুলস ও অগ্রাধিকার অ্যাক্সেস",
      "নতুন তাফসীর ও প্রবন্ধ প্রকাশে প্রত্যক্ষ অবদান",
      "SSLCommerz / bKash / Stripe ইন্টিগ্রেশন-রেডি মেটাডাটা",
    ],
  },
];

export function MembershipPage() {
  const { user, refreshAuth, logout } = useApp();

  // Newsletter form state
  const [subEmail, setSubEmail] = useState("");
  const [subName, setSubName] = useState("");
  const [subLang, setSubLang] = useState<"bn" | "en" | "both">("bn");
  const [subResult, setSubResult] = useState<string | null>(null);
  const [subError, setSubError] = useState<string | null>(null);
  const [subLoading, setSubLoading] = useState(false);

  // Auth form state
  const [authTab, setAuthTab] = useState<"login" | "register">("register");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [selectedTier, setSelectedTier] = useState<MembershipTier>("free");
  const [subscribeToo, setSubscribeToo] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Member profile & bookmarks state
  const [bookmarks, setBookmarks] = useState<MemberBookmark[]>([]);
  const [profileName, setProfileName] = useState("");
  const [profileBio, setProfileBio] = useState("");
  const [profileTier, setProfileTier] = useState<MembershipTier>("free");
  const [profileSaved, setProfileSaved] = useState(false);

  useEffect(() => {
    if (user) {
      setProfileName(user.full_name);
      setProfileBio(user.bio ?? "");
      setProfileTier(user.membership_tier);
      apiFetch<{ bookmarks: MemberBookmark[] }>("/api/member/bookmarks")
        .then((res) => setBookmarks(res.bookmarks))
        .catch(() => setBookmarks([]));
    }
  }, [user]);

  async function handleNewsletterSubmit(e: FormEvent) {
    e.preventDefault();
    setSubLoading(true);
    setSubError(null);
    setSubResult(null);
    try {
      const res = await apiFetch<{ message: string }>("/api/subscribers", {
        method: "POST",
        body: JSON.stringify({
          email: subEmail,
          name: subName,
          preferred_language: subLang,
          source: "membership_page",
        }),
      });
      setSubResult(res.message);
      setSubEmail("");
      setSubName("");
    } catch (err) {
      setSubError(err instanceof Error ? err.message : "Failed to subscribe.");
    } finally {
      setSubLoading(false);
    }
  }

  async function handleAuthSubmit(e: FormEvent) {
    e.preventDefault();
    setAuthSubmitting(true);
    setAuthError(null);
    try {
      if (authTab === "register") {
        await apiFetch<{ user: MemberProfile }>("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({
            email,
            full_name: fullName,
            password,
            membership_tier: selectedTier,
            subscribe_newsletter: subscribeToo,
          }),
        });
      } else {
        await apiFetch<{ user: MemberProfile }>("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
      }
      await refreshAuth();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleProfileSave(e: FormEvent) {
    e.preventDefault();
    setProfileSaved(false);
    await apiFetch<{ user: MemberProfile }>("/api/member/profile", {
      method: "PATCH",
      body: JSON.stringify({
        full_name: profileName,
        bio: profileBio,
        membership_tier: profileTier,
      }),
    });
    await refreshAuth();
    setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 2500);
  }

  async function removeBookmark(verseKey: string) {
    await apiFetch(`/api/member/bookmarks/${encodeURIComponent(verseKey)}`, {
      method: "DELETE",
    });
    setBookmarks((prev) => prev.filter((b) => b.verse_key !== verseKey));
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-12">
      <div className="space-y-2 border-b border-[var(--border-soft)] pb-6">
        <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-[#E0CEBA]">
          <Sparkles className="h-4 w-4" />
          <span>সদস্যপদ ও নিউজলেটার (Membership &amp; Subscriptions)</span>
        </div>
        <h1 className="font-bengali text-3xl sm:text-4xl font-bold text-[var(--text-primary)]">
          আমিলুস সালিহাত কমিউনিটিতে যুক্ত হোন
        </h1>
        <p className="font-bengali text-sm text-[var(--text-secondary)] max-w-2xl">
          সদস্য অ্যাকাউন্ট তৈরি করে আপনার পঠিত আয়াতের বুকমার্ক ক্লাউডে (Cloudflare D1) সংরক্ষণ করুন
          অথবা নিউজলেটারে সাবস্ক্রাইব করুন।
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Member Auth or Profile Dashboard */}
        <div className="lg:col-span-7 space-y-6">
          {user ? (
            <div className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-soft)] pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-bengali text-2xl font-bold text-[var(--text-primary)]">
                      স্বাগতম, {user.full_name}
                    </h2>
                    <span className="rounded-full bg-emerald-700/10 px-2.5 py-0.5 text-xs font-bold uppercase text-emerald-800 dark:border dark:border-white/20 dark:bg-white/10 dark:text-[#E0CEBA]">
                      {user.membership_tier} ({user.membership_status})
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] mt-1">{user.email}</p>
                </div>

                <div className="flex items-center gap-2">
                  {user.role === "admin" && (
                    <Link
                      to="/admin"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-800 dark:border dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]"
                    >
                      <Shield className="h-3.5 w-3.5" />
                      <span>Admin Panel</span>
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="rounded-xl border border-[var(--border-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-rose-600 dark:hover:text-[#E0CEBA] cursor-pointer"
                  >
                    Sign Out
                  </button>
                </div>
              </div>

              {user.id !== null && (
                <form onSubmit={handleProfileSave} className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                        পূর্ণ নাম (Full Name)
                      </label>
                      <input
                        type="text"
                        required
                        value={profileName}
                        onChange={(e) => setProfileName(e.target.value)}
                        className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                        সদস্য স্তর (Membership Tier)
                      </label>
                      <select
                        value={profileTier}
                        onChange={(e) => setProfileTier(e.target.value as MembershipTier)}
                        className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                      >
                        <option value="free">Free Reader (Active)</option>
                        <option value="supporter">Supporter (Pending Billing Hook)</option>
                        <option value="patron">Patron (Pending Billing Hook)</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      সংক্ষিপ্ত পরিচিতি / লক্ষ্য (Study Note / Bio)
                    </label>
                    <textarea
                      rows={2}
                      value={profileBio}
                      onChange={(e) => setProfileBio(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="submit"
                      className="btn-logo rounded-xl px-4 py-2 text-xs cursor-pointer"
                    >
                      প্রোফাইল সংরক্ষণ করুন
                    </button>
                    {profileSaved && (
                      <span className="text-xs font-medium text-emerald-700 dark:text-[#E0CEBA]">
                        ✓ প্রোফাইল D1-এ আপডেট হয়েছে
                      </span>
                    )}
                  </div>
                </form>
              )}

              {/* Saved D1 Bookmarks */}
              <div className="space-y-3 pt-4 border-t border-[var(--border-soft)]">
                <h3 className="font-bengali text-base font-bold flex items-center gap-2">
                  <Bookmark className="h-4 w-4 text-amber-600 dark:text-[#E0CEBA]" />
                  <span>আপনার সংরক্ষিত আয়াতসমূহ ({toBengaliDigits(bookmarks.length)})</span>
                </h3>
                {bookmarks.length === 0 ? (
                  <p className="text-xs text-[var(--text-secondary)]">
                    এখনো কোনো আয়াত বুকমার্ক করেননি। কুরআন পাঠের সময় যেকোনো আয়াতে বুকমার্ক বাটনে ক্লিক
                    করুন।
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {bookmarks.map((bm) => (
                      <div
                        key={bm.verse_key}
                        className="flex items-center justify-between rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5"
                      >
                        <Link
                          to={`/surah/${bm.surah_number}?ayah=${bm.ayah_number}`}
                          className="text-sm font-semibold text-emerald-700 hover:underline dark:text-[#E0CEBA]"
                        >
                          {bm.note || `Surah ${bm.surah_number}`} ({bm.verse_key})
                        </Link>
                        <button
                          type="button"
                          onClick={() => void removeBookmark(bm.verse_key)}
                          className="text-[var(--text-secondary)] hover:text-rose-600 dark:hover:text-[#E0CEBA] cursor-pointer"
                          aria-label={`Remove bookmark ${bm.verse_key}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 sm:p-8 space-y-6">
              <div className="flex rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab("register");
                    setAuthError(null);
                  }}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold cursor-pointer ${
                    authTab === "register"
                      ? "btn-logo"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  <UserPlus className="h-4 w-4" />
                  <span>নতুন সদস্য নিবন্ধন (Register)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab("login");
                    setAuthError(null);
                  }}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold cursor-pointer ${
                    authTab === "login"
                      ? "btn-logo"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  <LogIn className="h-4 w-4" />
                  <span>সাইন ইন (Sign In)</span>
                </button>
              </div>

              <form onSubmit={handleAuthSubmit} className="space-y-4">
                {authTab === "register" && (
                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      পূর্ণ নাম (Full Name)
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="আপনার নাম লিখুন"
                      className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    ইমেইল (Email Address)
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    পাসওয়ার্ড (Password)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={authTab === "register" ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="কমপক্ষে ৮ অক্ষরের পাসওয়ার্ড"
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                  />
                </div>

                {authTab === "register" && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                        সদস্যপদ স্তর নির্বাচন (Membership Tier)
                      </label>
                      <select
                        value={selectedTier}
                        onChange={(e) => setSelectedTier(e.target.value as MembershipTier)}
                        className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                      >
                        <option value="free">Free Reader (Active immediately)</option>
                        <option value="supporter">Supporter (Extensible tier)</option>
                        <option value="patron">Patron (Extensible tier)</option>
                      </select>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={subscribeToo}
                        onChange={(e) => setSubscribeToo(e.target.checked)}
                      />
                      <span>সাপ্তাহিক নিউজলেটারেও যুক্ত হতে চাই</span>
                    </label>
                  </>
                )}

                {authError && (
                  <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:border dark:border-white/30 dark:bg-white/10 dark:text-[#E0CEBA]">
                    {authError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="btn-logo w-full rounded-xl py-3 text-sm disabled:opacity-60 cursor-pointer"
                >
                  {authSubmitting
                    ? "প্রক্রিয়াধীন..."
                    : authTab === "register"
                    ? "সদস্য অ্যাকাউন্ট তৈরি করুন"
                    : "সাইন ইন করুন"}
                </button>
              </form>
            </div>
          )}
        </div>

        {/* Right: Newsletter Subscription Card */}
        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700 dark:border dark:border-white/20 dark:bg-white/10 dark:text-[#E0CEBA]">
                <Mail className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-bengali text-xl font-bold">নিউজলেটার সাবস্ক্রিপশন</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Direct D1 Email Subscription
                </p>
              </div>
            </div>

            <p className="font-bengali text-sm text-[var(--text-secondary)] leading-relaxed">
              প্রতি সপ্তাহে নির্বাচিত কুরআনের আয়াতের শব্দার্থ, তাফসীর ও নতুন প্রবন্ধের নোটিফিকেশন
              পেতে সাবস্ক্রাইব করুন।
            </p>

            <form onSubmit={handleNewsletterSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  নাম (ঐচ্ছিক / Name)
                </label>
                <input
                  type="text"
                  value={subName}
                  onChange={(e) => setSubName(e.target.value)}
                  placeholder="আপনার নাম"
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  ইমেইল (Email)
                </label>
                <input
                  type="email"
                  required
                  value={subEmail}
                  onChange={(e) => setSubEmail(e.target.value)}
                  placeholder="reader@example.com"
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  পছন্দের ভাষা (Preferred Language)
                </label>
                <select
                  value={subLang}
                  onChange={(e) => setSubLang(e.target.value as "bn" | "en" | "both")}
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                >
                  <option value="bn">বাংলা (Bengali)</option>
                  <option value="en">English</option>
                  <option value="both">বাংলা ও ইংরেজি উভয়ই (Both)</option>
                </select>
              </div>

              {subResult && (
                <p className="flex items-center gap-2 rounded-xl bg-emerald-700/10 px-3 py-2.5 text-xs font-medium text-emerald-800 dark:border dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{subResult}</span>
                </p>
              )}

              {subError && (
                <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:border dark:border-white/30 dark:bg-white/10 dark:text-[#E0CEBA]">
                  {subError}
                </p>
              )}

              <button
                type="submit"
                disabled={subLoading}
                className="btn-cta w-full rounded-xl py-3 text-sm disabled:opacity-60 cursor-pointer"
              >
                {subLoading ? "সংরক্ষণ হচ্ছে..." : "নিউজলেটারে সাবস্ক্রাইব করুন"}
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Extensible Membership Tiers Overview */}
      <section className="space-y-6 pt-4">
        <div className="space-y-1">
          <h2 className="font-bengali text-2xl font-bold flex items-center gap-2">
            <Crown className="h-6 w-6 text-amber-600 dark:text-[#E0CEBA]" />
            <span>মেম্বারশিপ স্তরসমূহ (Extensible Tiers Architecture)</span>
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            ভবিষ্যতে SSLCommerz, bKash বা Stripe পেমেন্ট গেটওয়ে সহজে যুক্ত করার জন্য D1 স্কিমা
            প্রস্তুত রয়েছে।
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {TIERS.map((tier) => (
            <div
              key={tier.id}
              className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-bengali text-lg font-bold">{tier.titleBn}</h3>
                <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border dark:border-white/20 dark:text-[#E0CEBA]">
                  {tier.priceLabel}
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">{tier.titleEn}</p>
              <ul className="space-y-2 text-sm text-[var(--text-secondary)]">
                {tier.features.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-[#E0CEBA] shrink-0 mt-0.5" />
                    <span className="font-bengali text-xs">{f}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
