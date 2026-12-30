import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  Crown,
  HeartHandshake,
  KeyRound,
  LogIn,
  Mail,
  Shield,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import type {
  AuthProvidersStatus,
  MemberBookmark,
  MemberProfile,
  MembershipTier,
  VolunteerRole,
} from "../../shared/types";
import {
  GoogleSignInButton,
  formatOAuthErrorMessage,
} from "../components/GoogleSignInButton";
import { useApp, usePageCopy } from "../context/AppContext";
import { apiFetch } from "../lib/api";
import {
  instantTranslateBnToEnCached as instantTranslateBnToEn,
  localizeDigits,
} from "../lib/translate-runtime";

const TIERS: Array<{
  id: MembershipTier;
  titleBn: string;
  titleEn: string;
  priceLabelBn: string;
  priceLabelEn: string;
  featuresBn: string[];
  featuresEn: string[];
}> = [
  {
    id: "free",
    titleBn: "ফ্রি পাঠক (Free Reader)",
    titleEn: "Free Reader",
    priceLabelBn: "চিরতরে ফ্রি",
    priceLabelEn: "Always Free",
    featuresBn: [
      "সম্পূর্ণ কুরআন ও শব্দে শব্দে অনুবাদ পাঠ",
      "ক্লাউড সিঙ্কড আয়াত বুকমার্ক",
      "সাপ্তাহিক বাংলা ও ইংরেজি রিফ্লেকশন নিউজলেটার",
    ],
    featuresEn: [
      "Full Quran reader with word-by-word meanings",
      "Cloud-synced verse bookmarks across devices",
      "Weekly English & Bengali reflection newsletter",
    ],
  },
  {
    id: "supporter",
    titleBn: "সহযোগী সদস্য (Supporter)",
    titleEn: "Dawah Supporter",
    priceLabelBn: "ঐচ্ছিক সহযোগী স্তর",
    priceLabelEn: "Extensible Tier",
    featuresBn: [
      "ফ্রি মেম্বারের সকল সুবিধা",
      "গবেষণা ও বাংলা শব্দার্থ মানোন্নয়ন প্রকল্পে সহায়তা",
      "আগামী পেমেন্ট গেটওয়ে / রিকারিং সাপোর্টের জন্য প্রস্তুত",
    ],
    featuresEn: [
      "All Free Reader benefits included",
      "Supports Quran research and dictionary improvements",
      "Ready for upcoming recurring payment integration",
    ],
  },
  {
    id: "patron",
    titleBn: "পৃষ্ঠপোষক (Patron)",
    titleEn: "Benefactor Patron",
    priceLabelBn: "ঐচ্ছিক পৃষ্ঠপোষক স্তর",
    priceLabelEn: "Extensible Tier",
    featuresBn: [
      "সকল প্রিমিয়াম কুরআন স্টাডি টুলস ও অগ্রাধিকার অ্যাক্সেস",
      "নতুন তাফসীর ও প্রবন্ধ প্রকাশে প্রত্যক্ষ অবদান",
      "SSLCommerz / bKash / Stripe ইন্টিগ্রেশন-রেডি মেটাডাটা",
    ],
    featuresEn: [
      "Priority access to advanced study tools",
      "Direct sponsorship of new Tafsir notes and essays",
      "Payment gateway metadata ready for recurring support",
    ],
  },
];

export function MembershipPage() {
  const { user, lang, setUser, refreshAuth, logout } = useApp();
  const t = usePageCopy("membership");
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeSection = searchParams.get("tab") === "volunteer" ? "volunteer" : "member";

  // Newsletter form state
  const [subEmail, setSubEmail] = useState("");
  const [subName, setSubName] = useState("");
  const [subLang, setSubLang] = useState<"bn" | "en" | "both">("bn");
  const [subResult, setSubResult] = useState<string | null>(null);
  const [subError, setSubError] = useState<string | null>(null);
  const [subLoading, setSubLoading] = useState(false);

  // Volunteer application state
  const [volName, setVolName] = useState("");
  const [volEmail, setVolEmail] = useState("");
  const [volPhone, setVolPhone] = useState("");
  const [volDistrict, setVolDistrict] = useState("");
  const [volSkills, setVolSkills] = useState("");
  const [volRole, setVolRole] = useState<VolunteerRole>("field_relief");
  const [volAvailability, setVolAvailability] = useState("সপ্তাহান্তে (Weekends)");
  const [volMotivation, setVolMotivation] = useState("");
  const [volSubmitting, setVolSubmitting] = useState(false);
  const [volResult, setVolResult] = useState<string | null>(null);
  const [volError, setVolError] = useState<string | null>(null);

  // Auth form state
  const authParam = searchParams.get("auth");
  const resetTokenParam = (searchParams.get("token") ?? "").trim();
  const oauthErrorParam = searchParams.get("oauth_error");
  type AuthMode = "login" | "register" | "forgot" | "reset";
  const resolveAuthModeFromUrl = (rawAuth: string | null, token: string): AuthMode => {
    if (rawAuth === "reset" || (token.length >= 16 && rawAuth !== "login" && rawAuth !== "register")) {
      return "reset";
    }
    if (rawAuth === "forgot") return "forgot";
    if (rawAuth === "login") return "login";
    return "register";
  };

  const [authTab, setAuthTab] = useState<AuthMode>(() =>
    resolveAuthModeFromUrl(authParam, resetTokenParam)
  );
  const [authProviders, setAuthProviders] = useState<AuthProvidersStatus | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [selectedTier, setSelectedTier] = useState<MembershipTier>("free");
  const [subscribeToo, setSubscribeToo] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Forgot & Reset Password state
  const [forgotEmail, setForgotEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [resetTokenStatus, setResetTokenStatus] = useState<
    "idle" | "checking" | "valid" | "invalid" | "expired" | "used"
  >("idle");

  useEffect(() => {
    const nextMode = resolveAuthModeFromUrl(authParam, resetTokenParam);
    setAuthTab(nextMode);
  }, [authParam, resetTokenParam]);

  useEffect(() => {
    const mappedOAuthErr = formatOAuthErrorMessage(oauthErrorParam, t);
    if (mappedOAuthErr) {
      setAuthError(mappedOAuthErr);
      setAuthNotice(null);
    }
  }, [oauthErrorParam, t]);

  useEffect(() => {
    if (user) return;
    let active = true;
    apiFetch<AuthProvidersStatus>("/api/auth/providers")
      .then((res) => {
        if (active) setAuthProviders(res);
      })
      .catch(() => {
        // Non-fatal fallback
      });
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (authTab !== "reset" || user) return;
    if (!resetTokenParam || resetTokenParam.length < 16) {
      setResetTokenStatus("invalid");
      return;
    }
    let active = true;
    setResetTokenStatus("checking");
    apiFetch<{ valid: boolean; reason?: "invalid" | "expired" | "used" }>(
      `/api/auth/reset-password/verify?token=${encodeURIComponent(resetTokenParam)}`
    )
      .then((res) => {
        if (!active) return;
        setResetTokenStatus(res.valid ? "valid" : (res.reason ?? "invalid"));
      })
      .catch((err) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message.toLowerCase() : "";
        setResetTokenStatus(msg.includes("expired") ? "expired" : "invalid");
      });
    return () => {
      active = false;
    };
  }, [authTab, resetTokenParam, user]);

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
    setAuthNotice(null);
    try {
      const res =
        authTab === "register"
          ? await apiFetch<{ user: MemberProfile }>("/api/auth/register", {
              method: "POST",
              body: JSON.stringify({
                email,
                full_name: fullName,
                password,
                membership_tier: selectedTier,
                subscribe_newsletter: subscribeToo,
              }),
            })
          : await apiFetch<{ user: MemberProfile }>("/api/auth/login", {
              method: "POST",
              body: JSON.stringify({ email, password }),
            });
      setUser(res.user);
      await refreshAuth();
      const nextTarget = getSafeNextPath(searchParams.get("next"));
      if (nextTarget) {
        navigate(nextTarget, { replace: true });
      }
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : t("সাইন-ইন সম্পন্ন করা যায়নি।", "Authentication failed.")
      );
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleForgotPasswordSubmit(e: FormEvent) {
    e.preventDefault();
    setAuthSubmitting(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>("/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: forgotEmail }),
      });
      setAuthNotice(res.message);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : t("পাসওয়ার্ড রিসেট অনুরোধ পাঠানো যায়নি।", "Could not request password reset.")
      );
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleResetPasswordSubmit(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);
    if (newPassword !== confirmNewPassword) {
      setAuthError(
        t("নতুন পাসওয়ার্ড দু'টি মেলেনি।", "The two password fields do not match.")
      );
      return;
    }
    setAuthSubmitting(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string; user: MemberProfile }>(
        "/api/auth/reset-password",
        {
          method: "POST",
          body: JSON.stringify({
            token: resetTokenParam,
            new_password: newPassword,
          }),
        }
      );
      setUser(res.user);
      await refreshAuth();
      const nextTarget = getSafeNextPath(searchParams.get("next")) || "/profile";
      navigate(nextTarget, { replace: true });
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : t("পাসওয়ার্ড রিসেট করা যায়নি।", "Could not reset password.")
      );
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

  async function handleVolunteerSubmit(e: FormEvent) {
    e.preventDefault();
    setVolSubmitting(true);
    setVolError(null);
    setVolResult(null);
    try {
      const res = await apiFetch<{ message: string }>("/api/volunteers", {
        method: "POST",
        body: JSON.stringify({
          full_name: volName,
          email: volEmail,
          phone: volPhone,
          district: volDistrict,
          skills: volSkills,
          role_interest: volRole,
          availability: volAvailability,
          motivation: volMotivation,
        }),
      });
      setVolResult(res.message);
      setVolName("");
      setVolEmail("");
      setVolPhone("");
      setVolDistrict("");
      setVolSkills("");
      setVolMotivation("");
    } catch (err) {
      setVolError(
        err instanceof Error
          ? lang === "en"
            ? instantTranslateBnToEn(err.message)
            : err.message
          : t("আবেদন জমা দেওয়া যায়নি।", "Could not submit volunteer application.")
      );
    } finally {
      setVolSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-12">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[var(--border-soft)] pb-6">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-[#E0CEBA]">
            <Sparkles className="h-4 w-4" />
            <span>
              {t(
                "আমাদের সাথে যুক্ত হোন • সদস্যপদ ও স্বেচ্ছাসেবা",
                "Join Us • Membership & Volunteering"
              )}
            </span>
          </div>
          <h1 className="font-bengali text-3xl sm:text-4xl font-bold text-[var(--text-primary)]">
            {t(
              "আমিলুস সালিহাত কমিউনিটি ও স্বেচ্ছাসেবক পোর্টাল",
              "Amilus Salihat Community & Volunteer Portal"
            )}
          </h1>
          <p className="font-bengali text-sm text-[var(--text-secondary)]">
            {t(
              "সদস্য অ্যাকাউন্ট তৈরি করে কুরআনের আয়াত বুকমার্ক সংরক্ষণ করুন, স্বেচ্ছাসেবক হিসেবে মাঠপর্যায়ে যুক্ত হোন অথবা নিয়মিত দাতা হিসেবে অংশ নিন।",
              "Create a member account to save Quran verse bookmarks across devices, volunteer in grassroots welfare efforts, or become a recurring giver."
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${
              activeSection === "member" ? "btn-logo" : "btn-logo-outline"
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>{t("সদস্য ও বুকমার্ক", "Member & Bookmarks")}</span>
          </button>
          <button
            type="button"
            onClick={() => setSearchParams({ tab: "volunteer" })}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${
              activeSection === "volunteer" ? "btn-logo" : "btn-logo-outline"
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>{t("স্বেচ্ছাসেবক আবেদন", "Volunteer Application")}</span>
          </button>
          <Link
            to="/donate?frequency=monthly"
            className="btn-cta inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
          >
            <HeartHandshake className="h-3.5 w-3.5" />
            <span>{t("নিয়মিত দাতা হোন", "Become Regular Donor")}</span>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Volunteer Form OR Member Auth/Profile Dashboard */}
        <div className="lg:col-span-7 space-y-6">
          {activeSection === "volunteer" ? (
            <div className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] backdrop-blur-sm p-6 sm:p-8 space-y-5">
              <div className="space-y-1 border-b border-[var(--border-soft)] pb-4">
                <h2 className="font-bengali text-2xl font-bold text-[var(--text-primary)]">
                  {t(
                    "স্বেচ্ছাসেবক নিবন্ধন (Volunteer Registration)",
                    "Volunteer Registration"
                  )}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {t(
                    "কুরআনের আলোকে মানবকল্যাণমূলক কাজে অংশ নিতে আপনার তথ্য Cloudflare D1-এ জমা দিন।",
                    "Submit your details to serve alongside our relief, education, and outreach teams."
                  )}
                </p>
              </div>

              <form
                onSubmit={handleVolunteerSubmit}
                toolname="submit_volunteer_application"
                tooldescription="Apply to become a volunteer with Amilus Salihat foundation."
                className="space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      {t("পূর্ণ নাম *", "Full Name *")}
                    </label>
                    <input
                      type="text"
                      name="full_name"
                      required
                      value={volName}
                      onChange={(e) => setVolName(e.target.value)}
                      placeholder={t("আপনার নাম", "Your full name")}
                      toolparamdescription="Volunteer applicant full name"
                      className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      {t("মোবাইল নম্বর *", "Mobile Number *")}
                    </label>
                    <input
                      type="text"
                      name="phone"
                      required
                      value={volPhone}
                      onChange={(e) => setVolPhone(e.target.value)}
                      placeholder="017XXXXXXXX"
                      toolparamdescription="Volunteer phone number"
                      className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      {t("ইমেইল *", "Email *")}
                    </label>
                    <input
                      type="email"
                      name="email"
                      required
                      value={volEmail}
                      onChange={(e) => setVolEmail(e.target.value)}
                      placeholder="volunteer@example.com"
                      toolparamdescription="Volunteer email address"
                      className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      {t("জেলা / এলাকা", "District / Area")}
                    </label>
                    <input
                      type="text"
                      name="district"
                      value={volDistrict}
                      onChange={(e) => setVolDistrict(e.target.value)}
                      placeholder={t("যেমন: ঢাকা / সিলেট", "e.g., Dhaka / Sylhet")}
                      toolparamdescription="District or area of residence"
                      className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      {t("কাজের আগ্রহ (Role)", "Preferred Role")}
                    </label>
                    <select
                      name="role"
                      value={volRole}
                      onChange={(e) => setVolRole(e.target.value as VolunteerRole)}
                      toolparamdescription="Preferred volunteer team role"
                      className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                    >
                      <option value="field_relief">
                        {t("দুর্যোগ ত্রাণ ও মাঠপর্যায়ের সেবা", "Disaster Relief & Field Service")}
                      </option>
                      <option value="quran_teaching">
                        {t("কুরআন মক্তব ও তিলাওয়াত পাঠদান", "Quran Maktab & Recitation Teaching")}
                      </option>
                      <option value="dawah_media">
                        {t("দাওয়াহ, লেখালেখি ও অনুবাদ", "Da'wah, Writing & Translation")}
                      </option>
                      <option value="medical">
                        {t("মেডিকেল ও স্বাস্থ্যসেবা ক্যাম্প", "Medical & Health Camp")}
                      </option>
                      <option value="tech_admin">
                        {t("আইটি, ডিজাইন ও সমন্বয়", "IT, Design & Coordination")}
                      </option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      {t("সময় দেওয়ার সুবিধা (Availability)", "Availability")}
                    </label>
                    <input
                      type="text"
                      name="availability"
                      value={volAvailability}
                      onChange={(e) => setVolAvailability(e.target.value)}
                      placeholder={t("সপ্তাহান্তে / প্রতিদিন ২ ঘণ্টা", "Weekends / 2 hours daily")}
                      toolparamdescription="Weekly schedule or time availability"
                      className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    {t("দক্ষতা বা পূর্ব অভিজ্ঞতা (Skills)", "Skills or Experience")}
                  </label>
                  <input
                    type="text"
                    name="skills"
                    value={volSkills}
                    onChange={(e) => setVolSkills(e.target.value)}
                    placeholder={t(
                      "যেমন: কুরআন পাঠদান, প্রাথমিক চিকিৎসা, গ্রাফিক্স, ব্যবস্থাপনা",
                      "e.g., Quran teaching, First Aid, Design, Operations"
                    )}
                    toolparamdescription="Relevant volunteer skills or experience"
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    {t("কেন স্বেচ্ছাসেবক হতে চান? (ঐচ্ছিক)", "Why do you want to volunteer? (Optional)")}
                  </label>
                  <textarea
                    name="motivation"
                    rows={3}
                    value={volMotivation}
                    onChange={(e) => setVolMotivation(e.target.value)}
                    placeholder={t("সংক্ষেপে লিখুন...", "Write briefly...")}
                    toolparamdescription="Optional motivation statement"
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm"
                  />
                </div>

                {volResult && (
                  <p className="flex items-center gap-2 rounded-xl bg-emerald-700/10 px-3 py-2.5 text-xs font-medium text-emerald-800 dark:border dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{lang === "en" ? instantTranslateBnToEn(volResult) : volResult}</span>
                  </p>
                )}

                {volError && (
                  <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:border dark:border-white/30 dark:bg-white/10 dark:text-[#E0CEBA]">
                    {volError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={volSubmitting}
                  className="btn-logo w-full rounded-xl py-3 text-sm disabled:opacity-60 cursor-pointer"
                >
                  {volSubmitting
                    ? t("সংরক্ষণ হচ্ছে...", "Submitting...")
                    : t("স্বেচ্ছাসেবক আবেদন জমা দিন", "Submit Volunteer Application")}
                </button>
              </form>
            </div>
          ) : user ? (
            <div className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-soft)] pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-bengali text-2xl font-bold text-[var(--text-primary)]">
                      {t("স্বাগতম,", "Welcome,")} {user.full_name}
                    </h2>
                    <span className="rounded-full bg-emerald-700/10 px-2.5 py-0.5 text-xs font-bold uppercase text-emerald-800 dark:border dark:border-white/20 dark:bg-white/10 dark:text-[#E0CEBA]">
                      {user.membership_tier} ({user.membership_status})
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] mt-1">{user.email}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to="/profile"
                    className="btn-logo inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold"
                  >
                    <span>{t("প্রোফাইল ও পার্সোনাল সেটিংস", "My Profile & Personal Settings")}</span>
                  </Link>
                  {user.role === "admin" && (
                    <Link
                      to="/admin"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-800 dark:border dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]"
                    >
                      <Shield className="h-3.5 w-3.5" />
                      <span>{t("অ্যাডমিন প্যানেল", "Admin Panel")}</span>
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="rounded-xl border border-[var(--border-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-rose-600 dark:hover:text-[#E0CEBA] cursor-pointer"
                  >
                    {t("সাইন আউট", "Sign Out")}
                  </button>
                </div>
              </div>

              {user.id !== null && (
                <form
                  onSubmit={handleProfileSave}
                  toolname="update_membership_profile"
                  tooldescription="Update the signed-in member's display name, tier preference, and bio."
                  className="space-y-4"
                >
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                        {t("পূর্ণ নাম (Full Name)", "Full Name")}
                      </label>
                      <input
                        type="text"
                        name="full_name"
                        required
                        value={profileName}
                        onChange={(e) => setProfileName(e.target.value)}
                        toolparamdescription="Member full name"
                        className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                        {t("সদস্য স্তর (Membership Tier)", "Membership Tier")}
                      </label>
                      <select
                        name="membership_tier"
                        value={profileTier}
                        onChange={(e) => setProfileTier(e.target.value as MembershipTier)}
                        toolparamdescription="Membership tier (free, supporter, or patron)"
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
                      {t("সংক্ষিপ্ত পরিচিতি / লক্ষ্য (Study Note / Bio)", "Study Note / Bio")}
                    </label>
                    <textarea
                      name="bio"
                      rows={2}
                      value={profileBio}
                      onChange={(e) => setProfileBio(e.target.value)}
                      toolparamdescription="Short study note or member bio"
                      className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="submit"
                      className="btn-logo rounded-xl px-4 py-2 text-xs cursor-pointer"
                    >
                      {t("প্রোফাইল সংরক্ষণ করুন", "Save Profile")}
                    </button>
                    {profileSaved && (
                      <span className="text-xs font-medium text-emerald-700 dark:text-[#E0CEBA]">
                        ✓ {t("প্রোফাইল D1-এ আপডেট হয়েছে", "Profile updated successfully")}
                      </span>
                    )}
                  </div>
                </form>
              )}

              {/* Saved D1 Bookmarks */}
              <div className="space-y-3 pt-4 border-t border-[var(--border-soft)]">
                <h3 className="font-bengali text-base font-bold flex items-center gap-2">
                  <Bookmark className="h-4 w-4 text-amber-600 dark:text-[#E0CEBA]" />
                  <span>
                    {t("আপনার সংরক্ষিত আয়াতসমূহ", "Your Saved Bookmarks")} (
                    {localizeDigits(bookmarks.length, lang)})
                  </span>
                </h3>
                {bookmarks.length === 0 ? (
                  <p className="text-xs text-[var(--text-secondary)]">
                    {t(
                      "এখনো কোনো আয়াত বুকমার্ক করেননি। কুরআন পাঠের সময় যেকোনো আয়াতে বুকমার্ক বাটনে ক্লিক করুন।",
                      "You haven't bookmarked any verses yet. Click Bookmark while reading any Surah."
                    )}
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
              {authTab === "forgot" ? (
                <div className="space-y-5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-700/10 text-emerald-800 dark:bg-white/10 dark:text-[#E0CEBA]">
                        <KeyRound className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="font-bengali text-lg font-bold">
                          {t("পাসওয়ার্ড রিসেট করুন", "Reset Your Password")}
                        </h3>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {t("ইমেইলে নিরাপদ রিসেট লিংক পাঠানো হবে", "Receive a single-use password reset link")}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab("login");
                        setAuthError(null);
                        setAuthNotice(null);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>{t("ফিরুন", "Back")}</span>
                    </button>
                  </div>

                  {authProviders && !authProviders.emailResetEnabled && (
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-3 text-xs text-amber-900 dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA] space-y-1">
                      <p className="font-semibold">
                        {t(
                          "ইমেইল ডেলিভারি সার্ভিস এখনো কনফিগার করা হয়নি",
                          "Email Delivery Service Not Configured Yet"
                        )}
                      </p>
                      <p>
                        {t(
                          "পাসওয়ার্ড রিসেট ইমেইল পাঠাতে সাইট অ্যাডমিনকে RESEND_API_KEY বা BREVO_API_KEY যুক্ত করতে হবে। জরুরি ক্ষেত্রে অ্যাডমিন প্যানেল থেকে এক-কালীন রিসেট লিংক সংগ্রহ করা যাবে, অথবা Google দিয়ে সরাসরি লগইন করতে পারবেন।",
                          "The site admin must set RESEND_API_KEY or BREVO_API_KEY to send automated emails. Meanwhile, an admin can generate a one-time reset link from the Admin Dashboard, or you can sign in directly with Google."
                        )}
                      </p>
                    </div>
                  )}

                  <form onSubmit={handleForgotPasswordSubmit} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                        {t("নিবন্ধিত ইমেইল (Registered Email)", "Registered Email Address")}
                      </label>
                      <input
                        type="email"
                        required
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        placeholder="name@example.com"
                        className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                      />
                    </div>

                    {authError && (
                      <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:border dark:border-white/30 dark:bg-white/10 dark:text-[#E0CEBA]">
                        {authError}
                      </p>
                    )}

                    {authNotice && (
                      <p className="rounded-xl bg-emerald-700/10 px-3 py-2.5 text-xs font-medium text-emerald-800 dark:border dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]">
                        {authNotice}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={authSubmitting}
                      className="btn-logo w-full rounded-xl py-3 text-sm disabled:opacity-60 cursor-pointer"
                    >
                      {authSubmitting
                        ? t("পাঠানো হচ্ছে...", "Sending...")
                        : t("রিসেট লিংক পাঠান", "Send Reset Link")}
                    </button>
                  </form>
                </div>
              ) : authTab === "reset" ? (
                <div className="space-y-5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-700/10 text-emerald-800 dark:bg-white/10 dark:text-[#E0CEBA]">
                        <KeyRound className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="font-bengali text-lg font-bold">
                          {t("নতুন পাসওয়ার্ড সেট করুন", "Set a New Password")}
                        </h3>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {t("কমপক্ষে ৮ অক্ষরের শক্তিশালী পাসওয়ার্ড দিন", "Choose a strong password of at least 8 characters")}
                        </p>
                      </div>
                    </div>
                  </div>

                  {resetTokenStatus === "checking" ? (
                    <p className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-4 py-4 text-xs text-[var(--text-secondary)]">
                      {t("রিসেট লিংক যাচাই করা হচ্ছে...", "Verifying password reset link...")}
                    </p>
                  ) : resetTokenStatus === "invalid" ||
                    resetTokenStatus === "expired" ||
                    resetTokenStatus === "used" ? (
                    <div className="space-y-4">
                      <p className="rounded-xl bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:border dark:border-white/30 dark:bg-white/10 dark:text-[#E0CEBA]">
                        {resetTokenStatus === "used"
                          ? t(
                              "এই পাসওয়ার্ড রিসেট লিংকটি ইতিমধ্যেই ব্যবহৃত হয়ে গেছে।",
                              "This password reset link has already been used."
                            )
                          : t(
                              "পাসওয়ার্ড রিসেট লিংকটি অবৈধ অথবা এর ১৫ মিনিট মেয়াদ শেষ হয়ে গেছে।",
                              "This password reset link is invalid or has expired."
                            )}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthTab("forgot");
                          setAuthError(null);
                          setAuthNotice(null);
                        }}
                        className="btn-logo w-full rounded-xl py-2.5 text-xs font-semibold cursor-pointer"
                      >
                        {t("নতুন রিসেট লিংক অনুরোধ করুন", "Request a New Reset Link")}
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleResetPasswordSubmit} className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                          {t("নতুন পাসওয়ার্ড (New Password)", "New Password")}
                        </label>
                        <input
                          type="password"
                          required
                          minLength={8}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder={t("কমপক্ষে ৮ অক্ষরের পাসওয়ার্ড", "Minimum 8 characters")}
                          className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                          {t("নতুন পাসওয়ার্ড নিশ্চিত করুন (Confirm Password)", "Confirm New Password")}
                        </label>
                        <input
                          type="password"
                          required
                          minLength={8}
                          value={confirmNewPassword}
                          onChange={(e) => setConfirmNewPassword(e.target.value)}
                          placeholder={t("একই পাসওয়ার্ড পুনরায় লিখুন", "Re-enter new password")}
                          className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                        />
                      </div>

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
                          ? t("সংরক্ষণ হচ্ছে...", "Saving...")
                          : t("নতুন পাসওয়ার্ড সেট ও সাইন-ইন করুন", "Update Password & Sign In")}
                      </button>
                    </form>
                  )}
                </div>
              ) : (
                <>
                  <div className="flex rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab("register");
                        setAuthError(null);
                        setAuthNotice(null);
                      }}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold cursor-pointer ${
                        authTab === "register"
                          ? "btn-logo"
                          : "text-[var(--text-secondary)]"
                      }`}
                    >
                      <UserPlus className="h-4 w-4" />
                      <span>{t("নতুন সদস্য নিবন্ধন (Register)", "Register New Account")}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab("login");
                        setAuthError(null);
                        setAuthNotice(null);
                      }}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold cursor-pointer ${
                        authTab === "login"
                          ? "btn-logo"
                          : "text-[var(--text-secondary)]"
                      }`}
                    >
                      <LogIn className="h-4 w-4" />
                      <span>{t("সাইন ইন (Sign In)", "Sign In")}</span>
                    </button>
                  </div>

                  <div className="space-y-3">
                    <GoogleSignInButton
                      nextPath={getSafeNextPath(searchParams.get("next")) || "/profile"}
                      googleEnabled={authProviders?.googleEnabled}
                      label={
                        authTab === "register"
                          ? t("Google দিয়ে দ্রুত অ্যাকাউন্ট খুলুন", "Continue with Google")
                          : t("Google দিয়ে লগইন করুন", "Sign in with Google")
                      }
                      t={t}
                      onUnavailable={(msg) => setAuthError(msg)}
                    />
                    <div className="relative flex items-center py-1">
                      <div className="flex-grow border-t border-[var(--border-soft)]" />
                      <span className="mx-3 shrink-0 text-[11px] font-medium text-[var(--text-secondary)]">
                        {t("অথবা ইমেইল দিয়ে", "or with email")}
                      </span>
                      <div className="flex-grow border-t border-[var(--border-soft)]" />
                    </div>
                  </div>

                  <form
                    onSubmit={handleAuthSubmit}
                    toolname={authTab === "register" ? "register_member_account" : "sign_in_member_account"}
                    tooldescription={
                      authTab === "register"
                        ? "Create a new Amilus Salihat member account."
                        : "Sign in to an existing Amilus Salihat member account."
                    }
                    className="space-y-4"
                  >
                    {authTab === "register" && (
                      <div>
                        <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                          {t("পূর্ণ নাম (Full Name)", "Full Name")}
                        </label>
                        <input
                          type="text"
                          name="full_name"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder={t("আপনার নাম লিখুন", "Enter your full name")}
                          toolparamdescription="Member full name"
                          className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                        {t("ইমেইল (Email Address)", "Email Address")}
                      </label>
                      <input
                        type="email"
                        name="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@example.com"
                        toolparamdescription="Account email address"
                        className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                          {t("পাসওয়ার্ড (Password)", "Password")}
                        </label>
                        {authTab === "login" && (
                          <button
                            type="button"
                            data-testid="forgot-password-link"
                            onClick={() => {
                              setForgotEmail(email);
                              setAuthTab("forgot");
                              setAuthError(null);
                              setAuthNotice(null);
                            }}
                            className="text-xs font-semibold text-emerald-700 hover:underline dark:text-[#E0CEBA] cursor-pointer"
                          >
                            {t("পাসওয়ার্ড ভুলে গেছেন?", "Forgot password?")}
                          </button>
                        )}
                      </div>
                      <input
                        type="password"
                        name="password"
                        required
                        minLength={authTab === "register" ? 8 : 1}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={t("কমপক্ষে ৮ অক্ষরের পাসওয়ার্ড", "Minimum 8 characters")}
                        toolparamdescription="Account password (at least 8 characters when registering)"
                        className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                      />
                    </div>

                    {authTab === "register" && (
                      <>
                        <div>
                          <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                            {t("সদস্যপদ স্তর নির্বাচন (Membership Tier)", "Select Membership Tier")}
                          </label>
                          <select
                            name="membership_tier"
                            value={selectedTier}
                            onChange={(e) => setSelectedTier(e.target.value as MembershipTier)}
                            toolparamdescription="Initial membership tier"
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
                            name="subscribe_newsletter"
                            checked={subscribeToo}
                            onChange={(e) => setSubscribeToo(e.target.checked)}
                            toolparamdescription="Whether to also subscribe to email newsletter updates"
                          />
                          <span>
                            {t("সাপ্তাহিক নিউজলেটারেও যুক্ত হতে চাই", "Also subscribe to weekly newsletter")}
                          </span>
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
                        ? t("প্রক্রিয়াধীন...", "Processing...")
                        : authTab === "register"
                        ? t("সদস্য অ্যাকাউন্ট তৈরি করুন", "Create Member Account")
                        : t("সাইন ইন করুন", "Sign In")}
                    </button>
                  </form>
                </>
              )}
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
                <h2 className="font-bengali text-xl font-bold">
                  {t("নিউজলেটার সাবস্ক্রিপশন", "Newsletter Subscription")}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Direct D1 Email Subscription
                </p>
              </div>
            </div>

            <p className="font-bengali text-sm text-[var(--text-secondary)] leading-relaxed">
              {t(
                "প্রতি সপ্তাহে নির্বাচিত কুরআনের আয়াতের শব্দার্থ, তাফসীর ও নতুন প্রবন্ধের নোটিফিকেশন পেতে সাবস্ক্রাইব করুন।",
                "Subscribe for weekly word-by-word Quran insights, brief Tafsir reflections, and new essays."
              )}
            </p>

            <form
              onSubmit={handleNewsletterSubmit}
              toolname="subscribe_newsletter_portal"
              tooldescription="Subscribe to weekly Quranic word-by-word insights, Tafsir reflections, and new essays."
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="portal-sub-name"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  {t("নাম (ঐচ্ছিক / Name)", "Name (Optional)")}
                </label>
                <input
                  id="portal-sub-name"
                  name="name"
                  type="text"
                  value={subName}
                  onChange={(e) => setSubName(e.target.value)}
                  placeholder={t("আপনার নাম", "Your name")}
                  toolparamdescription="Optional subscriber full name."
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="portal-sub-email"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  {t("ইমেইল (Email)", "Email")}
                </label>
                <input
                  id="portal-sub-email"
                  name="email"
                  type="email"
                  required
                  value={subEmail}
                  onChange={(e) => setSubEmail(e.target.value)}
                  placeholder="reader@example.com"
                  toolparamdescription="Required subscriber email address."
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="portal-sub-lang"
                  className="block text-xs font-semibold text-[var(--text-secondary)] mb-1"
                >
                  {t("পছন্দের ভাষা (Preferred Language)", "Preferred Language")}
                </label>
                <select
                  id="portal-sub-lang"
                  name="preferred_language"
                  value={subLang}
                  onChange={(e) => setSubLang(e.target.value as "bn" | "en" | "both")}
                  toolparamdescription="Preferred newsletter language: bn, en, or both."
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                >
                  <option value="bn">বাংলা (Bengali)</option>
                  <option value="en">English</option>
                  <option value="both">{t("বাংলা ও ইংরেজি উভয়ই (Both)", "Both Bengali & English")}</option>
                </select>
              </div>

              {subResult && (
                <p className="flex items-center gap-2 rounded-xl bg-emerald-700/10 px-3 py-2.5 text-xs font-medium text-emerald-800 dark:border dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{lang === "en" ? instantTranslateBnToEn(subResult) : subResult}</span>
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
                {subLoading
                  ? t("সংরক্ষণ হচ্ছে...", "Subscribing...")
                  : t("নিউজলেটারে সাবস্ক্রাইব করুন", "Subscribe to Newsletter")}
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
            <span>
              {t(
                "মেম্বারশিপ স্তরসমূহ (Extensible Tiers Architecture)",
                "Membership Tiers"
              )}
            </span>
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            {t(
              "ভবিষ্যতে SSLCommerz, bKash বা Stripe পেমেন্ট গেটওয়ে সহজে যুক্ত করার জন্য D1 স্কিমা প্রস্তুত রয়েছে।",
              "Membership schema is ready for future recurring payment integrations like SSLCommerz, bKash, or Stripe."
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {TIERS.map((tier) => (
            <div
              key={tier.id}
              className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-bengali text-lg font-bold">
                  {t(tier.titleBn, tier.titleEn)}
                </h3>
                <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border dark:border-white/20 dark:text-[#E0CEBA]">
                  {t(tier.priceLabelBn, tier.priceLabelEn)}
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                {lang === "en" ? tier.titleBn : tier.titleEn}
              </p>
              <ul className="space-y-2 text-sm text-[var(--text-secondary)]">
                {tier.featuresBn.map((featureBn, idx) => (
                  <li key={featureBn} className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-[#E0CEBA] shrink-0 mt-0.5" />
                    <span className="font-bengali text-xs">
                      {t(featureBn, tier.featuresEn[idx] ?? featureBn)}
                    </span>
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

function getSafeNextPath(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return null;
  }
  if (trimmed === "/get-involved" || trimmed.startsWith("/get-involved?")) {
    return null;
  }
  return trimmed;
}
