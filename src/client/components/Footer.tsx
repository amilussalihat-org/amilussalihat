import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Mail, Send } from "lucide-react";
import {
  DEFAULT_SOCIAL_LINKS,
  displayEmailAddress,
  type SocialLinksSettings,
} from "../../shared/site-settings";
import { useApp, usePageCopy } from "../context/AppContext";
import { apiFetch } from "../lib/api";
import { getPublicSiteSettings } from "../lib/home-bootstrap";
import { instantTranslateBnToEnCached } from "../lib/translate-runtime";
import {
  FacebookIcon,
  TelegramIcon,
  WhatsAppIcon,
  YouTubeIcon,
} from "./SocialIcons";

export function Footer() {
  const { lang, user, navPages } = useApp();
  const t = usePageCopy("footer");
  const [email, setEmail] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [socialLinks, setSocialLinks] = useState<SocialLinksSettings>(DEFAULT_SOCIAL_LINKS);

  useEffect(() => {
    let cancelled = false;
    getPublicSiteSettings()
      .then((res) => {
        if (!cancelled && res?.socialLinks) {
          setSocialLinks(res.socialLinks);
        }
      })
      .catch(() => {});

    const onUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<SocialLinksSettings>).detail;
      if (detail) setSocialLinks(detail);
    };
    window.addEventListener("amilus:social-links-updated", onUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener("amilus:social-links-updated", onUpdated);
    };
  }, []);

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
    <footer className="below-fold-section mt-16 border-t-2 border-emerald-700/15 dark:border-[#E0CEBA]/20 bg-[var(--bg-surface)]">
      <div className="mx-auto max-w-7xl px-4 pt-10 pb-20 sm:px-6 sm:pb-16 lg:px-8 lg:py-12 lg:pb-8">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-12">
          {/* Brand */}
          <div className="sm:col-span-2 lg:col-span-4 space-y-3">
            <div className="flex items-center gap-3">
              <img
                src="/logo-96.webp?v=3"
                alt="আমিলুস সালিহাত — Amilus Salihat"
                width={44}
                height={44}
                loading="lazy"
                decoding="async"
                className="h-10 w-10 shrink-0 object-contain drop-shadow-sm"
              />
              <div className="notranslate" translate="no">
                <h3 lang="bn" className="font-bengali text-lg font-bold text-[var(--text-primary)]">
                  আমিলুস সালিহাত
                </h3>
                <p lang="en" className="text-xs uppercase tracking-wider text-amber-700 dark:text-[#E0CEBA]">
                  Amilus Salihat
                </p>
              </div>
            </div>
            <p className="font-bengali text-sm leading-relaxed text-[var(--text-secondary)]">
              {t(
                "পবিত্র কুরআনের আলোকে নৈতিক ও কল্যাণমুখী আদর্শ সমাজ বিনির্মাণ, শব্দে শব্দে কুরআন অধ্যয়ন এবং এতিম-অসহায় ও মানবকল্যাণমূলক সামাজিক কার্যক্রম পরিচালনার একটি অলাভজনক ডিজিটাল প্ল্যাটফর্ম।",
                "A non-profit digital platform dedicated to building an ethical and compassionate society guided by the Noble Quran through word-by-word Quran literacy, orphan care, and humanitarian social welfare."
              )}
            </p>
            <div
              data-testid="footer-social-links"
              aria-label={t("সোশ্যাল মিডিয়া ও যোগাযোগ", "Social Media & Contact")}
              className="flex flex-wrap items-center gap-2 pt-1"
            >
              {socialLinks.facebook_url && (
                <a
                  href={socialLinks.facebook_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Facebook"
                  title="Facebook"
                  data-testid="footer-social-facebook"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] transition-all hover:-translate-y-0.5 hover:border-emerald-600/50 hover:text-emerald-700 dark:hover:border-[#E0CEBA]/60 dark:hover:text-[#E0CEBA]"
                >
                  <FacebookIcon />
                </a>
              )}
              {socialLinks.youtube_url && (
                <a
                  href={socialLinks.youtube_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="YouTube"
                  title="YouTube"
                  data-testid="footer-social-youtube"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] transition-all hover:-translate-y-0.5 hover:border-emerald-600/50 hover:text-emerald-700 dark:hover:border-[#E0CEBA]/60 dark:hover:text-[#E0CEBA]"
                >
                  <YouTubeIcon />
                </a>
              )}
              {socialLinks.whatsapp_url && (
                <a
                  href={socialLinks.whatsapp_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="WhatsApp"
                  title="WhatsApp"
                  data-testid="footer-social-whatsapp"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] transition-all hover:-translate-y-0.5 hover:border-emerald-600/50 hover:text-emerald-700 dark:hover:border-[#E0CEBA]/60 dark:hover:text-[#E0CEBA]"
                >
                  <WhatsAppIcon />
                </a>
              )}
              {socialLinks.telegram_url && (
                <a
                  href={socialLinks.telegram_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Telegram"
                  title="Telegram"
                  data-testid="footer-social-telegram"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] transition-all hover:-translate-y-0.5 hover:border-emerald-600/50 hover:text-emerald-700 dark:hover:border-[#E0CEBA]/60 dark:hover:text-[#E0CEBA]"
                >
                  <TelegramIcon />
                </a>
              )}
              {socialLinks.email && (
                <a
                  href={socialLinks.email}
                  aria-label={`Email (${displayEmailAddress(socialLinks.email)})`}
                  title={displayEmailAddress(socialLinks.email) || "Email"}
                  data-testid="footer-social-email"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] transition-all hover:-translate-y-0.5 hover:border-emerald-600/50 hover:text-emerald-700 dark:hover:border-[#E0CEBA]/60 dark:hover:text-[#E0CEBA]"
                >
                  <Mail className="h-4 w-4" />
                </a>
              )}
            </div>
          </div>

          {/* Welfare & Society Links */}
          <div className="lg:col-span-2 space-y-3">
            <h4 className="font-bengali text-xs font-bold uppercase tracking-wider text-emerald-900 dark:text-[#E0CEBA]">
              {t("সমাজকল্যাণ ও কার্যক্রম", "Social Welfare")}
            </h4>
            <ul className="space-y-2 text-sm text-[var(--text-secondary)] font-bengali">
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
          <div className="lg:col-span-2 space-y-3">
            <h4 className="font-bengali text-xs font-bold uppercase tracking-wider text-emerald-900 dark:text-[#E0CEBA]">
              {t("কুরআন ও প্ল্যাটফর্ম", "Quran & Platform")}
            </h4>
            <ul className="space-y-2 text-sm text-[var(--text-secondary)] font-bengali">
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
              {navPages
                .filter((p) => Number(p.show_in_footer) === 1)
                .map((page) => (
                  <li key={page.slug}>
                    <Link
                      to={`/p/${page.slug}`}
                      className="hover:text-emerald-700 dark:hover:text-[#E0CEBA] transition-colors"
                    >
                      {lang === "en" ? page.title_en || page.title_bn : page.title_bn || page.title_en}
                    </Link>
                  </li>
                ))}
              {user?.role === "admin" && (
                <li>
                  <Link to="/admin" className="hover:text-emerald-700 dark:hover:text-[#E0CEBA] transition-colors">
                    {t("অ্যাডমিন ড্যাশবোর্ড", "Admin Dashboard")}
                  </Link>
                </li>
              )}
            </ul>
          </div>

          {/* Newsletter Form */}
          <div className="sm:col-span-2 lg:col-span-4 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/65 p-4 space-y-3">
            <h4 className="font-bengali text-xs font-bold uppercase tracking-wider text-emerald-900 dark:text-[#E0CEBA]">
              {t("নিউজলেটার সাবস্ক্রিপশন", "Newsletter Subscription")}
            </h4>
            <p className="font-bengali text-xs leading-relaxed text-[var(--text-secondary)]">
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
                  placeholder={t("আপনার ইমেইল দিন...", "your@email.com")}
                  aria-label={t("নিউজলেটার ইমেইল", "Newsletter email address")}
                  toolparamdescription="Subscriber email address."
                  className="font-bengali w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] py-2 pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-emerald-600 dark:focus:border-white/50 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="btn-logo inline-flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-2 text-sm disabled:opacity-60 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{submitting ? "..." : t("যুক্ত হোন", "Subscribe")}</span>
              </button>
            </form>
            {statusMessage && (
              <p className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-[#E0CEBA]">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{lang === "en" ? instantTranslateBnToEnCached(statusMessage) : statusMessage}</span>
              </p>
            )}
            {error && <p className="text-xs text-rose-600 dark:text-[#E0CEBA]">{error}</p>}
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-2.5 border-t border-[var(--border-soft)] pt-6 text-xs text-[var(--text-secondary)] lg:flex-row lg:pr-16">
          <p className="text-center lg:text-left leading-relaxed">
            <span>
              © {new Date().getFullYear()} {t("আমিলুস সালিহাত (Amilus Salihat)", "Amilus Salihat")}.{" "}
              {t("All rights reserved.", "All rights reserved.", "copyright_suffix")}
            </span>
            <span className="hidden sm:inline mx-2 opacity-40">•</span>
            <span className="block sm:inline mt-1 sm:mt-0">
              Designed &amp; Developed by{" "}
              <a
                href="https://www.upwork.com/freelancers/~01e6f18d96f1c7294f"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-emerald-700 hover:underline dark:text-[#E0CEBA]"
              >
                Alam M
              </a>
            </span>
          </p>
          <p className="text-center lg:text-right leading-relaxed">
            <span className="font-arabic text-sm text-emerald-800 dark:text-[#E0CEBA]" dir="rtl" lang="ar">
              إِنَّ ٱلَّذِينَ ءَامَنُوا۟ وَعَمِلُوا۟ ٱلصَّـٰلِحَـٰتِ
            </span>
            <span className="mx-1.5 opacity-45">—</span>
            <span>{t("Faith & Righteous Action", "Faith & Righteous Action", "footer_motto")}</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
