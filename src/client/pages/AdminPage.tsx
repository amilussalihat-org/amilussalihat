import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  BookOpen,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileText,
  HeartHandshake,
  LayoutDashboard,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Users,
} from "lucide-react";
import type {
  ActivityPillar,
  Article,
  Ayah,
  AyahWord,
  DonationFund,
  DonationRecord,
  FundCategory,
  MemberProfile,
  PaymentStatus,
  SocialActivity,
  Subscriber,
  Surah,
  TranslationSource,
  VolunteerApplication,
  VolunteerStatus,
} from "../../shared/types";
import { ensureEditorHtml, stripHtmlToText } from "../../shared/post-html";
import { MarkdownRenderer } from "../components/MarkdownRenderer";
import { RichTextEditor } from "../components/RichTextEditor";
import { useApp } from "../context/AppContext";
import { apiFetch } from "../lib/api";
import {
  formatBdt,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  PILLAR_LABELS,
  toBengaliDigits,
} from "../lib/format";

interface AdminStats {
  total_surahs: number;
  loaded_surahs: number;
  total_ayahs: number;
  total_words: number;
  published_articles: number;
  draft_articles: number;
  active_subscribers: number;
  total_members: number;
  active_funds?: number;
  total_activities?: number;
  pending_donations?: number;
  verified_donations_amount?: number;
  total_funds_raised?: number;
  total_volunteers?: number;
}

type AdminTab = "overview" | "welfare" | "quran" | "articles" | "community";

function triggerCsvDownload(filename: string, header: string, matrix: unknown[][]) {
  const rows = matrix.map((cols) =>
    cols.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")
  );
  const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AdminPage() {
  const { user, authLoading, refreshAuth, logout } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = (searchParams.get("tab") as AdminTab) || "overview";
  const [tab, setTab] = useState<AdminTab>(
    ["overview", "welfare", "quran", "articles", "community"].includes(initialTab)
      ? initialTab
      : "overview"
  );

  // Admin Login Form
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  // Overview & Sync
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [syncSurahNum, setSyncSurahNum] = useState(1);
  const [syncOverwrite, setSyncOverwrite] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  // Quran Live Editor
  const [surahs, setSurahs] = useState<Surah[]>([]);
  const [selectedSurahNum, setSelectedSurahNum] = useState<number>(
    Number.parseInt(searchParams.get("surah") ?? "1", 10) || 1
  );
  const [surahMeta, setSurahMeta] = useState<Surah | null>(null);
  const [ayahs, setAyahs] = useState<Ayah[]>([]);
  const [translationSources, setTranslationSources] = useState<TranslationSource[]>([]);
  const [selectedAyahId, setSelectedAyahId] = useState<number | "new" | null>(null);
  const [ayahDraft, setAyahDraft] = useState<{
    surah_number: number;
    ayah_number: number;
    arabic_text: string;
    transliteration: string;
    transliteration_bn: string;
    translation_bn: string;
    translation_en: string;
    tafsir_note_bn: string;
    tafsir_note_en: string;
    translations: Record<string, string>;
    words: Array<Omit<AyahWord, "id" | "ayah_id" | "surah_number" | "ayah_number"> & { id?: number }>;
  } | null>(null);
  const [quranSaving, setQuranSaving] = useState(false);
  const [quranStatus, setQuranStatus] = useState<string | null>(null);

  // Articles Manager
  const [articles, setArticles] = useState<Article[]>([]);
  const [editingArticleId, setEditingArticleId] = useState<number | "new">("new");
  const [articleForm, setArticleForm] = useState({
    slug: "",
    title: "",
    title_bn: "",
    category: "Quranic Reflections",
    author_name: "আমিলুস সালিহাত সম্পাদকীয়",
    excerpt: "",
    content: "",
    is_published: true,
  });
  const [previewMarkdown, setPreviewMarkdown] = useState(false);
  const [articleStatus, setArticleStatus] = useState<string | null>(null);
  const [articleSaving, setArticleSaving] = useState(false);

  // Community (Subscribers & Members)
  const [subscribers, setSubscribers] = useState<Subscriber[]>([]);
  const [members, setMembers] = useState<MemberProfile[]>([]);

  // Welfare (Funds, Activities, Donations, Volunteers)
  const [funds, setFunds] = useState<DonationFund[]>([]);
  const [activities, setActivities] = useState<SocialActivity[]>([]);
  const [donations, setDonations] = useState<DonationRecord[]>([]);
  const [volunteers, setVolunteers] = useState<VolunteerApplication[]>([]);
  const [welfareStatus, setWelfareStatus] = useState<string | null>(null);
  const [newFund, setNewFund] = useState({
    title_bn: "",
    title_en: "",
    description_bn: "",
    quran_ref: "2:261",
    category: "welfare" as FundCategory,
    target_amount: "1000000",
  });
  const [newActivity, setNewActivity] = useState({
    title_bn: "",
    title_en: "",
    pillar: "service" as ActivityPillar,
    summary_bn: "",
    quran_ref: "2:177",
    location_bn: "সারা বাংলাদেশ",
    fund_slug: "general",
    beneficiary_count: "100",
  });

  const isAdmin = user?.role === "admin";

  const loadOverviewAndSurahs = useCallback(async () => {
    if (!isAdmin) return;
    const [ov, su] = await Promise.all([
      apiFetch<{ stats: AdminStats }>("/api/admin/overview"),
      apiFetch<{ surahs: Surah[] }>("/api/surahs"),
    ]);
    setStats(ov.stats);
    setSurahs(su.surahs);
  }, [isAdmin]);

  const loadSurahForEditor = useCallback(
    async (num: number) => {
      if (!isAdmin) return;
      const res = await apiFetch<{
        surah: Surah;
        ayahs: Ayah[];
        translation_sources?: TranslationSource[];
      }>(`/api/surahs/${num}`);
      setSurahMeta(res.surah);
      setAyahs(res.ayahs);
      setTranslationSources(res.translation_sources ?? []);

      const paramAyahNum = Number.parseInt(searchParams.get("ayah") ?? "0", 10);
      const targetAyah =
        (paramAyahNum > 0
          ? res.ayahs.find((a) => a.ayah_number === paramAyahNum)
          : undefined) ?? res.ayahs[0];

      if (targetAyah) {
        selectAyahForEdit(targetAyah, res.translation_sources);
      } else {
        setSelectedAyahId(null);
        setAyahDraft(null);
      }
    },
    [isAdmin, searchParams]
  );

  const loadArticles = useCallback(async () => {
    if (!isAdmin) return;
    const res = await apiFetch<{ articles: Article[] }>("/api/admin/articles");
    setArticles(res.articles);
    const paramArticleId = Number.parseInt(searchParams.get("articleId") ?? "0", 10);
    if (paramArticleId > 0) {
      const target = res.articles.find((a) => a.id === paramArticleId);
      if (target) loadArticleIntoForm(target);
    }
  }, [isAdmin, searchParams]);

  const loadCommunity = useCallback(async () => {
    if (!isAdmin) return;
    const [subRes, memRes] = await Promise.all([
      apiFetch<{ subscribers: Subscriber[] }>("/api/admin/subscribers"),
      apiFetch<{ members: MemberProfile[] }>("/api/admin/members"),
    ]);
    setSubscribers(subRes.subscribers);
    setMembers(memRes.members);
  }, [isAdmin]);

  const loadWelfare = useCallback(async () => {
    if (!isAdmin) return;
    const [fundRes, actRes, donRes, volRes] = await Promise.all([
      apiFetch<{ funds: DonationFund[] }>("/api/admin/funds"),
      apiFetch<{ activities: SocialActivity[] }>("/api/admin/activities"),
      apiFetch<{ donations: DonationRecord[] }>("/api/admin/donations"),
      apiFetch<{ volunteers: VolunteerApplication[] }>("/api/admin/volunteers"),
    ]);
    setFunds(fundRes.funds);
    setActivities(actRes.activities);
    setDonations(donRes.donations);
    setVolunteers(volRes.volunteers);
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    void loadOverviewAndSurahs();
  }, [isAdmin, loadOverviewAndSurahs]);

  useEffect(() => {
    if (!isAdmin) return;
    if (tab === "welfare") void loadWelfare();
    if (tab === "quran") void loadSurahForEditor(selectedSurahNum);
    if (tab === "articles") void loadArticles();
    if (tab === "community") void loadCommunity();
  }, [isAdmin, tab, selectedSurahNum, loadWelfare, loadSurahForEditor, loadArticles, loadCommunity]);

  function switchTab(next: AdminTab) {
    setTab(next);
    setSearchParams({ tab: next });
  }

  function selectAyahForEdit(ayah: Ayah, sourcesOverride?: TranslationSource[]) {
    const activeSources = sourcesOverride ?? translationSources;
    const transMap: Record<string, string> = {};
    for (const s of activeSources) transMap[s.slug] = "";
    for (const t of ayah.translations ?? []) {
      transMap[t.source_slug] = t.translation_text;
    }
    if (!transMap.taisirul && ayah.translation_bn) transMap.taisirul = ayah.translation_bn;
    if (!transMap.saheeh && ayah.translation_en) transMap.saheeh = ayah.translation_en;

    setSelectedAyahId(ayah.id);
    setAyahDraft({
      surah_number: ayah.surah_number,
      ayah_number: ayah.ayah_number,
      arabic_text: ayah.arabic_text,
      transliteration: ayah.transliteration,
      transliteration_bn: ayah.transliteration_bn,
      translation_bn: transMap.taisirul ?? ayah.translation_bn,
      translation_en: transMap.saheeh ?? ayah.translation_en,
      tafsir_note_bn: ayah.tafsir_note_bn ?? "",
      tafsir_note_en: ayah.tafsir_note_en ?? "",
      translations: transMap,
      words: (ayah.words ?? []).map((w) => ({
        id: w.id,
        word_position: w.word_position,
        arabic_word: w.arabic_word,
        transliteration: w.transliteration,
        transliteration_bn: w.transliteration_bn,
        meaning_bn: w.meaning_bn,
        meaning_en: w.meaning_en,
        audio_url: w.audio_url,
      })),
    });
    setQuranStatus(null);
  }

  function startNewAyah() {
    const nextNum = ayahs.length > 0 ? Math.max(...ayahs.map((a) => a.ayah_number)) + 1 : 1;
    const emptyTrans: Record<string, string> = {};
    for (const s of translationSources) emptyTrans[s.slug] = "";

    setSelectedAyahId("new");
    setAyahDraft({
      surah_number: selectedSurahNum,
      ayah_number: nextNum,
      arabic_text: "",
      transliteration: "",
      transliteration_bn: "",
      translation_bn: "",
      translation_en: "",
      tafsir_note_bn: "",
      tafsir_note_en: "",
      translations: emptyTrans,
      words: [],
    });
    setQuranStatus(null);
  }

  function loadArticleIntoForm(art: Article) {
    setEditingArticleId(art.id);
    setArticleForm({
      slug: art.slug,
      title: art.title,
      title_bn: art.title_bn,
      category: art.category,
      author_name: art.author_name,
      excerpt: art.excerpt,
      content: ensureEditorHtml(art.content),
      is_published: art.is_published === 1,
    });
    setArticleStatus(null);
  }

  function resetArticleForm() {
    setEditingArticleId("new");
    setArticleForm({
      slug: "",
      title: "",
      title_bn: "",
      category: "Quranic Reflections",
      author_name: "আমিলুস সালিহাত সম্পাদকীয়",
      excerpt: "",
      content: "",
      is_published: true,
    });
    setArticleStatus(null);
  }

  async function handleAdminLogin(e: FormEvent) {
    e.preventDefault();
    setLoggingIn(true);
    setLoginError(null);
    try {
      const res = await apiFetch<{ user: MemberProfile }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      await refreshAuth();
      if (res.user.role !== "admin") {
        setLoginError("Signed in account does not have admin privileges.");
      }
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "Invalid admin credentials.");
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleSyncSurah(e: FormEvent) {
    e.preventDefault();
    setSyncing(true);
    setSyncMessage(null);
    try {
      const res = await apiFetch<{ importedAyahs: number; importedWords: number }>(
        `/api/admin/surahs/${syncSurahNum}/sync`,
        {
          method: "POST",
          body: JSON.stringify({ overwrite: syncOverwrite }),
        }
      );
      setSyncMessage(
        `Surah ${syncSurahNum} synced into D1: ${res.importedAyahs} ayahs, ${res.importedWords} words.`
      );
      await loadOverviewAndSurahs();
    } catch (err) {
      setSyncMessage(err instanceof Error ? err.message : "Sync failed.");
    } finally {
      setSyncing(false);
    }
  }

  async function handleSaveSurahMeta(e: FormEvent) {
    e.preventDefault();
    if (!surahMeta) return;
    setQuranSaving(true);
    setQuranStatus(null);
    try {
      const res = await apiFetch<{ surah: Surah }>(
        `/api/admin/surahs/${surahMeta.surah_number}`,
        {
          method: "PUT",
          body: JSON.stringify(surahMeta),
        }
      );
      setSurahMeta(res.surah);
      setQuranStatus(`Surah ${res.surah.surah_number} metadata saved to D1.`);
    } catch (err) {
      setQuranStatus(err instanceof Error ? err.message : "Failed to save Surah metadata.");
    } finally {
      setQuranSaving(false);
    }
  }

  async function handleSaveAyah(e: FormEvent) {
    e.preventDefault();
    if (!ayahDraft) return;
    setQuranSaving(true);
    setQuranStatus(null);
    try {
      const payload = {
        ...ayahDraft,
        translation_bn: ayahDraft.translations.taisirul ?? ayahDraft.translation_bn,
        translation_en: ayahDraft.translations.saheeh ?? ayahDraft.translation_en,
        translations: Object.entries(ayahDraft.translations).map(
          ([source_slug, translation_text]) => ({
            source_slug,
            translation_text,
          })
        ),
        words: ayahDraft.words.map((w, idx) => ({
          ...w,
          word_position: idx + 1,
        })),
      };

      const res =
        selectedAyahId === "new"
          ? await apiFetch<{ ayah: Ayah }>("/api/admin/ayahs", {
              method: "POST",
              body: JSON.stringify(payload),
            })
          : await apiFetch<{ ayah: Ayah }>(`/api/admin/ayahs/${selectedAyahId}`, {
              method: "PUT",
              body: JSON.stringify(payload),
            });

      await loadSurahForEditor(selectedSurahNum);
      if (res.ayah) selectAyahForEdit(res.ayah);
      setQuranStatus(`Ayah ${ayahDraft.surah_number}:${ayahDraft.ayah_number} & WBW saved to D1.`);
    } catch (err) {
      setQuranStatus(err instanceof Error ? err.message : "Failed to save Ayah.");
    } finally {
      setQuranSaving(false);
    }
  }

  async function handleSaveArticle(e: FormEvent) {
    e.preventDefault();
    if (stripHtmlToText(articleForm.content).length < 10) {
      setArticleStatus("প্রবন্ধের মূল লেখা অন্তত ১০ অক্ষরের হতে হবে।");
      return;
    }
    setArticleSaving(true);
    setArticleStatus(null);
    try {
      const body = {
        ...articleForm,
        slug: articleForm.slug.trim() || undefined,
      };
      const res =
        editingArticleId === "new"
          ? await apiFetch<{ article: Article }>("/api/admin/articles", {
              method: "POST",
              body: JSON.stringify(body),
            })
          : await apiFetch<{ article: Article }>(`/api/admin/articles/${editingArticleId}`, {
              method: "PUT",
              body: JSON.stringify(body),
            });
      await loadArticles();
      loadArticleIntoForm(res.article);
      setArticleStatus("Article saved to D1.");
    } catch (err) {
      setArticleStatus(err instanceof Error ? err.message : "Failed to save article.");
    } finally {
      setArticleSaving(false);
    }
  }

  async function handleToggleArticlePublish(art: Article) {
    await apiFetch<{ article: Article }>(`/api/admin/articles/${art.id}/publish`, {
      method: "PATCH",
      body: JSON.stringify({ is_published: art.is_published === 0 }),
    });
    await loadArticles();
  }

  async function handleDeleteArticle(art: Article) {
    if (!window.confirm(`Delete "${art.title}" permanently from D1?`)) return;
    await apiFetch(`/api/admin/articles/${art.id}`, { method: "DELETE" });
    if (editingArticleId === art.id) resetArticleForm();
    await loadArticles();
  }

  async function handleMemberUpdate(
    memberId: number,
    patch: Partial<Pick<MemberProfile, "membership_tier" | "membership_status" | "role">>
  ) {
    await apiFetch(`/api/admin/members/${memberId}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    await loadCommunity();
  }

  function exportSubscribersCsv() {
    triggerCsvDownload(
      "amilussalihat-subscribers.csv",
      "email,name,preferred_language,status,source,created_at",
      subscribers.map((s) => [s.email, s.name, s.preferred_language, s.status, s.source, s.created_at])
    );
  }

  function exportDonationsCsv() {
    triggerCsvDownload(
      "amilussalihat-donations.csv",
      "receipt_no,fund_title,donor_name,donor_contact,amount,frequency,payment_method,transaction_ref,payment_status,created_at",
      donations.map((d) => [
        d.receipt_no,
        d.fund_title,
        d.donor_name,
        d.donor_contact,
        d.amount,
        d.frequency,
        d.payment_method,
        d.transaction_ref,
        d.payment_status,
        d.created_at,
      ])
    );
  }

  async function handleDonationStatus(id: number, paymentStatus: PaymentStatus) {
    await apiFetch(`/api/admin/donations/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ payment_status: paymentStatus }),
    });
    setWelfareStatus("অনুদান স্ট্যাটাস D1-এ আপডেট হয়েছে।");
    await Promise.all([loadWelfare(), loadOverviewAndSurahs()]);
  }

  async function handleVolunteerStatus(id: number, status: VolunteerStatus) {
    await apiFetch(`/api/admin/volunteers/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    setWelfareStatus("স্বেচ্ছাসেবক স্ট্যাটাস আপডেট হয়েছে।");
    await Promise.all([loadWelfare(), loadOverviewAndSurahs()]);
  }

  async function handleCreateFund(e: FormEvent) {
    e.preventDefault();
    await apiFetch("/api/admin/funds", {
      method: "POST",
      body: JSON.stringify({
        title_bn: newFund.title_bn,
        title_en: newFund.title_en,
        description_bn: newFund.description_bn,
        quran_ref: newFund.quran_ref,
        category: newFund.category,
        target_amount: Number.parseInt(newFund.target_amount, 10) || 1000000,
      }),
    });
    setNewFund({
      title_bn: "",
      title_en: "",
      description_bn: "",
      quran_ref: "2:261",
      category: "welfare",
      target_amount: "1000000",
    });
    setWelfareStatus("নতুন তহবিল D1-এ যুক্ত হয়েছে।");
    await Promise.all([loadWelfare(), loadOverviewAndSurahs()]);
  }

  async function handleCreateActivity(e: FormEvent) {
    e.preventDefault();
    await apiFetch("/api/admin/activities", {
      method: "POST",
      body: JSON.stringify({
        title_bn: newActivity.title_bn,
        title_en: newActivity.title_en,
        pillar: newActivity.pillar,
        summary_bn: newActivity.summary_bn,
        quran_ref: newActivity.quran_ref,
        location_bn: newActivity.location_bn,
        fund_slug: newActivity.fund_slug,
        beneficiary_count: Number.parseInt(newActivity.beneficiary_count, 10) || 0,
      }),
    });
    setNewActivity({
      title_bn: "",
      title_en: "",
      pillar: "service",
      summary_bn: "",
      quran_ref: "2:177",
      location_bn: "সারা বাংলাদেশ",
      fund_slug: "general",
      beneficiary_count: "100",
    });
    setWelfareStatus("নতুন সামাজিক কার্যক্রম D1-এ যুক্ত হয়েছে।");
    await Promise.all([loadWelfare(), loadOverviewAndSurahs()]);
  }

  async function handleDeleteActivity(id: number) {
    if (!window.confirm("এই কার্যক্রমটি মুছে ফেলতে চান?")) return;
    await apiFetch(`/api/admin/activities/${id}`, { method: "DELETE" });
    await Promise.all([loadWelfare(), loadOverviewAndSurahs()]);
  }

  if (authLoading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 text-center text-sm text-[var(--text-secondary)]">
        Checking session...
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-8 shadow-lg space-y-6">
          <div className="text-center space-y-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-700/10 text-emerald-700 dark:border dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]">
              <Lock className="h-6 w-6" />
            </div>
            <h1 className="font-bengali text-2xl font-bold">অ্যাডমিন প্যানেল লগইন</h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Protected Cloudflare D1 Live Editor for আমিলুস সালিহাত
            </p>
          </div>

          {user && user.role !== "admin" && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-900 dark:border-white/30 dark:bg-white/10 dark:text-[#E0CEBA] flex items-center justify-between gap-2">
              <span>Signed in as member ({user.email}). Admin role required.</span>
              <button
                type="button"
                onClick={() => void logout()}
                className="font-bold underline cursor-pointer"
              >
                Sign out
              </button>
            </div>
          )}

          <form onSubmit={handleAdminLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Admin Email
              </label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="admin@amilussalihat.org"
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Admin Password
              </label>
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
              />
            </div>

            {loginError && (
              <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:border dark:border-white/30 dark:bg-white/10 dark:text-[#E0CEBA]">
                {loginError}
              </p>
            )}

            <button
              type="submit"
              disabled={loggingIn}
              className="btn-logo w-full rounded-xl py-3 text-sm disabled:opacity-60 cursor-pointer"
            >
              {loggingIn ? "যাচাই হচ্ছে..." : "অ্যাডমিন ড্যাশবোর্ডে প্রবেশ করুন"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Top Admin Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border-soft)] pb-5">
        <div>
          <h1 className="font-bengali text-2xl sm:text-3xl font-bold">
            অ্যাডমিন কন্ট্রোল ও লাইভ D1 এডিটর
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Signed in as <span className="font-semibold">{user.email}</span> • Changes save
            directly to Cloudflare D1
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: "overview", label: "Overview & Sync", icon: LayoutDashboard },
            { id: "welfare", label: "Donations & Welfare", icon: HeartHandshake },
            { id: "quran", label: "Quran & WBW Editor", icon: BookOpen },
            { id: "articles", label: "Articles / Blog", icon: FileText },
            { id: "community", label: "Subscribers & Members", icon: Users },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => switchTab(item.id as AdminTab)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer ${
                  tab === item.id
                    ? "btn-logo"
                    : "btn-logo-outline"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: Overview & Sync */}
      {tab === "overview" && (
        <div className="space-y-8">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              { label: "Total Surahs", value: stats?.total_surahs ?? 0 },
              { label: "Loaded Surahs (D1)", value: stats?.loaded_surahs ?? 0 },
              { label: "Ayahs in D1", value: stats?.total_ayahs ?? 0 },
              { label: "Published Articles", value: stats?.published_articles ?? 0 },
              { label: "Active Funds", value: stats?.active_funds ?? 0 },
              { label: "Total Funds Raised", value: formatBdt(stats?.total_funds_raised ?? 0) },
              { label: "Pending Donations", value: stats?.pending_donations ?? 0 },
              { label: "Volunteer Applications", value: stats?.total_volunteers ?? 0 },
              { label: "Active Subscribers", value: stats?.active_subscribers ?? 0 },
              { label: "Registered Members", value: stats?.total_members ?? 0 },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-5"
              >
                <div className="text-xs text-[var(--text-secondary)]">{card.label}</div>
                <div className="mt-1 text-2xl font-bold text-emerald-700 dark:text-[#E0CEBA]">
                  {card.value}
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 space-y-4">
            <h2 className="font-bengali text-lg font-bold">
              যেকোনো সূরা D1-এ সিঙ্ক / ইম্পোর্ট করুন (Surah Importer)
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Fetch verified Uthmani Arabic, Word-by-Word Bengali &amp; English meanings,
              transliteration, and Ayah translations into Cloudflare D1 for live editing.
            </p>
            <form onSubmit={handleSyncSurah} className="flex flex-wrap items-center gap-3">
              <select
                value={syncSurahNum}
                onChange={(e) => setSyncSurahNum(Number(e.target.value))}
                className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              >
                {surahs.map((s) => (
                  <option key={s.surah_number} value={s.surah_number}>
                    {s.surah_number}. {s.name_bengali} ({s.name_simple})
                  </option>
                ))}
              </select>

              <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncOverwrite}
                  onChange={(e) => setSyncOverwrite(e.target.checked)}
                />
                <span>Overwrite existing D1 edits</span>
              </label>

              <button
                type="submit"
                disabled={syncing}
                className="btn-logo inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                <span>{syncing ? "Syncing..." : "Sync Surah to D1"}</span>
              </button>
            </form>

            {syncMessage && (
              <p className="text-xs font-medium text-emerald-700 dark:text-[#E0CEBA]">
                {syncMessage}
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Quran & Word-by-Word Live Editor */}
      {tab === "quran" && (
        <div className="space-y-6">
          {/* Surah Selector & Metadata Editor */}
          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  সূরা নির্বাচন করুন:
                </label>
                <select
                  value={selectedSurahNum}
                  onChange={(e) => setSelectedSurahNum(Number(e.target.value))}
                  className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm font-medium"
                >
                  {surahs.map((s) => (
                    <option key={s.surah_number} value={s.surah_number}>
                      {s.surah_number}. {s.name_bengali} ({s.name_simple})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={startNewAyah}
                  className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add New Ayah</span>
                </button>
                <Link
                  to={`/surah/${selectedSurahNum}`}
                  className="btn-logo-outline inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Open Reader</span>
                </Link>
              </div>
            </div>

            {surahMeta && (
              <details className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-4">
                <summary className="cursor-pointer text-xs font-bold text-[var(--text-primary)]">
                  Edit Surah #{surahMeta.surah_number} Metadata ({surahMeta.name_bengali})
                </summary>
                <form onSubmit={handleSaveSurahMeta} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">Bengali Name</label>
                    <input
                      type="text"
                      value={surahMeta.name_bengali}
                      onChange={(e) =>
                        setSurahMeta({ ...surahMeta, name_bengali: e.target.value })
                      }
                      className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">English Meaning</label>
                    <input
                      type="text"
                      value={surahMeta.name_english}
                      onChange={(e) =>
                        setSurahMeta({ ...surahMeta, name_english: e.target.value })
                      }
                      className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">Summary (Bengali)</label>
                    <textarea
                      rows={2}
                      value={surahMeta.summary_bn}
                      onChange={(e) => setSurahMeta({ ...surahMeta, summary_bn: e.target.value })}
                      className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">Summary (English)</label>
                    <textarea
                      rows={2}
                      value={surahMeta.summary_en}
                      onChange={(e) => setSurahMeta({ ...surahMeta, summary_en: e.target.value })}
                      className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      disabled={quranSaving}
                      className="btn-logo inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs cursor-pointer"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>Save Surah Metadata</span>
                    </button>
                  </div>
                </form>
              </details>
            )}
          </div>

          {/* Ayah Picker + Live Editor Grid */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Ayah List */}
            <div className="lg:col-span-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] overflow-hidden self-start">
              <div className="border-b border-[var(--border-soft)] px-4 py-3 text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Ayahs ({ayahs.length})
              </div>
              <div className="max-h-[65vh] overflow-y-auto divide-y divide-[var(--border-soft)]/60">
                {ayahs.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => selectAyahForEdit(a)}
                    className={`w-full px-4 py-2.5 text-left transition-colors cursor-pointer ${
                      selectedAyahId === a.id
                        ? "bg-emerald-700/10 text-emerald-800 dark:bg-white/10 dark:text-[#E0CEBA]"
                        : "hover:bg-[var(--bg-subtle)]/50"
                    }`}
                  >
                    <div className="text-xs font-bold">
                      {a.verse_key} ({toBengaliDigits(a.ayah_number)})
                    </div>
                    <div className="font-arabic text-sm truncate text-right">{a.arabic_text}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Ayah & WBW Form */}
            <div className="lg:col-span-9">
              {!ayahDraft ? (
                <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-10 text-center text-sm text-[var(--text-secondary)]">
                  Select an Ayah on the left or click “Add New Ayah” to edit directly in D1.
                </div>
              ) : (
                <form
                  onSubmit={handleSaveAyah}
                  className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 space-y-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-soft)] pb-3">
                    <h3 className="font-bengali text-lg font-bold">
                      {selectedAyahId === "new"
                        ? `New Ayah (${ayahDraft.surah_number}:${ayahDraft.ayah_number})`
                        : `Editing Ayah ${ayahDraft.surah_number}:${ayahDraft.ayah_number}`}
                    </h3>
                    {quranStatus && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-[#E0CEBA]">
                        <CheckCircle2 className="h-4 w-4" />
                        {quranStatus}
                      </span>
                    )}
                  </div>

                  {selectedAyahId === "new" && (
                    <div className="w-40">
                      <label className="block text-xs font-semibold mb-1">Ayah Number</label>
                      <input
                        type="number"
                        min={1}
                        max={286}
                        value={ayahDraft.ayah_number}
                        onChange={(e) =>
                          setAyahDraft({
                            ...ayahDraft,
                            ayah_number: Number.parseInt(e.target.value, 10) || 1,
                          })
                        }
                        className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold mb-1">Arabic Text (Uthmani)</label>
                    <textarea
                      rows={2}
                      required
                      dir="rtl"
                      value={ayahDraft.arabic_text}
                      onChange={(e) => setAyahDraft({ ...ayahDraft, arabic_text: e.target.value })}
                      className="font-arabic w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-4 py-2.5 text-2xl leading-relaxed"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        বাংলা উচ্চারণ (Bengali Transliteration)
                      </label>
                      <textarea
                        rows={2}
                        value={ayahDraft.transliteration_bn}
                        onChange={(e) =>
                          setAyahDraft({ ...ayahDraft, transliteration_bn: e.target.value })
                        }
                        className="font-bengali w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        Latin Transliteration
                      </label>
                      <textarea
                        rows={2}
                        value={ayahDraft.transliteration}
                        onChange={(e) =>
                          setAyahDraft({ ...ayahDraft, transliteration: e.target.value })
                        }
                        className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  {translationSources.length > 0 ? (
                    <div className="space-y-4">
                      <div>
                        <div className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-[#E0CEBA] mb-2">
                          বাংলা অনুবাদসমূহ (Bengali Translations in D1)
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {translationSources
                            .filter((s) => s.language === "bn")
                            .map((src) => (
                              <div key={src.slug}>
                                <label className="block text-xs font-semibold mb-1">
                                  {src.name_bn}{" "}
                                  <span className="font-normal text-[var(--text-secondary)]">
                                    ({src.author_bn})
                                  </span>
                                </label>
                                <textarea
                                  rows={3}
                                  value={ayahDraft.translations[src.slug] ?? ""}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setAyahDraft({
                                      ...ayahDraft,
                                      translation_bn:
                                        src.slug === "taisirul" ? val : ayahDraft.translation_bn,
                                      translations: {
                                        ...ayahDraft.translations,
                                        [src.slug]: val,
                                      },
                                    });
                                  }}
                                  className="font-bengali w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                                />
                              </div>
                            ))}
                        </div>
                      </div>

                      <div>
                        <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] mb-2">
                          English Translations in D1
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {translationSources
                            .filter((s) => s.language === "en")
                            .map((src) => (
                              <div key={src.slug}>
                                <label className="block text-xs font-semibold mb-1">
                                  {src.name_en}
                                </label>
                                <textarea
                                  rows={3}
                                  value={ayahDraft.translations[src.slug] ?? ""}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setAyahDraft({
                                      ...ayahDraft,
                                      translation_en:
                                        src.slug === "saheeh" ? val : ayahDraft.translation_en,
                                      translations: {
                                        ...ayahDraft.translations,
                                        [src.slug]: val,
                                      },
                                    });
                                  }}
                                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                                />
                              </div>
                            ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold mb-1">
                          বাংলা অনুবাদ (Bengali Translation)
                        </label>
                        <textarea
                          rows={3}
                          value={ayahDraft.translation_bn}
                          onChange={(e) =>
                            setAyahDraft({ ...ayahDraft, translation_bn: e.target.value })
                          }
                          className="font-bengali w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold mb-1">
                          English Translation
                        </label>
                        <textarea
                          rows={3}
                          value={ayahDraft.translation_en}
                          onChange={(e) =>
                            setAyahDraft({ ...ayahDraft, translation_en: e.target.value })
                          }
                          className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        Tafsir / Editorial Note (Bengali)
                      </label>
                      <textarea
                        rows={2}
                        value={ayahDraft.tafsir_note_bn}
                        onChange={(e) =>
                          setAyahDraft({ ...ayahDraft, tafsir_note_bn: e.target.value })
                        }
                        className="font-bengali w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        Tafsir / Editorial Note (English)
                      </label>
                      <textarea
                        rows={2}
                        value={ayahDraft.tafsir_note_en}
                        onChange={(e) =>
                          setAyahDraft({ ...ayahDraft, tafsir_note_en: e.target.value })
                        }
                        className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  {/* Word-by-Word Live Editor */}
                  <div className="space-y-3 pt-3 border-t border-[var(--border-soft)]">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                        Word-by-Word Editor ({ayahDraft.words.length} words)
                      </h4>
                      <button
                        type="button"
                        onClick={() =>
                          setAyahDraft({
                            ...ayahDraft,
                            words: [
                              ...ayahDraft.words,
                              {
                                word_position: ayahDraft.words.length + 1,
                                arabic_word: "",
                                transliteration: "",
                                transliteration_bn: "",
                                meaning_bn: "",
                                meaning_en: "",
                                audio_url: "",
                              },
                            ],
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-soft)] px-2.5 py-1 text-xs font-semibold hover:bg-[var(--bg-subtle)] cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add Word</span>
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {ayahDraft.words.map((w, idx) => (
                        <div
                          key={idx}
                          className="grid grid-cols-1 gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-3 sm:grid-cols-12 items-center"
                        >
                          <div className="sm:col-span-2">
                            <label className="block text-[10px] text-[var(--text-secondary)]">
                              Arabic #{idx + 1}
                            </label>
                            <input
                              type="text"
                              required
                              dir="rtl"
                              value={w.arabic_word}
                              onChange={(e) => {
                                const next = [...ayahDraft.words];
                                next[idx] = { ...w, arabic_word: e.target.value };
                                setAyahDraft({ ...ayahDraft, words: next });
                              }}
                              className="font-arabic w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 py-1 text-lg"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[10px] text-[var(--text-secondary)]">
                              উচ্চারণ (BN)
                            </label>
                            <input
                              type="text"
                              value={w.transliteration_bn}
                              onChange={(e) => {
                                const next = [...ayahDraft.words];
                                next[idx] = { ...w, transliteration_bn: e.target.value };
                                setAyahDraft({ ...ayahDraft, words: next });
                              }}
                              className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[10px] text-[var(--text-secondary)]">
                              Translit (EN)
                            </label>
                            <input
                              type="text"
                              value={w.transliteration}
                              onChange={(e) => {
                                const next = [...ayahDraft.words];
                                next[idx] = { ...w, transliteration: e.target.value };
                                setAyahDraft({ ...ayahDraft, words: next });
                              }}
                              className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs"
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className="block text-[10px] text-[var(--text-secondary)]">
                              শব্দার্থ (বাংলা)
                            </label>
                            <input
                              type="text"
                              value={w.meaning_bn}
                              onChange={(e) => {
                                const next = [...ayahDraft.words];
                                next[idx] = { ...w, meaning_bn: e.target.value };
                                setAyahDraft({ ...ayahDraft, words: next });
                              }}
                              className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[10px] text-[var(--text-secondary)]">
                              Meaning (EN)
                            </label>
                            <input
                              type="text"
                              value={w.meaning_en}
                              onChange={(e) => {
                                const next = [...ayahDraft.words];
                                next[idx] = { ...w, meaning_en: e.target.value };
                                setAyahDraft({ ...ayahDraft, words: next });
                              }}
                              className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs"
                            />
                          </div>
                          <div className="sm:col-span-1 flex justify-end pt-3">
                            <button
                              type="button"
                              onClick={() => {
                                const next = ayahDraft.words.filter((_, i) => i !== idx);
                                setAyahDraft({ ...ayahDraft, words: next });
                              }}
                              className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-500/10 dark:text-[#E0CEBA] dark:hover:bg-white/10 cursor-pointer"
                              aria-label="Remove word"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                      type="submit"
                      disabled={quranSaving}
                      className="btn-logo inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm disabled:opacity-60 cursor-pointer"
                    >
                      <Save className="h-4 w-4" />
                      <span>{quranSaving ? "Saving to D1..." : "Save Ayah & Words to D1"}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Articles Manager */}
      {tab === "articles" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Article List */}
          <div className="lg:col-span-4 space-y-3">
            <button
              type="button"
              onClick={resetArticleForm}
              className="btn-logo w-full inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>নতুন প্রবন্ধ লিখুন (New Article)</span>
            </button>

            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] divide-y divide-[var(--border-soft)] overflow-hidden">
              {articles.map((art) => (
                <div
                  key={art.id}
                  className={`p-3.5 space-y-2 ${
                    editingArticleId === art.id ? "bg-emerald-700/5 dark:bg-white/10" : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => loadArticleIntoForm(art)}
                      className="text-left cursor-pointer"
                    >
                      <div className="font-bengali text-sm font-bold text-[var(--text-primary)] line-clamp-1">
                        {art.title_bn || art.title}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] line-clamp-1">
                        {art.title}
                      </div>
                    </button>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        art.is_published === 1
                          ? "bg-emerald-700/15 text-emerald-800 dark:border dark:border-white/25 dark:bg-white/15 dark:text-[#E0CEBA]"
                          : "bg-amber-500/15 text-amber-800 dark:border dark:border-white/15 dark:bg-white/5 dark:text-[#E0CEBA]"
                      }`}
                    >
                      {art.is_published === 1 ? "Published" : "Draft"}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => void handleToggleArticlePublish(art)}
                      className="rounded-lg border border-[var(--border-soft)] px-2 py-1 font-medium hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      {art.is_published === 1 ? "Unpublish" : "Publish"}
                    </button>
                    <Link
                      to={`/articles/${art.slug}`}
                      className="rounded-lg border border-[var(--border-soft)] px-2 py-1 font-medium hover:bg-[var(--bg-subtle)]"
                    >
                      View
                    </Link>
                    <button
                      type="button"
                      onClick={() => void handleDeleteArticle(art)}
                      className="ml-auto text-rose-600 dark:text-[#E0CEBA] hover:underline cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Article Editor */}
          <div className="lg:col-span-8">
            <form
              onSubmit={handleSaveArticle}
              className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-soft)] pb-3">
                <h2 className="font-bengali text-lg font-bold">
                  {editingArticleId === "new" ? "নতুন প্রবন্ধ তৈরি" : "প্রবন্ধ সম্পাদনা"}
                </h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewMarkdown((v) => !v)}
                    className="btn-logo-outline inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>{previewMarkdown ? "এডিটরে ফিরুন" : "প্রিভিউ দেখুন"}</span>
                  </button>
                  {articleStatus && (
                    <span className="text-xs font-semibold text-emerald-700 dark:text-[#E0CEBA]">
                      ✓ {articleStatus}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    English / Primary Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={articleForm.title}
                    onChange={(e) => setArticleForm({ ...articleForm, title: e.target.value })}
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    বাংলা শিরোনাম (Bengali Title)
                  </label>
                  <input
                    type="text"
                    value={articleForm.title_bn}
                    onChange={(e) => setArticleForm({ ...articleForm, title_bn: e.target.value })}
                    className="font-bengali w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Category</label>
                  <input
                    type="text"
                    required
                    value={articleForm.category}
                    onChange={(e) => setArticleForm({ ...articleForm, category: e.target.value })}
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Slug (optional auto-generated)
                  </label>
                  <input
                    type="text"
                    value={articleForm.slug}
                    onChange={(e) => setArticleForm({ ...articleForm, slug: e.target.value })}
                    placeholder="my-article-slug"
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Author Name</label>
                  <input
                    type="text"
                    value={articleForm.author_name}
                    onChange={(e) =>
                      setArticleForm({ ...articleForm, author_name: e.target.value })
                    }
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-sm font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={articleForm.is_published}
                      onChange={(e) =>
                        setArticleForm({ ...articleForm, is_published: e.target.checked })
                      }
                    />
                    <span>Publish immediately (প্রকাশ করুন)</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Short Excerpt</label>
                <textarea
                  rows={2}
                  value={articleForm.excerpt}
                  onChange={(e) => setArticleForm({ ...articleForm, excerpt: e.target.value })}
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="font-bengali block text-xs font-semibold mb-1.5">
                  পোস্ট / প্রবন্ধের মূল লেখা (Rich Text ও HTML কোড এডিটর) *
                </label>
                {previewMarkdown ? (
                  <div className="min-h-[340px] rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-6">
                    <MarkdownRenderer content={articleForm.content} />
                  </div>
                ) : (
                  <RichTextEditor
                    value={articleForm.content}
                    onChange={(nextContent) =>
                      setArticleForm((prev) => ({ ...prev, content: nextContent }))
                    }
                    editorKey={editingArticleId}
                    placeholder="এখানে প্রবন্ধ লিখুন — হেডিং (H1-H3), তালিকা, উদ্ধৃতি, কার্ড বক্স ও অটো ফরম্যাট ক্লিন ব্যবহার করতে পারেন..."
                  />
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={articleSaving}
                  className="btn-logo inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm disabled:opacity-60 cursor-pointer"
                >
                  <Save className="h-4 w-4" />
                  <span>{articleSaving ? "Saving..." : "Save Article to D1"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAB 4: Subscribers & Members */}
      {tab === "community" && (
        <div className="space-y-8">
          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bengali text-lg font-bold">
                নিউজলেটার সাবস্ক্রাইবার ({subscribers.length})
              </h2>
              <button
                type="button"
                onClick={exportSubscribersCsv}
                className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export CSV</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border-soft)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="py-2 pr-4">Email</th>
                    <th className="py-2 pr-4">Name</th>
                    <th className="py-2 pr-4">Language</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-soft)]/50">
                  {subscribers.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2.5 pr-4 font-medium">{s.email}</td>
                      <td className="py-2.5 pr-4">{s.name || "—"}</td>
                      <td className="py-2.5 pr-4 uppercase">{s.preferred_language}</td>
                      <td className="py-2.5 pr-4">{s.status}</td>
                      <td className="py-2.5 pr-4">{s.source}</td>
                    </tr>
                  ))}
                  {subscribers.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-[var(--text-secondary)]">
                        No subscribers yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 space-y-4">
            <h2 className="font-bengali text-lg font-bold">
              নিবন্ধিত সদস্যবৃন্দ ({members.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border-soft)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="py-2 pr-4">Name</th>
                    <th className="py-2 pr-4">Email</th>
                    <th className="py-2 pr-4">Role</th>
                    <th className="py-2 pr-4">Tier</th>
                    <th className="py-2 pr-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-soft)]/50">
                  {members.map((m) => (
                    <tr key={m.email}>
                      <td className="py-2.5 pr-4 font-medium">{m.full_name}</td>
                      <td className="py-2.5 pr-4">{m.email}</td>
                      <td className="py-2.5 pr-4">
                        <select
                          value={m.role}
                          onChange={(e) =>
                            m.id &&
                            void handleMemberUpdate(m.id, {
                              role: e.target.value as MemberProfile["role"],
                            })
                          }
                          className="rounded border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2 py-1"
                        >
                          <option value="member">member</option>
                          <option value="admin">admin</option>
                        </select>
                      </td>
                      <td className="py-2.5 pr-4">
                        <select
                          value={m.membership_tier}
                          onChange={(e) =>
                            m.id &&
                            void handleMemberUpdate(m.id, {
                              membership_tier: e.target.value as MemberProfile["membership_tier"],
                            })
                          }
                          className="rounded border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2 py-1"
                        >
                          <option value="free">free</option>
                          <option value="supporter">supporter</option>
                          <option value="patron">patron</option>
                        </select>
                      </td>
                      <td className="py-2.5 pr-4">
                        <select
                          value={m.membership_status}
                          onChange={(e) =>
                            m.id &&
                            void handleMemberUpdate(m.id, {
                              membership_status: e.target
                                .value as MemberProfile["membership_status"],
                            })
                          }
                          className="rounded border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2 py-1"
                        >
                          <option value="active">active</option>
                          <option value="pending">pending</option>
                          <option value="cancelled">cancelled</option>
                          <option value="suspended">suspended</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                  {members.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-[var(--text-secondary)]">
                        No registered members yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Donations, Funds, Social Activities & Volunteers */}
      {tab === "welfare" && (
        <div className="space-y-8">
          {welfareStatus && (
            <div className="rounded-xl bg-emerald-700/10 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:border dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]">
              ✓ {welfareStatus}
            </div>
          )}

          {/* Donations Ledger */}
          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bengali text-lg font-bold">
                  অনুদানের তালিকা ও যাচাই ({donations.length})
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Verify করলে অনুদানের পরিমাণ স্বয়ংক্রিয়ভাবে সংশ্লিষ্ট তহবিলের সংগৃহীত অঙ্কে যুক্ত
                  হবে।
                </p>
              </div>
              <button
                type="button"
                onClick={exportDonationsCsv}
                className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Donations CSV</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border-soft)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="py-2 pr-4">Receipt</th>
                    <th className="py-2 pr-4">Fund</th>
                    <th className="py-2 pr-4">Donor / Contact</th>
                    <th className="py-2 pr-4">Amount</th>
                    <th className="py-2 pr-4">Method / TrxID</th>
                    <th className="py-2 pr-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-soft)]/50">
                  {donations.map((d) => (
                    <tr key={d.id}>
                      <td className="py-2.5 pr-4 font-mono font-bold">{d.receipt_no}</td>
                      <td className="py-2.5 pr-4">{d.fund_title}</td>
                      <td className="py-2.5 pr-4">
                        <div className="font-medium">{d.donor_name}</div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          {d.donor_contact}
                        </div>
                      </td>
                      <td className="py-2.5 pr-4 font-bold">{formatBdt(d.amount)}</td>
                      <td className="py-2.5 pr-4">
                        <div>{PAYMENT_METHOD_LABELS[d.payment_method]}</div>
                        {d.transaction_ref && (
                          <div className="font-mono text-[11px] text-[var(--text-secondary)]">
                            {d.transaction_ref}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-4">
                        <select
                          value={d.payment_status}
                          onChange={(e) =>
                            void handleDonationStatus(d.id, e.target.value as PaymentStatus)
                          }
                          className="rounded border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2 py-1"
                        >
                          {(["pending", "verified", "rejected"] as PaymentStatus[]).map((st) => (
                            <option key={st} value={st}>
                              {PAYMENT_STATUS_LABELS[st]}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                  {donations.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-[var(--text-secondary)]">
                        এখনো কোনো অনুদান রেকর্ড আসেনি।
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Add Fund & Add Activity */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 space-y-4">
              <h3 className="font-bengali text-lg font-bold">
                অনুদান তহবিলসমূহ ({funds.length})
              </h3>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {funds.map((f) => (
                  <div
                    key={f.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold truncate">{f.title_bn}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        সূরা {toBengaliDigits(f.quran_ref)} • সংগৃহীত {formatBdt(f.raised_amount)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <details className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-3">
                <summary className="cursor-pointer text-xs font-bold">+ নতুন তহবিল যুক্ত করুন</summary>
                <form onSubmit={handleCreateFund} className="mt-3 space-y-2.5 text-xs">
                  <input
                    type="text"
                    required
                    placeholder="বাংলা শিরোনাম *"
                    value={newFund.title_bn}
                    onChange={(e) => setNewFund({ ...newFund, title_bn: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5"
                  />
                  <input
                    type="text"
                    required
                    placeholder="English Title *"
                    value={newFund.title_en}
                    onChange={(e) => setNewFund({ ...newFund, title_en: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      placeholder="কুরআন আয়াত (যেমন 2:261)"
                      value={newFund.quran_ref}
                      onChange={(e) => setNewFund({ ...newFund, quran_ref: e.target.value })}
                      className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5"
                    />
                    <input
                      type="number"
                      placeholder="লক্ষ্যমাত্রা (৳)"
                      value={newFund.target_amount}
                      onChange={(e) => setNewFund({ ...newFund, target_amount: e.target.value })}
                      className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5"
                    />
                  </div>
                  <textarea
                    rows={2}
                    required
                    placeholder="বিবরণ *"
                    value={newFund.description_bn}
                    onChange={(e) => setNewFund({ ...newFund, description_bn: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5"
                  />
                  <button type="submit" className="btn-logo rounded-lg px-4 py-2 text-xs cursor-pointer">
                    সংরক্ষণ করুন
                  </button>
                </form>
              </details>
            </div>

            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 space-y-4">
              <h3 className="font-bengali text-lg font-bold">
                সামাজিক কার্যক্রমসমূহ ({activities.length})
              </h3>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {activities.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold truncate">{a.title_bn}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {PILLAR_LABELS[a.pillar]} • আয়াত {a.quran_ref}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteActivity(a.id)}
                      className="text-rose-600 dark:text-[#E0CEBA] hover:underline shrink-0 cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
              <details className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-3">
                <summary className="cursor-pointer text-xs font-bold">+ নতুন কার্যক্রম যুক্ত করুন</summary>
                <form onSubmit={handleCreateActivity} className="mt-3 space-y-2.5 text-xs">
                  <input
                    type="text"
                    required
                    placeholder="কার্যক্রমের বাংলা নাম *"
                    value={newActivity.title_bn}
                    onChange={(e) => setNewActivity({ ...newActivity, title_bn: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5"
                  />
                  <input
                    type="text"
                    required
                    placeholder="English Title *"
                    value={newActivity.title_en}
                    onChange={(e) => setNewActivity({ ...newActivity, title_en: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={newActivity.pillar}
                      onChange={(e) =>
                        setNewActivity({ ...newActivity, pillar: e.target.value as ActivityPillar })
                      }
                      className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 py-1.5"
                    >
                      <option value="education">কুরআন শিক্ষা</option>
                      <option value="service">মানবকল্যাণ</option>
                      <option value="dawah">দাওয়াহ ও সমাজ</option>
                    </select>
                    <input
                      type="text"
                      required
                      placeholder="আয়াত রেফ (যেমন 2:177)"
                      value={newActivity.quran_ref}
                      onChange={(e) => setNewActivity({ ...newActivity, quran_ref: e.target.value })}
                      className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5"
                    />
                  </div>
                  <textarea
                    rows={2}
                    required
                    placeholder="সংক্ষিপ্ত বিবরণ *"
                    value={newActivity.summary_bn}
                    onChange={(e) => setNewActivity({ ...newActivity, summary_bn: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5"
                  />
                  <button type="submit" className="btn-logo rounded-lg px-4 py-2 text-xs cursor-pointer">
                    সংরক্ষণ করুন
                  </button>
                </form>
              </details>
            </div>
          </div>

          {/* Volunteers */}
          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 space-y-4">
            <h2 className="font-bengali text-lg font-bold">
              স্বেচ্ছাসেবক আবেদনসমূহ ({volunteers.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border-soft)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="py-2 pr-4">Name</th>
                    <th className="py-2 pr-4">Phone / Email</th>
                    <th className="py-2 pr-4">District</th>
                    <th className="py-2 pr-4">Role</th>
                    <th className="py-2 pr-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-soft)]/50">
                  {volunteers.map((v) => (
                    <tr key={v.id}>
                      <td className="py-2.5 pr-4 font-medium">{v.full_name}</td>
                      <td className="py-2.5 pr-4">
                        <div>{v.phone}</div>
                        <div className="text-[11px] text-[var(--text-secondary)]">{v.email}</div>
                      </td>
                      <td className="py-2.5 pr-4">{v.district || "—"}</td>
                      <td className="py-2.5 pr-4">{v.role_interest}</td>
                      <td className="py-2.5 pr-4">
                        <select
                          value={v.status}
                          onChange={(e) =>
                            void handleVolunteerStatus(v.id, e.target.value as VolunteerStatus)
                          }
                          className="rounded border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2 py-1"
                        >
                          <option value="pending">pending</option>
                          <option value="approved">approved</option>
                          <option value="active">active</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                  {volunteers.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-[var(--text-secondary)]">
                        এখনো কোনো স্বেচ্ছাসেবক আবেদন নেই।
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
