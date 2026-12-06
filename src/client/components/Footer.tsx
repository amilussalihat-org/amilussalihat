import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Mail, Send } from "lucide-react";
import { useApp } from "../context/AppContext";
import { apiFetch } from "../lib/api";
import { instantTranslateBnToEn } from "../lib/auto-translate";

export function Footer() {
  const { lang, t } = useApp();
  const [email, setEmail] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleQuickSubscribe(e: FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await apiFetch<{ message: string }>("/api/subscribers", {
        method: "POST",
        body: JSON.stringify({
          email: email.trim(),
          preferred_language: lang,
          source: "footer",
        }),
      });
      setStatusMessage(res.message);
      setEmail("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Subscription failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <footer className="mt-16 border-t border-[var(--border-soft)] bg-[var(--bg-surface)]">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          {/* Brand */}
          <div className="md:col-span-4 space-y-3">
            <div className="flex items-center gap-3">
              <img
                src="/logo.jpg"
                alt={t("আমিলুস সালিহাত (Amilus Salihat) লোগো", "Amilus Salihat Logo")}
                width={44}
                height={44}
                className="h-10 w-10 shrink-0 rounded-xl object-cover shadow-sm ring-1 ring-amber-500/40 dark:ring-white/30"
              />
              <div>
                <h3 className="font-bengali text-lg font-bold text-[var(--text-primary)]">
                  {t("আমিলুস সালিহাত", "Amilus Salihat")}
                </h3>
                <p className="text-xs uppercase tracking-wider text-amber-700 dark:text-[#E0CEBA]">
                  {t("Amilus Salihat", "Faith & Righteous Action")}
                </p>
              </div>
            </div>
            <p className="font-bengali text-sm leading-relaxed text-[var(--text-secondary)]">
              {t(
                "পবিত্র কুরআনের আলোকে নৈতিক ও কল্যাণমুখী আদর্শ সমাজ বিনির্মাণ, শব্দে শব্দে কুরআন অধ্যয়ন এবং এতিম-অসহায় ও মানবকল্যাণমূলক সামাজিক কার্যক্রম পরিচালনার একটি অলাভজনক ডিজিটাল প্ল্যাটফর্ম।",
                "A non-profit digital platform dedicated to building an ethical and compassionate society guided by the Noble Quran through word-by-word Quran literacy, orphan care, and humanitarian social welfare."
              )}
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              Built on Cloudflare Workers &amp; D1 SQLite.
            </p>
          </div>

          {/* Welfare & Society Links */}
          <div className="md:col-span-2 space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
              {t("সমাজকল্যাণ (Welfare)", "Social Welfare")}
            </h4>
            <ul className="space-y-2 text-sm text-[var(--text-secondary)]">
              <li>
                <Link to="/activities" className="hover:text-emerald-700 dark:hover:text-[#E0CEBA] transition-colors">
                  {t("সামাজিক কার্যক্রম", "Social Activities")}
                </Link>
              </li>
              <li>
                <Link to="/donate" className="hover:text-emerald-700 dark:hover:text-[#E0CEBA] transition-colors">
                  {t("অনুদান তহবিলসমূহ", "Donation Funds")}
                </Link>
              </li>
              <li>
                <Link to="/donate/general?frequency=daily" className="hover:text-emerald-700 dark:hover:text-[#E0CEBA] transition-colors">
                  {t("নিয়মিত সাদাকা", "Daily Sadaqah")}
                </Link>
              </li>
              <li>
                <Link to="/articles" className="hover:text-emerald-700 dark:hover:text-[#E0CEBA] transition-colors">
                  {t("কুরআনিক সমাজ চিন্তা", "Quranic Reflections")}
                </Link>
              </li>
              <li>
                <Link to="/get-involved?tab=volunteer" className="hover:text-emerald-700 dark:hover:text-[#E0CEBA] transition-colors">
                  {t("স্বেচ্ছাসেবক আবেদন", "Volunteer Application")}
                </Link>
              </li>
            </ul>
          </div>

          {/* Quran & Links */}
          <div className="md:col-span-2 space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
              {t("কুরআন ও প্ল্যাটফর্ম", "Quran & Platform")}
            </h4>
            <ul className="space-y-2 text-sm text-[var(--text-secondary)]">
              <li>
                <Link to="/quran" className="hover:text-emerald-700 dark:hover:text-[#E0CEBA] transition-colors">
                  {t("সকল ১১৪ সূরা", "All 114 Surahs")}
                </Link>
              </li>
              <li>
                <Link to="/surah/1" className="hover:text-emerald-700 dark:hover:text-[#E0CEBA] transition-colors">
                  {t("সূরা আল-ফাতিহা (১)", "Surah Al-Fatihah (1)")}
                </Link>
              </li>
              <li>
                <Link to="/surah/16?ayah=90" className="hover:text-emerald-700 dark:hover:text-[#E0CEBA] transition-colors">
                  {t("সূরা আন-নাহল (১৬:৯০)", "Surah An-Nahl (16:90)")}
                </Link>
              </li>
              <li>
                <Link to="/get-involved" className="hover:text-emerald-700 dark:hover:text-[#E0CEBA] transition-colors">
                  {t("সদস্যপদ ও যুক্ত হোন", "Membership & Get Involved")}
                </Link>
              </li>
              <li>
                <Link to="/admin" className="hover:text-emerald-700 dark:hover:text-[#E0CEBA] transition-colors">
                  {t("অ্যাডমিন ড্যাশবোর্ড", "Admin Dashboard")}
                </Link>
              </li>
            </ul>
          </div>

          {/* Newsletter Form */}
          <div className="md:col-span-4 space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
              {t("নিউজলেটার সাবস্ক্রিপশন (Newsletter)", "Newsletter Subscription")}
            </h4>
            <p className="font-bengali text-xs text-[var(--text-secondary)]">
              {t(
                "সাপ্তাহিক কুরআনিক রিফ্লেকশন ও নতুন প্রবন্ধের আপডেট সরাসরি ইনবক্সে পেতে ইমেইল দিন।",
                "Enter your email to receive weekly Quranic reflections and updates directly in your inbox."
              )}
            </p>
            <form
              onSubmit={handleQuickSubscribe}
              toolname="subscribe_newsletter"
              tooldescription="Subscribe an email address to the Amilus Salihat weekly Quranic reflection newsletter."
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" />
                <input
                  name="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="your@email.com"
                  aria-label={t("নিউজলেটার ইমেইল", "Newsletter email address")}
                  toolparamdescription="Subscriber email address."
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] py-2 pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-emerald-600 dark:focus:border-white/50 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="btn-logo inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm disabled:opacity-60 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{submitting ? "..." : t("যুক্ত হোন", "Subscribe")}</span>
              </button>
            </form>
            {statusMessage && (
              <p className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-[#E0CEBA]">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{lang === "en" ? instantTranslateBnToEn(statusMessage) : statusMessage}</span>
              </p>
            )}
            {error && <p className="text-xs text-rose-600 dark:text-[#E0CEBA]">{error}</p>}
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-[var(--border-soft)] pt-6 text-xs text-[var(--text-secondary)] sm:flex-row">
          <p>
            © {new Date().getFullYear()} {t("আমিলুস সালিহাত (Amilus Salihat)", "Amilus Salihat")}. All rights reserved.
          </p>
          <p>إِنَّ ٱلَّذِينَ ءَامَنُوا۟ وَعَمِلُوا۟ ٱلصَّـٰلِحَـٰتِ — Faith &amp; Righteous Action</p>
        </div>
      </div>
    </footer>
  );
}
