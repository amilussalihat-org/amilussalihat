import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  BookOpen,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Hash,
  HeartHandshake,
  LayoutDashboard,
  LayoutGrid,
  Link2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type {
  ActivityPillar,
  Article,
  ArticleComment,
  AuthProvidersStatus,
  Ayah,
  AyahWord,
  DonationFund,
  DonationRecord,
  FundCategory,
  MemberProfile,
  PaymentStatus,
  SocialActivity,
  SocialLinksSettings,
  Subscriber,
  Surah,
  TranslationSource,
  VolunteerApplication,
  VolunteerStatus,
} from "../../shared/types";
import {
  GoogleSignInButton,
  formatOAuthErrorMessage,
} from "../components/GoogleSignInButton";
import { buildAutoExcerpt, ensureEditorHtml, stripHtmlToText } from "../../shared/post-html";
import { isEditorialTranslationSlug } from "../../shared/quran-search";
import {
  ADMIN_OFFICIAL_CATEGORY,
  DEFAULT_SOCIAL_LINKS,
  isReservedAdminCategory,
  parseArticleCategories,
  parseArticleTags,
} from "../../shared/site-settings";
import { MarkdownRenderer } from "../components/MarkdownRenderer";
import { AdminPageCopyEditor } from "../components/AdminPageCopyEditor";
import { AdminPagesManager } from "../components/AdminPagesManager";
import { ArticleMediaInputs } from "../components/ArticleMediaInputs";
import { RichTextEditor } from "../components/RichTextEditor";
import { useApp } from "../context/AppContext";
import { apiFetch, clearClientApiCache } from "../lib/api";
import {
  instantTranslateBnToEnCached as instantTranslateBnToEn,
  localizeDigits,
} from "../lib/translate-runtime";
import {
  formatBdt,
  formatNumber,
  getPaymentMethodLabel,
  getPaymentStatusLabel,
  getPillarLabel,
} from "../lib/format";

interface AdminArticleComment extends ArticleComment {
  author_email?: string;
  article_slug?: string | null;
  article_title?: string | null;
  article_title_bn?: string | null;
}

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

type AdminTab = "overview" | "welfare" | "quran" | "articles" | "pages" | "page-copy" | "community";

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
  const { user, lang, t, authLoading, setUser, refreshAuth, logout } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = (searchParams.get("tab") as AdminTab) || "overview";
  const [tab, setTab] = useState<AdminTab>(
    ["overview", "welfare", "quran", "articles", "pages", "page-copy", "community"].includes(initialTab)
      ? initialTab
      : "overview"
  );

  // Admin Login Form
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);
  const [authProviders, setAuthProviders] = useState<AuthProvidersStatus | null>(null);
  const [memberResetLinkInfo, setMemberResetLinkInfo] = useState<{
    email: string;
    resetUrl: string;
  } | null>(null);
  const [resetLinkBusyId, setResetLinkBusyId] = useState<number | null>(null);
  const [resetLinkCopied, setResetLinkCopied] = useState(false);

  const oauthErrorParam = searchParams.get("oauth_error");
  useEffect(() => {
    const mapped = formatOAuthErrorMessage(oauthErrorParam, t);
    if (mapped) setLoginError(mapped);
  }, [oauthErrorParam, t]);

  useEffect(() => {
    if (user && user.role === "admin") return;
    let active = true;
    apiFetch<AuthProvidersStatus>("/api/auth/providers")
      .then((res) => {
        if (active) setAuthProviders(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user]);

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
  const [purgingCache, setPurgingCache] = useState(false);
  const [quranStatus, setQuranStatus] = useState<string | null>(null);

  // Overview & Footer Social Links
  const [socialLinksForm, setSocialLinksForm] = useState<SocialLinksSettings>(DEFAULT_SOCIAL_LINKS);
  const [socialLinksSaving, setSocialLinksSaving] = useState(false);
  const [socialLinksStatus, setSocialLinksStatus] = useState<string | null>(null);

  // Articles Manager
  const [articles, setArticles] = useState<Article[]>([]);
  const [availableCategories, setAvailableCategories] = useState<string[]>([
    ADMIN_OFFICIAL_CATEGORY,
    "Quranic Reflections",
    "Social Welfare",
    "Taqwa & Character",
  ]);
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newTagInput, setNewTagInput] = useState("");
  const [creatingTaxonomy, setCreatingTaxonomy] = useState(false);
  const [editingTaxonomy, setEditingTaxonomy] = useState<{
    kind: "category" | "tag";
    oldName: string;
  } | null>(null);
  const [editingTaxonomyValue, setEditingTaxonomyValue] = useState("");
  const [deletingTaxonomy, setDeletingTaxonomy] = useState<{
    kind: "category" | "tag";
    name: string;
  } | null>(null);
  const [adminComments, setAdminComments] = useState<AdminArticleComment[]>([]);
  const [editingArticleId, setEditingArticleId] = useState<number | "new">("new");
  const [articleForm, setArticleForm] = useState({
    slug: "",
    title: "",
    title_bn: "",
    category: ADMIN_OFFICIAL_CATEGORY,
    categories: [ADMIN_OFFICIAL_CATEGORY] as string[],
    tags: [] as string[],
    cover_image: "",
    video_url: "",
    author_name: "আমিলুস সালিহাত সম্পাদকীয়",
    excerpt: "",
    content: "",
    is_published: true,
  });
  const [previewMarkdown, setPreviewMarkdown] = useState(false);
  const [excerptAutoSynced, setExcerptAutoSynced] = useState(true);
  const [articleStatus, setArticleStatus] = useState<{
    type: "success" | "error";
    text: string;
    slug?: string;
  } | null>(null);
  const [articleSaving, setArticleSaving] = useState(false);

  // Community (Subscribers & Members)
  const [subscribers, setSubscribers] = useState<Subscriber[]>([]);
  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [memberUpdateToast, setMemberUpdateToast] = useState<string | null>(null);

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
    const [ov, su, sl] = await Promise.all([
      apiFetch<{ stats: AdminStats }>("/api/admin/overview"),
      apiFetch<{ surahs: Surah[] }>("/api/surahs"),
      apiFetch<{ socialLinks: SocialLinksSettings }>("/api/admin/site-settings/social-links").catch(
        () => ({ socialLinks: DEFAULT_SOCIAL_LINKS })
      ),
    ]);
    setStats(ov.stats);
    setSurahs(su.surahs);
    if (sl?.socialLinks) {
      setSocialLinksForm(sl.socialLinks);
    }
  }, [isAdmin]);

  const loadSurahForEditor = useCallback(
    async (num: number) => {
      if (!isAdmin) return;
      const res = await apiFetch<{
        surah: Surah;
        ayahs: Ayah[];
        translation_sources?: TranslationSource[];
      }>(`/api/admin/surahs/${num}`);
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
    const [res, commentsRes] = await Promise.all([
      apiFetch<{ articles: Article[]; categories?: string[]; tags?: string[] }>(
        "/api/admin/articles"
      ),
      apiFetch<{ comments: AdminArticleComment[] }>("/api/admin/comments").catch(() => ({
        comments: [],
      })),
    ]);
    setArticles(Array.isArray(res.articles) ? res.articles : []);
    if (Array.isArray(res.categories) && res.categories.length > 0) {
      setAvailableCategories(res.categories);
    }
    if (Array.isArray(res.tags)) {
      setAvailableTags(res.tags);
    }
    setAdminComments(Array.isArray(commentsRes?.comments) ? commentsRes.comments : []);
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
    const cleanHtml = ensureEditorHtml(art.content);
    const existingExcerpt = art.excerpt.trim();
    const autoExcerpt = buildAutoExcerpt(cleanHtml || art.content);
    setEditingArticleId(art.id);
    setExcerptAutoSynced(!existingExcerpt || existingExcerpt === autoExcerpt);
    setArticleForm({
      slug: art.slug,
      title: art.title !== art.title_bn ? art.title : "",
      title_bn: art.title_bn || art.title,
      category: art.category,
      categories: parseArticleCategories(art.categories, art.category),
      tags: parseArticleTags(art.tags),
      cover_image: art.cover_image || "",
      video_url: art.video_url || "",
      author_name: art.author_name,
      excerpt: existingExcerpt || autoExcerpt,
      content: cleanHtml,
      is_published: art.is_published === 1,
    });
    setArticleStatus(null);
  }

  function resetArticleForm() {
    if (searchParams.has("articleId")) {
      const next = new URLSearchParams(searchParams);
      next.delete("articleId");
      setSearchParams(next, { replace: true });
    }
    setEditingArticleId("new");
    setExcerptAutoSynced(true);
    setArticleForm({
      slug: "",
      title: "",
      title_bn: "",
      category: ADMIN_OFFICIAL_CATEGORY,
      categories: [ADMIN_OFFICIAL_CATEGORY],
      tags: [],
      cover_image: "",
      video_url: "",
      author_name: "আমিলুস সালিহাত সম্পাদকীয়",
      excerpt: "",
      content: "",
      is_published: true,
    });
    setArticleStatus(null);
  }

  async function handleCreateCategory() {
    const clean = newCategoryName.trim();
    if (!clean || creatingTaxonomy) return;
    setCreatingTaxonomy(true);
    setArticleStatus(null);
    try {
      const res = await apiFetch<{ created: string; categories: string[]; tags: string[] }>(
        "/api/admin/taxonomies",
        {
          method: "POST",
          body: JSON.stringify({ kind: "category", name: clean }),
        }
      );
      setAvailableCategories(res.categories);
      setAvailableTags(res.tags);
      setArticleForm((prev) => ({
        ...prev,
        category: res.created,
        categories: parseArticleCategories(
          [...prev.categories, res.created, ADMIN_OFFICIAL_CATEGORY],
          res.created
        ),
      }));
      setNewCategoryName("");
    } catch (err) {
      setArticleStatus({
        type: "error",
        text: err instanceof Error ? err.message : t("ক্যাটাগরি তৈরি করা যায়নি।", "Failed to create category."),
      });
    } finally {
      setCreatingTaxonomy(false);
    }
  }

  async function handleCreateAndAttachTags() {
    const rawTags = parseArticleTags(newTagInput);
    if (rawTags.length === 0 || creatingTaxonomy) return;
    setCreatingTaxonomy(true);
    setArticleStatus(null);
    try {
      let latestCategories = availableCategories;
      let latestTags = availableTags;
      for (const tg of rawTags) {
        const res = await apiFetch<{ created: string; categories: string[]; tags: string[] }>(
          "/api/admin/taxonomies",
          {
            method: "POST",
            body: JSON.stringify({ kind: "tag", name: tg }),
          }
        );
        latestCategories = res.categories;
        latestTags = res.tags;
      }
      setAvailableCategories(latestCategories);
      setAvailableTags(latestTags);
      setArticleForm((prev) => ({
        ...prev,
        tags: parseArticleTags([...prev.tags, ...rawTags]),
      }));
      setNewTagInput("");
    } catch (err) {
      setArticleStatus({
        type: "error",
        text: err instanceof Error ? err.message : t("ট্যাগ যুক্ত করা যায়নি।", "Failed to create tag."),
      });
    } finally {
      setCreatingTaxonomy(false);
    }
  }

  function toggleFormTag(tagName: string) {
    setArticleForm((prev) => {
      const exists = prev.tags.some((tg) => tg.toLowerCase() === tagName.toLowerCase());
      return {
        ...prev,
        tags: exists
          ? prev.tags.filter((tg) => tg.toLowerCase() !== tagName.toLowerCase())
          : [...prev.tags, tagName],
      };
    });
  }

  async function handleRenameTaxonomy() {
    if (!editingTaxonomy || creatingTaxonomy) return;
    const { kind, oldName } = editingTaxonomy;
    const cleanNew = editingTaxonomyValue.trim();
    if (!cleanNew) return;
    if (cleanNew === oldName) {
      setEditingTaxonomy(null);
      return;
    }

    setCreatingTaxonomy(true);
    setArticleStatus(null);
    try {
      const res = await apiFetch<{ renamed: string; categories: string[]; tags: string[] }>(
        "/api/admin/taxonomies",
        {
          method: "PUT",
          body: JSON.stringify({ kind, oldName, newName: cleanNew }),
        }
      );
      clearClientApiCache();
      if (Array.isArray(res.categories) && res.categories.length > 0) {
        setAvailableCategories(res.categories);
      }
      if (Array.isArray(res.tags)) {
        setAvailableTags(res.tags);
      }
      const oldLower = oldName.toLowerCase();
      if (kind === "category") {
        setArticleForm((prev) => {
          const nextPrimary = prev.category.toLowerCase() === oldLower ? res.renamed : prev.category;
          const nextList = parseArticleCategories(
            prev.categories.map((c) => (c.toLowerCase() === oldLower ? res.renamed : c)),
            nextPrimary
          );
          return {
            ...prev,
            category: nextPrimary,
            categories: nextList,
          };
        });
        setArticles((prev) =>
          prev.map((a) => ({
            ...a,
            category: a.category.toLowerCase() === oldLower ? res.renamed : a.category,
            categories: parseArticleCategories(
              parseArticleCategories(a.categories, a.category).map((c) =>
                c.toLowerCase() === oldLower ? res.renamed : c
              )
            ),
          }))
        );
        setArticleStatus({
          type: "success",
          text: t(
            `ক্যাটাগরি "${oldName}" পরিবর্তন করে "${res.renamed}" করা হয়েছে।`,
            `Category "${oldName}" renamed to "${res.renamed}".`
          ),
        });
      } else {
        setArticleForm((prev) => ({
          ...prev,
          tags: parseArticleTags(
            prev.tags.map((tg) => (tg.toLowerCase() === oldLower ? res.renamed : tg))
          ),
        }));
        setArticleStatus({
          type: "success",
          text: t(
            `ট্যাগ "#${oldName}" পরিবর্তন করে "#${res.renamed}" করা হয়েছে।`,
            `Tag "#${oldName}" renamed to "#${res.renamed}".`
          ),
        });
      }
      setEditingTaxonomy(null);
      setEditingTaxonomyValue("");
      void loadArticles();
    } catch (err) {
      setArticleStatus({
        type: "error",
        text: err instanceof Error ? err.message : t("নাম পরিবর্তন করা যায়নি।", "Failed to rename."),
      });
    } finally {
      setCreatingTaxonomy(false);
    }
  }

  async function handleDeleteTaxonomy(kind: "category" | "tag", name: string) {
    if (creatingTaxonomy) return;
    setCreatingTaxonomy(true);
    setArticleStatus(null);
    try {
      const res = await apiFetch<{ categories: string[]; tags: string[] }>(
        "/api/admin/taxonomies",
        {
          method: "DELETE",
          body: JSON.stringify({ kind, name }),
        }
      );
      clearClientApiCache();
      const nextCats = res.categories ?? [];
      const nextTags = res.tags ?? [];
      setAvailableCategories(nextCats.length > 0 ? nextCats : ["Quranic Reflections"]);
      setAvailableTags(nextTags);

      const targetLower = name.toLowerCase();
      if (kind === "category") {
        setArticleForm((prev) => {
          const remaining = prev.categories.filter((c) => c.toLowerCase() !== targetLower);
          const nextPrimary =
            prev.category.toLowerCase() === targetLower
              ? remaining[0] || nextCats[0] || ADMIN_OFFICIAL_CATEGORY
              : prev.category;
          return {
            ...prev,
            category: nextPrimary,
            categories: parseArticleCategories(remaining, nextPrimary),
          };
        });
        setArticleStatus({
          type: "success",
          text: t(`ক্যাটাগরি "${name}" মুছে ফেলা হয়েছে।`, `Category "${name}" deleted.`),
        });
      } else {
        setArticleForm((prev) => ({
          ...prev,
          tags: prev.tags.filter((tg) => tg.toLowerCase() !== targetLower),
        }));
        setArticleStatus({
          type: "success",
          text: t(`ট্যাগ "#${name}" মুছে ফেলা হয়েছে।`, `Tag "#${name}" deleted.`),
        });
      }
      setDeletingTaxonomy(null);
      void loadArticles();
    } catch (err) {
      setArticleStatus({
        type: "error",
        text: err instanceof Error ? err.message : t("মুছে ফেলা যায়নি।", "Failed to delete."),
      });
    } finally {
      setCreatingTaxonomy(false);
    }
  }

  async function handleSaveSocialLinks(e: FormEvent) {
    e.preventDefault();
    setSocialLinksSaving(true);
    setSocialLinksStatus(null);
    try {
      const res = await apiFetch<{ socialLinks: SocialLinksSettings }>(
        "/api/admin/site-settings/social-links",
        {
          method: "PUT",
          body: JSON.stringify(socialLinksForm),
        }
      );
      if (res.socialLinks) {
        setSocialLinksForm(res.socialLinks);
        clearClientApiCache();
        window.dispatchEvent(
          new CustomEvent<SocialLinksSettings>("amilus:social-links-updated", {
            detail: res.socialLinks,
          })
        );
      }
      setSocialLinksStatus(
        t(
          "ফুটারের সোশ্যাল মিডিয়া লিংক সফলভাবে সংরক্ষিত হয়েছে!",
          "Footer social media links saved successfully."
        )
      );
    } catch (err) {
      setSocialLinksStatus(
        err instanceof Error ? err.message : t("লিংক সংরক্ষণ করা যায়নি।", "Failed to save links.")
      );
    } finally {
      setSocialLinksSaving(false);
    }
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
      setUser(res.user);
      await refreshAuth();
      if (res.user.role !== "admin") {
        setLoginError(
          t(
            "সাইন-ইন করা অ্যাকাউন্টটিতে অ্যাডমিন অনুমোদন নেই।",
            "Signed in account does not have admin privileges."
          )
        );
      }
    } catch (err) {
      setLoginError(
        err instanceof Error
          ? err.message
          : t("সাইন-ইন তথ্য সঠিক নয়।", "Invalid admin credentials.")
      );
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
        surah_number: ayahDraft.surah_number,
        ayah_number: ayahDraft.ayah_number,
        verse_key: `${ayahDraft.surah_number}:${ayahDraft.ayah_number}`,
        arabic_text: ayahDraft.arabic_text,
        transliteration: ayahDraft.transliteration,
        transliteration_bn: ayahDraft.transliteration_bn,
        tafsir_note_bn: ayahDraft.tafsir_note_bn,
        tafsir_note_en: ayahDraft.tafsir_note_en,
        translations: [
          {
            source_slug: "amilus_bn",
            translation_text: ayahDraft.translations.amilus_bn ?? "",
          },
          {
            source_slug: "amilus_en",
            translation_text: ayahDraft.translations.amilus_en ?? "",
          },
        ],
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

      clearClientApiCache();
      if (selectedAyahId === "new") {
        await loadSurahForEditor(selectedSurahNum);
      } else if (res.ayah) {
        setAyahs((prev) => prev.map((a) => (a.id === res.ayah.id ? res.ayah : a)));
      }
      if (res.ayah) selectAyahForEdit(res.ayah);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("amilus:sync"));
      }
      setQuranStatus(
        t(
          `আয়াত ${ayahDraft.surah_number}:${ayahDraft.ayah_number} ও আমিলুস সালিহাত অনুবাদ ডাটাবেজে সংরক্ষিত হয়েছে ✓`,
          `Ayah ${ayahDraft.surah_number}:${ayahDraft.ayah_number} & Amilus Salihat translations saved to database ✓`
        )
      );
    } catch (err) {
      setQuranStatus(err instanceof Error ? err.message : "Failed to save Ayah.");
    } finally {
      setQuranSaving(false);
    }
  }

  async function handlePurgeSurahCache() {
    setPurgingCache(true);
    setQuranStatus(null);
    try {
      await apiFetch("/api/admin/cache/purge", {
        method: "POST",
        body: JSON.stringify({ surahNumber: selectedSurahNum }),
      });
      await loadSurahForEditor(selectedSurahNum);
      setQuranStatus(
        t(
          "সূরার D1 ডেটা, সার্চ ইনডেক্স ও Edge ক্যাশ রিফ্রেশ হয়েছে।",
          "Surah D1 data, search index & Edge cache purged."
        )
      );
    } catch (err) {
      setQuranStatus(err instanceof Error ? err.message : "Failed to purge cache.");
    } finally {
      setPurgingCache(false);
    }
  }

  async function handleSaveArticle(e: FormEvent) {
    e.preventDefault();
    const titleBn = articleForm.title_bn.trim();
    if (titleBn.length < 2) {
      setArticleStatus({
        type: "error",
        text: t(
          "প্রবন্ধের শিরোনাম কমপক্ষে ২ অক্ষরের হতে হবে।",
          "Article title must be at least 2 characters."
        ),
      });
      return;
    }
    if (stripHtmlToText(articleForm.content).length < 2) {
      setArticleStatus({
        type: "error",
        text: t(
          "প্রবন্ধের মূল লেখা ফাঁকা রাখা যাবে না।",
          "Article body must be at least 2 characters."
        ),
      });
      return;
    }
    setArticleSaving(true);
    setArticleStatus(null);
    try {
      const editingExisting =
        typeof editingArticleId === "number"
          ? articles.find((a) => a.id === editingArticleId)
          : undefined;
      const keepLegacyEnTitle =
        editingExisting &&
        editingExisting.title_bn === titleBn &&
        editingExisting.title !== editingExisting.title_bn
          ? editingExisting.title
          : "";
      const extraTypedTags = parseArticleTags(newTagInput);
      const mergedTags = parseArticleTags([...articleForm.tags, ...extraTypedTags]);
      const isAdminOwned =
        !editingExisting ||
        editingExisting.author_member_id == null ||
        (user?.id != null && Number(editingExisting.author_member_id) === Number(user.id));
      const mergedCategories = parseArticleCategories(
        [
          ...articleForm.categories,
          ...(isAdminOwned ? [ADMIN_OFFICIAL_CATEGORY] : []),
        ],
        articleForm.category.trim() || ADMIN_OFFICIAL_CATEGORY
      );
      const body = {
        ...articleForm,
        title: keepLegacyEnTitle,
        title_bn: titleBn,
        excerpt: articleForm.excerpt.trim() || buildAutoExcerpt(articleForm.content),
        category: articleForm.category.trim() || ADMIN_OFFICIAL_CATEGORY,
        categories: mergedCategories,
        tags: mergedTags,
        author_name: articleForm.author_name.trim() || "আমিলুস সালিহাত সম্পাদকীয়",
        slug: articleForm.slug.trim(),
      };
      if (extraTypedTags.length > 0) setNewTagInput("");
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
      if (!res.article) {
        throw new Error(t("সার্ভার থেকে প্রবন্ধের তথ্য পাওয়া যায়নি।", "Failed to save article."));
      }
      if (searchParams.has("articleId")) {
        const next = new URLSearchParams(searchParams);
        next.delete("articleId");
        setSearchParams(next, { replace: true });
      }
      loadArticleIntoForm(res.article);
      setArticleStatus({
        type: "success",
        text: t("প্রবন্ধ সফলভাবে সেভ হয়েছে!", "Article saved to D1."),
        slug: res.article.slug,
      });
      void loadArticles().catch(() => {});
    } catch (err) {
      setArticleStatus({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : t("প্রবন্ধ সেভ করা যায়নি।", "Failed to save article."),
      });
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
    if (!window.confirm(`Delete "${art.title_bn || art.title}" permanently from D1?`)) return;
    await apiFetch(`/api/admin/articles/${art.id}`, { method: "DELETE" });
    if (editingArticleId === art.id) resetArticleForm();
    await loadArticles();
  }

  async function handleDeleteAdminComment(commentId: number) {
    if (!window.confirm(t("এই মন্তব্যটি মুছে ফেলতে চান?", "Delete this comment permanently?"))) {
      return;
    }
    await apiFetch(`/api/admin/comments/${commentId}`, { method: "DELETE" });
    setAdminComments((prev) => prev.filter((c) => c.id !== commentId));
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
    if (patch.role === "author") {
      setMemberUpdateToast(
        t(
          "সদস্যকে লেখক (Author) প্রিভিলিজ দেয়া হয়েছে — তিনি এখন /author প্যানেল থেকে পোস্ট দিতে পারবেন।",
          "Member granted Author privilege — they can now publish posts from /author."
        )
      );
    } else if (patch.role) {
      setMemberUpdateToast(
        t("সদস্যের ভূমিকা আপডেট করা হয়েছে।", "Member role updated.")
      );
    }
  }

  async function handleGenerateMemberResetLink(memberId: number) {
    setResetLinkBusyId(memberId);
    setResetLinkCopied(false);
    try {
      const res = await apiFetch<{ resetUrl: string; email: string }>(
        `/api/admin/members/${memberId}/reset-link`,
        { method: "POST" }
      );
      setMemberResetLinkInfo({ email: res.email, resetUrl: res.resetUrl });
    } catch (err) {
      setLoginError(
        err instanceof Error
          ? err.message
          : t("রিসেট লিংক তৈরি করা যায়নি।", "Could not generate reset link.")
      );
    } finally {
      setResetLinkBusyId(null);
    }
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
    setWelfareStatus(t("অনুদান স্ট্যাটাস D1-এ আপডেট হয়েছে।", "Donation status updated."));
    await Promise.all([loadWelfare(), loadOverviewAndSurahs()]);
  }

  async function handleVolunteerStatus(id: number, status: VolunteerStatus) {
    await apiFetch(`/api/admin/volunteers/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    setWelfareStatus(t("স্বেচ্ছাসেবক স্ট্যাটাস আপডেট হয়েছে।", "Volunteer status updated."));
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
    setWelfareStatus(t("নতুন তহবিল D1-এ যুক্ত হয়েছে।", "New fund created in D1."));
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
    setWelfareStatus(t("নতুন সামাজিক কার্যক্রম D1-এ যুক্ত হয়েছে।", "New social activity created in D1."));
    await Promise.all([loadWelfare(), loadOverviewAndSurahs()]);
  }

  async function handleDeleteActivity(id: number) {
    if (!window.confirm(t("এই কার্যক্রমটি মুছে ফেলতে চান?", "Delete this activity?"))) return;
    await apiFetch(`/api/admin/activities/${id}`, { method: "DELETE" });
    await Promise.all([loadWelfare(), loadOverviewAndSurahs()]);
  }

  if (authLoading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 text-center text-sm text-[var(--text-secondary)]">
        {t("সেশন যাচাই হচ্ছে...", "Checking session...")}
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
            <h1 className="font-bengali text-2xl font-bold">
              {t("অ্যাডমিন প্যানেল লগইন", "Admin Panel Login")}
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              {t(
                "আমিলুস সালিহাত — সুরক্ষিত Cloudflare D1 লাইভ এডিটর",
                "Protected Cloudflare D1 Live Editor for Amilus Salihat"
              )}
            </p>
          </div>

          {user && user.role !== "admin" && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-900 dark:border-white/30 dark:bg-white/10 dark:text-[#E0CEBA] flex items-center justify-between gap-2">
              <span>
                {t("মেম্বার হিসেবে লগইনকৃত", "Signed in as member")} ({user.email}).{" "}
                {t("অ্যাডমিন অনুমোদন প্রয়োজন।", "Admin role required.")}
              </span>
              <button
                type="button"
                onClick={() => void logout()}
                className="font-bold underline cursor-pointer"
              >
                {t("সাইন আউট", "Sign out")}
              </button>
            </div>
          )}

          <div className="space-y-3">
            <GoogleSignInButton
              nextPath="/admin"
              googleEnabled={authProviders?.googleEnabled}
              label={t("Google দিয়ে অ্যাডমিন লগইন করুন", "Sign in with Google")}
              t={t}
              onUnavailable={(msg) => setLoginError(msg)}
              testId="admin-google-signin"
            />
            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-[var(--border-soft)]" />
              <span className="mx-3 shrink-0 text-[11px] font-medium text-[var(--text-secondary)]">
                {t("অথবা ইমেইল দিয়ে", "or with email")}
              </span>
              <div className="flex-grow border-t border-[var(--border-soft)]" />
            </div>
          </div>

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
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Admin Password
                </label>
                <Link
                  to="/get-involved?auth=forgot&next=%2Fadmin"
                  className="text-xs font-semibold text-emerald-700 hover:underline dark:text-[#E0CEBA]"
                >
                  {t("পাসওয়ার্ড ভুলে গেছেন?", "Forgot password?")}
                </Link>
              </div>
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
              {loggingIn
                ? t("যাচাই হচ্ছে...", "Verifying...")
                : t("অ্যাডমিন ড্যাশবোর্ডে প্রবেশ করুন", "Enter Admin Dashboard")}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-3 py-6 sm:px-6 sm:py-8 lg:px-8 space-y-6 overflow-x-hidden">
      {/* Top Admin Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border-soft)] pb-5">
        <div>
          <h1 className="font-bengali text-2xl sm:text-3xl font-bold">
            {t("অ্যাডমিন কন্ট্রোল ও লাইভ D1 এডিটর", "Admin Control & Live D1 Editor")}
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            {t("সাইন-ইন:", "Signed in as")} <span className="font-semibold">{user.email}</span> •{" "}
            {t("সকল পরিবর্তন সরাসরি Cloudflare D1-এ সংরক্ষিত হয়", "Changes save directly to Cloudflare D1")}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: "overview", labelBn: "সারসংক্ষেপ ও সিঙ্ক", labelEn: "Overview & Sync", icon: LayoutDashboard },
            { id: "welfare", labelBn: "অনুদান ও কার্যক্রম", labelEn: "Donations & Welfare", icon: HeartHandshake },
            { id: "quran", labelBn: "কুরআন ও শব্দার্থ", labelEn: "Quran & WBW Editor", icon: BookOpen },
            { id: "articles", labelBn: "প্রবন্ধ / ব্লগ", labelEn: "Articles / Blog", icon: FileText },
            { id: "pages", labelBn: "পেইজসমূহ (Rich Text)", labelEn: "Pages (Rich Text)", icon: LayoutGrid },
            { id: "page-copy", labelBn: "পেইজ টেক্সট ও বাটন", labelEn: "Page Texts & Buttons", icon: Pencil },
            { id: "community", labelBn: "সাবস্ক্রাইবার ও সদস্য", labelEn: "Subscribers & Members", icon: Users },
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
                <span>{t(item.labelBn, item.labelEn)}</span>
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
              { label: t("মোট সূরা", "Total Surahs"), value: formatNumber(stats?.total_surahs ?? 0, lang) },
              { label: t("D1-এ সূরা", "Loaded Surahs (D1)"), value: formatNumber(stats?.loaded_surahs ?? 0, lang) },
              { label: t("D1-এ আয়াত", "Ayahs in D1"), value: formatNumber(stats?.total_ayahs ?? 0, lang) },
              { label: t("প্রকাশিত প্রবন্ধ", "Published Articles"), value: formatNumber(stats?.published_articles ?? 0, lang) },
              { label: t("সক্রিয় তহবিল", "Active Funds"), value: formatNumber(stats?.active_funds ?? 0, lang) },
              { label: t("মোট সংগৃহীত", "Total Funds Raised"), value: formatBdt(stats?.total_funds_raised ?? 0, lang) },
              { label: t("অপেক্ষমাণ অনুদান", "Pending Donations"), value: formatNumber(stats?.pending_donations ?? 0, lang) },
              { label: t("স্বেচ্ছাসেবক আবেদন", "Volunteer Applications"), value: formatNumber(stats?.total_volunteers ?? 0, lang) },
              { label: t("সক্রিয় সাবস্ক্রাইবার", "Active Subscribers"), value: formatNumber(stats?.active_subscribers ?? 0, lang) },
              { label: t("নিবন্ধিত সদস্য", "Registered Members"), value: formatNumber(stats?.total_members ?? 0, lang) },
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
              {t("যেকোনো সূরা D1-এ সিঙ্ক / ইম্পোর্ট করুন (Surah Importer)", "Sync / Import Surah into D1")}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {t(
                "উসমানী আরবি, শব্দে শব্দে বাংলা ও ইংরেজি অর্থ, উচ্চারণ এবং আয়াত অনুবাদ Cloudflare D1-এ সংরক্ষণ করুন।",
                "Fetch verified Uthmani Arabic, Word-by-Word Bengali & English meanings, transliteration, and Ayah translations into Cloudflare D1 for live editing."
              )}
            </p>
            <form onSubmit={handleSyncSurah} className="flex flex-wrap items-center gap-3">
              <select
                value={syncSurahNum}
                onChange={(e) => setSyncSurahNum(Number(e.target.value))}
                className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              >
                {surahs.map((s) => (
                  <option key={s.surah_number} value={s.surah_number}>
                    {localizeDigits(s.surah_number, lang)}. {lang === "en" ? s.name_simple : s.name_bengali} (
                    {lang === "en" ? s.name_english : s.name_simple})
                  </option>
                ))}
              </select>

              <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncOverwrite}
                  onChange={(e) => setSyncOverwrite(e.target.checked)}
                />
                <span>{t("পূর্বের D1 এডিট ওভাররাইট করুন", "Overwrite existing D1 edits")}</span>
              </label>

              <button
                type="submit"
                disabled={syncing}
                className="btn-logo inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                <span>{syncing ? t("সিঙ্ক হচ্ছে...", "Syncing...") : t("সূরা D1-এ সিঙ্ক করুন", "Sync Surah to D1")}</span>
              </button>
            </form>

            {syncMessage && (
              <p className="text-xs font-medium text-emerald-700 dark:text-[#E0CEBA]">
                {lang === "en" ? instantTranslateBnToEn(syncMessage) : syncMessage}
              </p>
            )}
          </div>

          {/* Footer Social Media Links Settings */}
          <div
            data-testid="admin-social-links-card"
            className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-soft)] pb-3">
              <div className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-emerald-700 dark:text-[#E0CEBA]" />
                <h2 className="font-bengali text-lg font-bold">
                  {t(
                    "ফুটার সোশ্যাল মিডিয়া ও যোগাযোগ লিংক (Footer Social Links)",
                    "Footer Social Media & Contact Links"
                  )}
                </h2>
              </div>
              <span className="text-[11px] text-[var(--text-secondary)]">
                {t(
                  "খালি রাখলে ঐ আইকনটি ফুটারে প্রদর্শিত হবে না",
                  "Leave blank to hide a specific icon in Footer"
                )}
              </span>
            </div>

            <form onSubmit={handleSaveSocialLinks} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Facebook URL
                </label>
                <input
                  type="text"
                  name="facebook_url"
                  value={socialLinksForm.facebook_url}
                  onChange={(e) =>
                    setSocialLinksForm({ ...socialLinksForm, facebook_url: e.target.value })
                  }
                  placeholder="https://facebook.com/amilussalihat"
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  YouTube URL
                </label>
                <input
                  type="text"
                  name="youtube_url"
                  value={socialLinksForm.youtube_url}
                  onChange={(e) =>
                    setSocialLinksForm({ ...socialLinksForm, youtube_url: e.target.value })
                  }
                  placeholder="https://youtube.com/@amilussalihat"
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  WhatsApp (URL বা নম্বর)
                </label>
                <input
                  type="text"
                  name="whatsapp_url"
                  value={socialLinksForm.whatsapp_url}
                  onChange={(e) =>
                    setSocialLinksForm({ ...socialLinksForm, whatsapp_url: e.target.value })
                  }
                  placeholder="https://wa.me/88017... বা 017..."
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  Telegram (URL বা @username)
                </label>
                <input
                  type="text"
                  name="telegram_url"
                  value={socialLinksForm.telegram_url}
                  onChange={(e) =>
                    setSocialLinksForm({ ...socialLinksForm, telegram_url: e.target.value })
                  }
                  placeholder="https://t.me/amilussalihat"
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  Email Address
                </label>
                <input
                  type="text"
                  name="email"
                  value={socialLinksForm.email.replace(/^mailto:/i, "")}
                  onChange={(e) =>
                    setSocialLinksForm({ ...socialLinksForm, email: e.target.value })
                  }
                  placeholder="contact@amilussalihat.org"
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={socialLinksSaving}
                  data-testid="save-social-links-btn"
                  className="btn-logo w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm disabled:opacity-60 cursor-pointer"
                >
                  <Save className="h-4 w-4" />
                  <span>
                    {socialLinksSaving
                      ? t("সংরক্ষণ হচ্ছে...", "Saving...")
                      : t("সোশ্যাল লিংক সেভ করুন", "Save Social Links")}
                  </span>
                </button>
              </div>
            </form>

            {socialLinksStatus && (
              <p className="text-xs font-semibold text-emerald-700 dark:text-[#E0CEBA]">
                ✓ {socialLinksStatus}
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB: Custom Rich-Text Pages Manager */}
      {tab === "pages" && (
        <AdminPagesManager
          initialEditId={
            searchParams.get("edit") && Number.isFinite(Number(searchParams.get("edit")))
              ? Number(searchParams.get("edit"))
              : null
          }
        />
      )}

      {/* TAB: Live Page Texts & Buttons Editor */}
      {tab === "page-copy" && <AdminPageCopyEditor />}

      {/* TAB 2: Quran & Word-by-Word Live Editor */}
      {tab === "quran" && (
        <div className="space-y-6">
          {/* Surah Selector & Metadata Editor */}
          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  {t("সূরা নির্বাচন করুন:", "Select Surah:")}
                </label>
                <select
                  value={selectedSurahNum}
                  onChange={(e) => setSelectedSurahNum(Number(e.target.value))}
                  className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm font-medium"
                >
                  {surahs.map((s) => (
                    <option key={s.surah_number} value={s.surah_number}>
                      {localizeDigits(s.surah_number, lang)}.{" "}
                      {lang === "en"
                        ? `${s.name_simple} (${s.name_english})`
                        : `${s.name_bengali} (${s.name_simple})`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handlePurgeSurahCache()}
                  disabled={purgingCache}
                  title={t(
                    "সরাসরি D1 কনসোলে এডিট করলে সাথে সাথে লাইভ করতে ক্লিক করুন",
                    "Refresh Edge cache & search index directly from D1"
                  )}
                  className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${purgingCache ? "animate-spin" : ""}`} />
                  <span>{t("ক্যাশ রিফ্রেশ", "Purge Cache")}</span>
                </button>
                <button
                  type="button"
                  onClick={startNewAyah}
                  className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t("নতুন আয়াত যোগ", "Add New Ayah")}</span>
                </button>
                <Link
                  to={`/surah/${selectedSurahNum}`}
                  className="btn-logo-outline inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>{t("পাঠক পৃষ্ঠা খুলুন", "Open Reader")}</span>
                </Link>
              </div>
            </div>

            {surahMeta && (
              <details className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-4">
                <summary className="cursor-pointer text-xs font-bold text-[var(--text-primary)]">
                  {t(
                    `সূরা #${localizeDigits(surahMeta.surah_number, "bn")} তথ্য সম্পাদনা (${surahMeta.name_bengali})`,
                    `Edit Surah #${surahMeta.surah_number} Metadata (${surahMeta.name_simple})`
                  )}
                </summary>
                <form onSubmit={handleSaveSurahMeta} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">
                      {t("বাংলা নাম", "Bengali Name")}
                    </label>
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
                    <label className="block text-[11px] font-semibold mb-1">
                      {t("ইংরেজি অর্থ", "English Meaning")}
                    </label>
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
                    <label className="block text-[11px] font-semibold mb-1">
                      {t("সারসংক্ষেপ (বাংলা)", "Summary (Bengali)")}
                    </label>
                    <textarea
                      rows={2}
                      value={surahMeta.summary_bn}
                      onChange={(e) => setSurahMeta({ ...surahMeta, summary_bn: e.target.value })}
                      className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">
                      {t("সারসংক্ষেপ (ইংরেজি)", "Summary (English)")}
                    </label>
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
                      <span>{t("সূরা তথ্য সংরক্ষণ", "Save Surah Metadata")}</span>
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
                {t(`আয়াতসমূহ (${localizeDigits(ayahs.length, "bn")})`, `Ayahs (${ayahs.length})`)}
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
                      {a.verse_key} ({localizeDigits(a.ayah_number, lang)})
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
                  {t(
                    "বাম পাশ থেকে একটি আয়াত নির্বাচন করুন অথবা “নতুন আয়াত যোগ” বাটনে ক্লিক করুন।",
                    'Select an Ayah on the left or click "Add New Ayah" to edit directly in D1.'
                  )}
                </div>
              ) : (
                <form
                  onSubmit={handleSaveAyah}
                  className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 space-y-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-soft)] pb-3">
                    <h3 className="font-bengali text-lg font-bold">
                      {selectedAyahId === "new"
                        ? t(
                            `নতুন আয়াত (${localizeDigits(ayahDraft.surah_number, "bn")}:${localizeDigits(ayahDraft.ayah_number, "bn")})`,
                            `New Ayah (${ayahDraft.surah_number}:${ayahDraft.ayah_number})`
                          )
                        : t(
                            `আয়াত সম্পাদনা ${localizeDigits(ayahDraft.surah_number, "bn")}:${localizeDigits(ayahDraft.ayah_number, "bn")}`,
                            `Editing Ayah ${ayahDraft.surah_number}:${ayahDraft.ayah_number}`
                          )}
                    </h3>
                    {quranStatus && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-[#E0CEBA]">
                        <CheckCircle2 className="h-4 w-4" />
                        {lang === "en" ? instantTranslateBnToEn(quranStatus) : quranStatus}
                      </span>
                    )}
                  </div>

                  {selectedAyahId === "new" && (
                    <div className="w-40">
                      <label className="block text-xs font-semibold mb-1">
                        {t("আয়াত নম্বর", "Ayah Number")}
                      </label>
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
                    <label className="block text-xs font-semibold mb-1">
                      {t("আরবি টেক্সট (উসমানি)", "Arabic Text (Uthmani)")}
                    </label>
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
                        {t("বাংলা উচ্চারণ", "Bengali Transliteration")}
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
                        {t("ইংরেজি উচ্চারণ (Latin)", "Latin Transliteration")}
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

                  <div className="space-y-4">
                    <div className="rounded-2xl border border-emerald-600/30 bg-emerald-50/40 p-4 dark:border-[#E0CEBA]/30 dark:bg-[#2F3338]/70">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-[#E0CEBA]">
                          {t(
                            "আমিলুস সালিহাত সম্পাদকীয় অনুবাদ (এডিটযোগ্য)",
                            "Amilus Salihat Editorial Translations (Editable)"
                          )}
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-700/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-[#E0CEBA]/15 dark:text-[#E0CEBA]">
                          <Pencil className="h-3 w-3" />
                          {t("শুধুমাত্র এই ২টি অনুবাদ এডিটযোগ্য", "Only these 2 translations are editable")}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-semibold mb-1">
                            {t("আমিলুস সালিহাত (বাংলা)", "Amilus Salihat (Bengali)")}{" "}
                            <span className="font-normal text-[var(--text-secondary)]">(amilus_bn)</span>
                          </label>
                          <textarea
                            rows={4}
                            value={ayahDraft.translations.amilus_bn ?? ""}
                            placeholder={t(
                              "আমিলুস সালিহাতের নিজস্ব বাংলা অনুবাদ এখানে লিখুন...",
                              "Enter Amilus Salihat Bengali translation..."
                            )}
                            onChange={(e) => {
                              const val = e.target.value;
                              setAyahDraft({
                                ...ayahDraft,
                                translations: {
                                  ...ayahDraft.translations,
                                  amilus_bn: val,
                                },
                              });
                            }}
                            className="font-bengali w-full rounded-xl border border-emerald-600/45 bg-[var(--bg-canvas)] px-3 py-2 text-sm ring-1 ring-emerald-600/15 dark:border-[#E0CEBA]/45 dark:ring-[#E0CEBA]/15"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold mb-1">
                            Amilus Salihat (English){" "}
                            <span className="font-normal text-[var(--text-secondary)]">(amilus_en)</span>
                          </label>
                          <textarea
                            rows={4}
                            value={ayahDraft.translations.amilus_en ?? ""}
                            placeholder="Enter Amilus Salihat English translation..."
                            onChange={(e) => {
                              const val = e.target.value;
                              setAyahDraft({
                                ...ayahDraft,
                                translations: {
                                  ...ayahDraft.translations,
                                  amilus_en: val,
                                },
                              });
                            }}
                            className="w-full rounded-xl border border-emerald-600/45 bg-[var(--bg-canvas)] px-3 py-2 text-sm ring-1 ring-emerald-600/15 dark:border-[#E0CEBA]/45 dark:ring-[#E0CEBA]/15"
                          />
                        </div>
                      </div>
                    </div>

                    {translationSources.some((src) => !isEditorialTranslationSlug(src.slug)) && (
                      <div className="space-y-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-soft)]/50 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                            <Lock className="h-3.5 w-3.5" />
                            {t(
                              "অন্যান্য প্রচলিত অনুবাদ (অপরিবর্তনযোগ্য রেফারেন্স)",
                              "Locked Reference Translations (Read-Only)"
                            )}
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-canvas)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] border border-[var(--border-soft)]">
                            <Lock className="h-3 w-3" />
                            {t("লক করা — এডিট করা যাবে না", "Locked — Cannot be edited")}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {translationSources
                            .filter((src) => !isEditorialTranslationSlug(src.slug))
                            .map((src) => {
                              const refText =
                                ayahDraft.translations[src.slug] ||
                                (src.slug === "taisirul"
                                  ? ayahDraft.translation_bn
                                  : src.slug === "saheeh"
                                  ? ayahDraft.translation_en
                                  : "");
                              return (
                                <div
                                  key={src.slug}
                                  className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/80 px-3 py-2.5 opacity-90"
                                >
                                  <div className="mb-1 flex items-center justify-between gap-2">
                                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                                      {lang === "en" ? src.name_en : src.name_bn}{" "}
                                      {(lang === "en" ? src.author_en : src.author_bn) && (
                                        <span className="font-normal text-[var(--text-secondary)]">
                                          ({lang === "en" ? src.author_en : src.author_bn})
                                        </span>
                                      )}
                                    </span>
                                    <Lock className="h-3 w-3 shrink-0 text-[var(--text-secondary)]" />
                                  </div>
                                  <p
                                    className={`text-sm leading-relaxed text-[var(--text-secondary)] select-text ${
                                      src.language === "bn" ? "font-bengali" : ""
                                    }`}
                                  >
                                    {refText || "—"}
                                  </p>
                                </div>
                              );
                            })}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        {t("তাফসীর — আমিলুস সালিহাত (বাংলা)", "Tafsir — Amilus Salihat (Bengali)")}
                      </label>
                      <textarea
                        rows={4}
                        value={ayahDraft.tafsir_note_bn}
                        onChange={(e) =>
                          setAyahDraft({ ...ayahDraft, tafsir_note_bn: e.target.value })
                        }
                        className="font-bengali w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        {t("তাফসীর — আমিলুস সালিহাত (ইংরেজি)", "Tafsir — Amilus Salihat (English)")}
                      </label>
                      <textarea
                        rows={4}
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
                        {t(
                          `শব্দে-শব্দে সম্পাদক (${localizeDigits(ayahDraft.words.length, "bn")}টি শব্দ)`,
                          `Word-by-Word Editor (${ayahDraft.words.length} words)`
                        )}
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
                        <span>{t("শব্দ যোগ করুন", "Add Word")}</span>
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
                              {t(`আরবি #${localizeDigits(idx + 1, "bn")}`, `Arabic #${idx + 1}`)}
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
                              {t("উচ্চারণ (বাংলা)", "Translit (BN)")}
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
                              {t("উচ্চারণ (EN)", "Translit (EN)")}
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
                              {t("শব্দার্থ (বাংলা)", "Meaning (BN)")}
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
                              {t("শব্দার্থ (ইংরেজি)", "Meaning (EN)")}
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
                              aria-label={t("শব্দ মুছুন", "Remove word")}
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
                      <span>
                        {quranSaving
                          ? t("D1-এ সংরক্ষণ হচ্ছে...", "Saving to D1...")
                          : t("আয়াত ও শব্দ D1-এ সংরক্ষণ করুন", "Save Ayah & Words to D1")}
                      </span>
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
              <span>{t("নতুন প্রবন্ধ লিখুন (New Article)", "Write New Article")}</span>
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
                        {lang === "en"
                          ? instantTranslateBnToEn(art.title || art.title_bn)
                          : art.title_bn || art.title}
                      </div>
                      {lang !== "en" && art.title && art.title !== art.title_bn && (
                        <div className="text-[11px] text-[var(--text-secondary)] line-clamp-1">
                          {art.title}
                        </div>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px] text-[var(--text-secondary)]">
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-semibold text-amber-800 dark:bg-white/10 dark:text-[#E0CEBA]">
                          {art.category}
                        </span>
                        {art.tags?.slice(0, 3).map((tg) => (
                          <span key={tg} className="opacity-80">
                            #{tg}
                          </span>
                        ))}
                      </div>
                    </button>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        art.is_published === 1
                          ? "bg-emerald-700/15 text-emerald-800 dark:border dark:border-white/25 dark:bg-white/15 dark:text-[#E0CEBA]"
                          : "bg-amber-500/15 text-amber-800 dark:border dark:border-white/15 dark:bg-white/5 dark:text-[#E0CEBA]"
                      }`}
                    >
                      {art.is_published === 1 ? t("প্রকাশিত", "Published") : t("খসড়া", "Draft")}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => void handleToggleArticlePublish(art)}
                      className="rounded-lg border border-[var(--border-soft)] px-2 py-1 font-medium hover:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      {art.is_published === 1
                        ? t("অপ্রকাশিত করুন", "Unpublish")
                        : t("প্রকাশ করুন", "Publish")}
                    </button>
                    <Link
                      to={`/articles/${art.slug}`}
                      className="rounded-lg border border-[var(--border-soft)] px-2 py-1 font-medium hover:bg-[var(--bg-subtle)]"
                    >
                      {t("দেখুন", "View")}
                    </Link>
                    <button
                      type="button"
                      onClick={() => void handleDeleteArticle(art)}
                      className="ml-auto text-rose-600 dark:text-[#E0CEBA] hover:underline cursor-pointer"
                    >
                      {t("মুছুন", "Delete")}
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
                  {editingArticleId === "new"
                    ? t("নতুন প্রবন্ধ তৈরি", "Create New Article")
                    : t("প্রবন্ধ সম্পাদনা", "Edit Article")}
                </h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewMarkdown((v) => !v)}
                    className="btn-logo-outline inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>
                      {previewMarkdown
                        ? t("এডিটরে ফিরুন", "Back to Editor")
                        : t("প্রিভিউ দেখুন", "Preview")}
                    </span>
                  </button>
                  {articleStatus && (
                    <span
                      className={`text-xs font-semibold ${
                        articleStatus.type === "error"
                          ? "text-rose-700 dark:text-rose-300"
                          : "text-emerald-700 dark:text-[#E0CEBA]"
                      }`}
                    >
                      {articleStatus.type === "error" ? "⚠ " : "✓ "}
                      {articleStatus.text}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="font-bengali block text-xs font-semibold mb-1">
                    {t("প্রবন্ধের শিরোনাম (Title) *", "Article Title *")}
                  </label>
                  <input
                    type="text"
                    required
                    value={articleForm.title_bn}
                    onChange={(e) => setArticleForm({ ...articleForm, title_bn: e.target.value })}
                    placeholder={t("এখানে প্রবন্ধের শিরোনাম লিখুন...", "Enter article title...")}
                    className="font-bengali w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-2">
                  <label className="font-bengali block text-xs font-semibold">
                    {t("বিভাগসমূহ (Categories) *", "Categories *")}
                  </label>
                  <div
                    data-testid="admin-auto-category-badge"
                    className="rounded-xl border border-emerald-700/25 bg-emerald-700/8 px-3 py-1.5 text-[11px] font-medium text-emerald-900 dark:border-[#E0CEBA]/30 dark:bg-white/10 dark:text-[#E0CEBA]"
                  >
                    {t(
                      `স্বয়ংক্রিয় অ্যাডমিন ক্যাটাগরি: "${ADMIN_OFFICIAL_CATEGORY}" (অ্যাডমিন পোস্টে স্বয়ংক্রিয়ভাবে যুক্ত হবে)`,
                      `Auto Admin Category: "${ADMIN_OFFICIAL_CATEGORY}" (included automatically on Admin posts)`
                    )}
                  </div>
                  <select
                    value={articleForm.category}
                    onChange={(e) => {
                      const chosen = e.target.value;
                      setArticleForm((prev) => ({
                        ...prev,
                        category: chosen,
                        categories: parseArticleCategories(
                          [...prev.categories, chosen, ADMIN_OFFICIAL_CATEGORY],
                          chosen
                        ),
                      }));
                    }}
                    data-testid="article-category-select"
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm font-medium"
                  >
                    {Array.from(
                      new Set(
                        [ADMIN_OFFICIAL_CATEGORY, articleForm.category, ...availableCategories].filter(
                          Boolean
                        )
                      )
                    ).map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleCreateCategory();
                        }
                      }}
                      data-testid="new-category-input"
                      placeholder={t("নতুন ক্যাটাগরি নাম...", "New category name...")}
                      className="flex-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={!newCategoryName.trim() || creatingTaxonomy}
                      onClick={() => void handleCreateCategory()}
                      data-testid="create-category-btn"
                      className="btn-logo-outline inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{t("তৈরি করুন", "Create")}</span>
                    </button>
                  </div>

                  {availableCategories.length > 0 && (
                    <div className="rounded-xl border border-[var(--border-soft)]/80 bg-[var(--bg-canvas)]/55 p-2.5 space-y-1.5">
                      <p className="font-bengali text-[11px] font-medium text-[var(--text-secondary)]">
                        {t(
                          "ক্যাটাগরি যুক্ত/বাদ দিন, এডিট বা ডিলিট করুন:",
                          "Toggle categories, edit or delete:"
                        )}
                      </p>
                      <div className="flex flex-wrap gap-1.5" data-testid="category-manager-list">
                        {availableCategories.map((cat) => {
                          const isReserved = isReservedAdminCategory(cat);
                          const editingExisting =
                            typeof editingArticleId === "number"
                              ? articles.find((a) => a.id === editingArticleId)
                              : undefined;
                          const isLockedAuto =
                            isReserved &&
                            (!editingExisting ||
                              editingExisting.author_member_id == null ||
                              (user?.id != null &&
                                Number(editingExisting.author_member_id) === Number(user.id)));
                          const selectedCats = parseArticleCategories(
                            articleForm.categories,
                            articleForm.category
                          );
                          const isSelected =
                            isLockedAuto ||
                            selectedCats.some((c) => c.toLowerCase() === cat.toLowerCase());
                          const isEditing =
                            editingTaxonomy?.kind === "category" &&
                            editingTaxonomy.oldName === cat;
                          const isDeleting =
                            deletingTaxonomy?.kind === "category" &&
                            deletingTaxonomy.name === cat;
                          const catCount = articles.filter((a) =>
                            parseArticleCategories(a.categories, a.category).some(
                              (c) => c.toLowerCase() === cat.toLowerCase()
                            )
                          ).length;

                          if (isEditing) {
                            return (
                              <div
                                key={cat}
                                className="inline-flex items-center gap-1 rounded-xl border border-emerald-600/50 bg-[var(--bg-surface)] px-2 py-1"
                              >
                                <input
                                  type="text"
                                  value={editingTaxonomyValue}
                                  onChange={(e) => setEditingTaxonomyValue(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      void handleRenameTaxonomy();
                                    } else if (e.key === "Escape") {
                                      setEditingTaxonomy(null);
                                    }
                                  }}
                                  autoFocus
                                  data-testid="rename-taxonomy-input"
                                  className="w-28 sm:w-36 bg-transparent text-xs focus:outline-none"
                                />
                                <button
                                  type="button"
                                  disabled={!editingTaxonomyValue.trim() || creatingTaxonomy}
                                  onClick={() => void handleRenameTaxonomy()}
                                  data-testid="save-rename-taxonomy-btn"
                                  aria-label={t("নাম সেভ করুন", "Save rename")}
                                  className="rounded-lg bg-emerald-700 p-1 text-white hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
                                >
                                  <Check className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingTaxonomy(null)}
                                  aria-label={t("বাতিল", "Cancel")}
                                  className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                            );
                          }

                          if (isDeleting) {
                            return (
                              <div
                                key={cat}
                                className="inline-flex items-center gap-1 rounded-xl border border-rose-500/45 bg-rose-500/10 px-2 py-1 text-[11px]"
                              >
                                <span className="font-bengali font-semibold text-rose-700 dark:text-rose-200 max-w-[120px] truncate">
                                  {cat}?
                                </span>
                                <button
                                  type="button"
                                  disabled={creatingTaxonomy}
                                  onClick={() => void handleDeleteTaxonomy("category", cat)}
                                  data-testid="confirm-delete-taxonomy-btn"
                                  className="rounded-lg bg-rose-600 px-2 py-0.5 font-semibold text-white hover:bg-rose-700 cursor-pointer disabled:opacity-50"
                                >
                                  {t("মুছুন", "Delete")}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingTaxonomy(null)}
                                  className="rounded-lg px-1.5 py-0.5 text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                                >
                                  {t("না", "No")}
                                </button>
                              </div>
                            );
                          }

                          return (
                            <div
                              key={cat}
                              className={`inline-flex items-center gap-1 rounded-full border pl-2.5 pr-1 py-0.5 text-[11px] transition-colors ${
                                isSelected
                                  ? "border-emerald-700 bg-emerald-700/15 text-emerald-900 dark:border-[#E0CEBA] dark:bg-white/15 dark:text-[#E0CEBA]"
                                  : "border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  if (isLockedAuto) {
                                    setArticleForm((prev) => ({ ...prev, category: cat }));
                                    return;
                                  }
                                  setArticleForm((prev) => {
                                    const current = parseArticleCategories(
                                      prev.categories,
                                      prev.category
                                    );
                                    const exists = current.some(
                                      (c) => c.toLowerCase() === cat.toLowerCase()
                                    );
                                    const nextList = exists
                                      ? current.filter((c) => c.toLowerCase() !== cat.toLowerCase())
                                      : [...current, cat];
                                    const ensured = isReserved
                                      ? nextList
                                      : parseArticleCategories([
                                          ...nextList,
                                          ...(isLockedAuto ? [ADMIN_OFFICIAL_CATEGORY] : []),
                                        ]);
                                    const nextPrimary =
                                      !exists
                                        ? cat
                                        : ensured[0] || ADMIN_OFFICIAL_CATEGORY;
                                    return {
                                      ...prev,
                                      category: nextPrimary,
                                      categories: ensured.length > 0 ? ensured : [nextPrimary],
                                    };
                                  });
                                }}
                                className="inline-flex items-center gap-1 font-medium cursor-pointer"
                              >
                                <span>{isSelected ? `✓ ${cat}` : cat}</span>
                                <span className="rounded-full bg-black/8 dark:bg-white/10 px-1.5 py-0.5 text-[10px] font-bold leading-none opacity-80">
                                  {localizeDigits(catCount, lang)}
                                </span>
                              </button>
                              {!isReserved && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDeletingTaxonomy(null);
                                      setEditingTaxonomy({ kind: "category", oldName: cat });
                                      setEditingTaxonomyValue(cat);
                                    }}
                                    data-testid={`edit-category-${cat}`}
                                    title={t(`"${cat}" এডিট করুন`, `Edit "${cat}"`)}
                                    aria-label={t(`ক্যাটাগরি এডিট ${cat}`, `Edit category ${cat}`)}
                                    className="rounded-full p-1 text-[var(--text-secondary)] hover:bg-black/10 hover:text-[var(--text-primary)] dark:hover:bg-white/15 cursor-pointer"
                                  >
                                    <Pencil className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={availableCategories.length <= 1}
                                    onClick={() => {
                                      setEditingTaxonomy(null);
                                      setDeletingTaxonomy({ kind: "category", name: cat });
                                    }}
                                    data-testid={`delete-category-${cat}`}
                                    title={
                                      availableCategories.length <= 1
                                        ? t("অন্তত একটি ক্যাটাগরি থাকতে হবে", "Keep at least one category")
                                        : t(`"${cat}" ডিলিট করুন`, `Delete "${cat}"`)
                                    }
                                    aria-label={t(`ক্যাটাগরি ডিলিট ${cat}`, `Delete category ${cat}`)}
                                    className="rounded-full p-1 text-rose-600/80 hover:bg-rose-500/15 hover:text-rose-700 dark:text-rose-300 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {t("স্লাগ (ঐচ্ছিক - স্বয়ংক্রিয় তৈরি হবে)", "Slug (optional auto-generated)")}
                  </label>
                  <input
                    type="text"
                    value={articleForm.slug}
                    onChange={(e) => setArticleForm({ ...articleForm, slug: e.target.value })}
                    placeholder="my-article-slug"
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div className="sm:col-span-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/60 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="font-bengali inline-flex items-center gap-1.5 text-xs font-semibold">
                      <Hash className="h-3.5 w-3.5 text-emerald-700 dark:text-[#E0CEBA]" />
                      <span>{t("ট্যাগসমূহ (Tags — যুক্ত বা নতুন তৈরি করুন)", "Tags (Select or Create New)")}</span>
                    </label>
                    <span className="text-[11px] text-[var(--text-secondary)]">
                      {t("নির্বাচিত:", "Selected:")} {localizeDigits(articleForm.tags.length, lang)}
                    </span>
                  </div>

                  {articleForm.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {articleForm.tags.map((tg) => (
                        <span
                          key={tg}
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white dark:bg-[#E0CEBA] dark:text-[#23262B]"
                        >
                          <span>#{tg}</span>
                          <button
                            type="button"
                            aria-label={`Remove tag ${tg}`}
                            onClick={() => toggleFormTag(tg)}
                            className="rounded-full p-0.5 hover:bg-black/15 cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newTagInput}
                      onChange={(e) => setNewTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleCreateAndAttachTags();
                        }
                      }}
                      data-testid="new-tag-input"
                      placeholder={t(
                        "নতুন ট্যাগ লিখুন (কমা দিয়ে একাধিক: তাফসীর, রমাদান)...",
                        "Create tag (comma-separated e.g. Tafsir, Ramadan)..."
                      )}
                      className="flex-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={!newTagInput.trim() || creatingTaxonomy}
                      onClick={() => void handleCreateAndAttachTags()}
                      data-testid="create-tag-btn"
                      className="btn-logo-outline inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{t("ট্যাগ যোগ করুন", "Add Tag")}</span>
                    </button>
                  </div>

                  {availableTags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] text-[var(--text-secondary)] mr-1">
                        {t("বিদ্যমান ট্যাগ:", "Existing tags:")}
                      </span>
                      {availableTags.map((tg) => {
                        const selected = articleForm.tags.some(
                          (item) => item.toLowerCase() === tg.toLowerCase()
                        );
                        const isEditing =
                          editingTaxonomy?.kind === "tag" && editingTaxonomy.oldName === tg;
                        const isDeleting =
                          deletingTaxonomy?.kind === "tag" && deletingTaxonomy.name === tg;

                        if (isEditing) {
                          return (
                            <div
                              key={tg}
                              className="inline-flex items-center gap-1 rounded-full border border-emerald-600/50 bg-[var(--bg-surface)] px-2 py-0.5"
                            >
                              <input
                                type="text"
                                value={editingTaxonomyValue}
                                onChange={(e) => setEditingTaxonomyValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    void handleRenameTaxonomy();
                                  } else if (e.key === "Escape") {
                                    setEditingTaxonomy(null);
                                  }
                                }}
                                autoFocus
                                data-testid="rename-taxonomy-input"
                                className="w-24 bg-transparent text-[11px] focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={!editingTaxonomyValue.trim() || creatingTaxonomy}
                                onClick={() => void handleRenameTaxonomy()}
                                data-testid="save-rename-taxonomy-btn"
                                aria-label={t("ট্যাগ সেভ করুন", "Save tag")}
                                className="rounded-full bg-emerald-700 p-0.5 text-white cursor-pointer"
                              >
                                <Check className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingTaxonomy(null)}
                                aria-label={t("বাতিল", "Cancel")}
                                className="rounded-full p-0.5 text-[var(--text-secondary)] cursor-pointer"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          );
                        }

                        if (isDeleting) {
                          return (
                            <div
                              key={tg}
                              className="inline-flex items-center gap-1 rounded-full border border-rose-500/45 bg-rose-500/10 px-2 py-0.5 text-[11px]"
                            >
                              <span className="font-semibold text-rose-700 dark:text-rose-200">
                                #{tg}?
                              </span>
                              <button
                                type="button"
                                disabled={creatingTaxonomy}
                                onClick={() => void handleDeleteTaxonomy("tag", tg)}
                                data-testid="confirm-delete-taxonomy-btn"
                                className="rounded-full bg-rose-600 px-1.5 py-0.5 font-semibold text-white cursor-pointer"
                              >
                                {t("মুছুন", "Delete")}
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingTaxonomy(null)}
                                className="rounded-full px-1 text-[var(--text-secondary)] cursor-pointer"
                              >
                                {t("না", "No")}
                              </button>
                            </div>
                          );
                        }

                        return (
                          <div
                            key={tg}
                            className={`inline-flex items-center gap-0.5 rounded-full border pl-2 pr-1 py-0.5 text-[11px] font-medium transition-colors ${
                              selected
                                ? "border-emerald-700 bg-emerald-700/15 text-emerald-800 dark:border-[#E0CEBA] dark:bg-white/15 dark:text-[#E0CEBA]"
                                : "border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-emerald-600/40"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => toggleFormTag(tg)}
                              className="cursor-pointer pr-0.5"
                            >
                              {selected ? `✓ #${tg}` : `+ #${tg}`}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDeletingTaxonomy(null);
                                setEditingTaxonomy({ kind: "tag", oldName: tg });
                                setEditingTaxonomyValue(tg);
                              }}
                              data-testid={`edit-tag-${tg}`}
                              title={t(`"#${tg}" এডিট করুন`, `Edit "#${tg}"`)}
                              aria-label={t(`ট্যাগ এডিট ${tg}`, `Edit tag ${tg}`)}
                              className="rounded-full p-0.5 opacity-75 hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/15 cursor-pointer"
                            >
                              <Pencil className="h-2.5 w-2.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTaxonomy(null);
                                setDeletingTaxonomy({ kind: "tag", name: tg });
                              }}
                              data-testid={`delete-tag-${tg}`}
                              title={t(`"#${tg}" ডিলিট করুন`, `Delete "#${tg}"`)}
                              aria-label={t(`ট্যাগ ডিলিট ${tg}`, `Delete tag ${tg}`)}
                              className="rounded-full p-0.5 text-rose-600/80 hover:bg-rose-500/15 hover:text-rose-700 dark:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="h-2.5 w-2.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {t("লেখকের নাম (Author)", "Author Name")}
                  </label>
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
                    <span>{t("তাৎক্ষণিক প্রকাশ করুন", "Publish immediately")}</span>
                  </label>
                </div>
              </div>

              {/* Cloudinary Photo & Featured YouTube Video */}
              <ArticleMediaInputs
                coverImage={articleForm.cover_image}
                videoUrl={articleForm.video_url}
                onChangeCoverImage={(cover_image) => setArticleForm({ ...articleForm, cover_image })}
                onChangeVideoUrl={(video_url) => setArticleForm({ ...articleForm, video_url })}
              />

              <div>
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <label className="font-bengali block text-xs font-semibold">
                    {t("সংক্ষিপ্ত সারসংক্ষেপ (Excerpt — স্বয়ংক্রিয়)", "Short Excerpt (Auto-generated)")}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setExcerptAutoSynced(true);
                      setArticleForm((prev) => ({
                        ...prev,
                        excerpt: buildAutoExcerpt(prev.content),
                      }));
                    }}
                    className="font-bengali inline-flex items-center gap-1 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-medium text-emerald-800 hover:bg-emerald-700/10 dark:text-[#E0CEBA] dark:hover:bg-white/10 cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>
                      {excerptAutoSynced
                        ? t("অটো-সিঙ্ক চালু", "Auto-sync On")
                        : t("লেখা থেকে অটো তৈরি করুন", "Auto-generate from Body")}
                    </span>
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={articleForm.excerpt}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setExcerptAutoSynced(nextVal.trim() === "");
                    setArticleForm({ ...articleForm, excerpt: nextVal });
                  }}
                  placeholder={t(
                    "মূল প্রবন্ধ লিখলে সারসংক্ষেপ স্বয়ংক্রিয়ভাবে তৈরি হবে (চাইলে সম্পাদনাও করতে পারেন)...",
                    "Auto-generated as you write the article body (editable if needed)..."
                  )}
                  className="font-bengali w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="font-bengali block text-xs font-semibold mb-1.5">
                  {t(
                    "পোস্ট / প্রবন্ধের মূল লেখা (Rich Text ও HTML কোড এডিটর) *",
                    "Post / Article Body (Rich Text & HTML Code Editor) *"
                  )}
                </label>
                {previewMarkdown ? (
                  <div className="min-h-[340px] rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-6 space-y-4">
                    {articleForm.video_url && (
                      <MarkdownRenderer content={articleForm.video_url} />
                    )}
                    <MarkdownRenderer content={articleForm.content} />
                  </div>
                ) : (
                  <RichTextEditor
                    value={articleForm.content}
                    onChange={(nextContent) =>
                      setArticleForm((prev) => ({
                        ...prev,
                        content: nextContent,
                        excerpt: excerptAutoSynced ? buildAutoExcerpt(nextContent) : prev.excerpt,
                      }))
                    }
                    editorKey={editingArticleId}
                    placeholder={t(
                      "এখানে প্রবন্ধ লিখুন — হেডিং (H1-H3), তালিকা, উদ্ধৃতি, কার্ড বক্স ও অটো ফরম্যাট ক্লিন ব্যবহার করতে পারেন...",
                      "Write your article here — use Headings (H1-H3), lists, quotes, Card Box, and Auto Format Clean..."
                    )}
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="min-h-[24px]">
                  {articleStatus && (
                    <div
                      role="status"
                      className={`inline-flex flex-wrap items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                        articleStatus.type === "error"
                          ? "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-200"
                          : "border-emerald-700/25 bg-emerald-700/10 text-emerald-800 dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]"
                      }`}
                    >
                      <span>
                        {articleStatus.type === "error" ? "⚠ " : "✓ "}
                        {articleStatus.text}
                      </span>
                      {articleStatus.type === "success" && articleStatus.slug && (
                        <Link
                          to={`/articles/${articleStatus.slug}`}
                          className="inline-flex items-center gap-1 underline"
                        >
                          <span>{t("প্রবন্ধটি দেখুন", "View")}</span>
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      )}
                    </div>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={articleSaving}
                  className="btn-logo ml-auto inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm disabled:opacity-60 cursor-pointer"
                >
                  <Save className="h-4 w-4" />
                  <span>
                    {articleSaving
                      ? t("সেভ হচ্ছে...", "Saving...")
                      : t("প্রবন্ধ সেভ করুন", "Save Article to D1")}
                  </span>
                </button>
              </div>
            </form>
          </div>

          {/* Visitor Comments Moderation */}
          <div className="lg:col-span-12 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-soft)] pb-3">
              <h3 className="font-bengali text-base font-bold">
                {t("পাঠকদের সাম্প্রতিক মন্তব্য", "Recent Visitor Comments")} (
                {localizeDigits(adminComments.length, lang)})
              </h3>
            </div>
            {adminComments.length === 0 ? (
              <p className="font-bengali text-xs text-[var(--text-secondary)]">
                {t("এখনো কোনো মন্তব্য নেই।", "No visitor comments yet.")}
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-soft)]/70">
                {adminComments.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bengali font-bold text-[var(--text-primary)]">
                          {lang === "en" ? instantTranslateBnToEn(c.author_name) : c.author_name}
                        </span>
                        {c.author_email && (
                          <span className="text-[var(--text-secondary)]">({c.author_email})</span>
                        )}
                        {c.article_slug && (
                          <Link
                            to={`/articles/${c.article_slug}`}
                            className="font-bengali text-emerald-700 hover:underline dark:text-[#E0CEBA]"
                          >
                            →{" "}
                            {lang === "en"
                              ? instantTranslateBnToEn(c.article_title || c.article_title_bn || "")
                              : c.article_title_bn || c.article_title}
                          </Link>
                        )}
                      </div>
                      <p className="font-bengali text-sm text-[var(--text-secondary)] whitespace-pre-wrap break-words">
                        {lang === "en" ? instantTranslateBnToEn(c.body) : c.body}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteAdminComment(c.id)}
                      className="shrink-0 inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-500/10 dark:text-rose-200 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{t("মুছুন", "Delete")}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Subscribers & Members */}
      {tab === "community" && (
        <div className="space-y-8">
          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bengali text-lg font-bold">
                {t("নিউজলেটার সাবস্ক্রাইবার", "Newsletter Subscribers")} ({localizeDigits(subscribers.length, lang)})
              </h2>
              <button
                type="button"
                onClick={exportSubscribersCsv}
                className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{t("CSV ডাউনলোড", "Export CSV")}</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border-soft)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="py-2 pr-4">{t("ইমেইল", "Email")}</th>
                    <th className="py-2 pr-4">{t("নাম", "Name")}</th>
                    <th className="py-2 pr-4">{t("ভাষা", "Language")}</th>
                    <th className="py-2 pr-4">{t("অবস্থা", "Status")}</th>
                    <th className="py-2 pr-4">{t("উৎস", "Source")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-soft)]/50">
                  {subscribers.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2.5 pr-4 font-medium">{s.email}</td>
                      <td className="py-2.5 pr-4">
                        {s.name ? (lang === "en" ? instantTranslateBnToEn(s.name) : s.name) : "—"}
                      </td>
                      <td className="py-2.5 pr-4 uppercase">{s.preferred_language}</td>
                      <td className="py-2.5 pr-4">{lang === "en" ? s.status : t("সক্রিয়", s.status)}</td>
                      <td className="py-2.5 pr-4">{s.source}</td>
                    </tr>
                  ))}
                  {subscribers.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-[var(--text-secondary)]">
                        {t("এখনো কোনো সাবস্ক্রাইবার নেই।", "No subscribers yet.")}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-bengali text-lg font-bold">
                {t("নিবন্ধিত সদস্যবৃন্দ", "Registered Members")} ({localizeDigits(members.length, lang)})
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full border border-emerald-700/25 bg-emerald-700/10 px-2.5 py-0.5 font-semibold text-emerald-800 dark:border-[#E0CEBA]/30 dark:bg-white/10 dark:text-[#E0CEBA]">
                  {t("লেখক (Author):", "Authors:")}{" "}
                  {localizeDigits(members.filter((m) => m.role === "author").length, lang)}
                </span>
                <span className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2.5 py-0.5 font-semibold text-[var(--text-secondary)]">
                  {t("অ্যাডমিন:", "Admins:")}{" "}
                  {localizeDigits(members.filter((m) => m.role === "admin").length, lang)}
                </span>
              </div>
            </div>
            {memberUpdateToast && (
              <div
                role="status"
                data-testid="admin-member-role-status"
                className="flex items-center justify-between gap-2 rounded-xl border border-emerald-700/25 bg-emerald-700/10 px-3 py-2 text-xs font-semibold text-emerald-800 dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]"
              >
                <span>✓ {memberUpdateToast}</span>
                <button
                  type="button"
                  onClick={() => setMemberUpdateToast(null)}
                  className="cursor-pointer opacity-75 hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            {memberResetLinkInfo && (
              <div className="rounded-xl border border-emerald-600/30 bg-emerald-700/10 p-3.5 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-emerald-900 dark:text-[#E0CEBA]">
                    {t("১৫ মিনিটের এক-কালীন পাসওয়ার্ড রিসেট লিংক:", "15-minute single-use password reset link:")}{" "}
                    ({memberResetLinkInfo.email})
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(memberResetLinkInfo.resetUrl);
                        setResetLinkCopied(true);
                        setTimeout(() => setResetLinkCopied(false), 2500);
                      }}
                      className="btn-logo rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                    >
                      {resetLinkCopied ? t("কপি হয়েছে!", "Copied!") : t("লিংক কপি", "Copy Link")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMemberResetLinkInfo(null)}
                      className="rounded-lg border border-[var(--border-soft)] px-2 py-1 text-[11px] cursor-pointer"
                    >
                      {t("বন্ধ করুন", "Close")}
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  readOnly
                  value={memberResetLinkInfo.resetUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[11px]"
                />
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border-soft)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="py-2 pr-4">{t("নাম", "Name")}</th>
                    <th className="py-2 pr-4">{t("ইমেইল", "Email")}</th>
                    <th className="py-2 pr-4">{t("মাধ্যম", "Provider")}</th>
                    <th className="py-2 pr-4">{t("ভূমিকা", "Role")}</th>
                    <th className="py-2 pr-4">{t("স্তর", "Tier")}</th>
                    <th className="py-2 pr-4">{t("অবস্থা", "Status")}</th>
                    <th className="py-2 pr-4">{t("পাসওয়ার্ড", "Reset")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-soft)]/50">
                  {members.map((m) => (
                    <tr key={m.email}>
                      <td className="py-2.5 pr-4 font-medium">
                        {lang === "en" ? instantTranslateBnToEn(m.full_name) : m.full_name}
                      </td>
                      <td className="py-2.5 pr-4">{m.email}</td>
                      <td className="py-2.5 pr-4">
                        <span className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[10px] font-semibold">
                          {m.auth_provider === "google" ? "Google" : "Email"}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4">
                        <select
                          value={m.role}
                          data-testid={`member-role-select-${m.id ?? m.email}`}
                          onChange={(e) =>
                            m.id &&
                            void handleMemberUpdate(m.id, {
                              role: e.target.value as MemberProfile["role"],
                            })
                          }
                          className="rounded border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2 py-1"
                        >
                          <option value="member">{t("সদস্য (member)", "member")}</option>
                          <option value="author">{t("লেখক (author)", "author")}</option>
                          <option value="admin">{t("অ্যাডমিন (admin)", "admin")}</option>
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
                          <option value="free">{t("সাধারণ (free)", "free")}</option>
                          <option value="supporter">{t("সহযোগী (supporter)", "supporter")}</option>
                          <option value="patron">{t("পৃষ্ঠপোষক (patron)", "patron")}</option>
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
                          <option value="active">{t("সক্রিয় (active)", "active")}</option>
                          <option value="pending">{t("অপেক্ষমাণ (pending)", "pending")}</option>
                          <option value="cancelled">{t("বাতিল (cancelled)", "cancelled")}</option>
                          <option value="suspended">{t("স্থগিত (suspended)", "suspended")}</option>
                        </select>
                      </td>
                      <td className="py-2.5 pr-4">
                        {m.id && (
                          <button
                            type="button"
                            disabled={resetLinkBusyId === m.id}
                            onClick={() => void handleGenerateMemberResetLink(m.id!)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold hover:bg-[var(--bg-subtle)] disabled:opacity-50 cursor-pointer"
                          >
                            <Link2 className="h-3 w-3" />
                            <span>
                              {resetLinkBusyId === m.id
                                ? "..."
                                : t("রিসেট লিংক", "Reset Link")}
                            </span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {members.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-[var(--text-secondary)]">
                        {t("এখনো কোনো নিবন্ধিত সদস্য নেই।", "No registered members yet.")}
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
              ✓ {lang === "en" ? instantTranslateBnToEn(welfareStatus) : welfareStatus}
            </div>
          )}

          {/* Donations Ledger */}
          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bengali text-lg font-bold">
                  {t("অনুদানের তালিকা ও যাচাই", "Donations Ledger & Verification")} ({localizeDigits(donations.length, lang)})
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {t(
                    "Verify করলে অনুদানের পরিমাণ স্বয়ংক্রিয়ভাবে সংশ্লিষ্ট তহবিলের সংগৃহীত অঙ্কে যুক্ত হবে।",
                    "Setting status to verified automatically adds the donation amount to the corresponding fund."
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={exportDonationsCsv}
                className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{t("অনুদান CSV ডাউনলোড", "Export Donations CSV")}</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border-soft)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="py-2 pr-4">{t("রশিদ নং", "Receipt")}</th>
                    <th className="py-2 pr-4">{t("তহবিল", "Fund")}</th>
                    <th className="py-2 pr-4">{t("দাতা / যোগাযোগ", "Donor / Contact")}</th>
                    <th className="py-2 pr-4">{t("পরিমাণ", "Amount")}</th>
                    <th className="py-2 pr-4">{t("মাধ্যম / TrxID", "Method / TrxID")}</th>
                    <th className="py-2 pr-4">{t("অবস্থা", "Status")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-soft)]/50">
                  {donations.map((d) => (
                    <tr key={d.id}>
                      <td className="py-2.5 pr-4 font-mono font-bold">{d.receipt_no}</td>
                      <td className="py-2.5 pr-4">
                        {lang === "en" ? instantTranslateBnToEn(d.fund_title) : d.fund_title}
                      </td>
                      <td className="py-2.5 pr-4">
                        <div className="font-medium">
                          {lang === "en" ? instantTranslateBnToEn(d.donor_name) : d.donor_name}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          {d.donor_contact}
                        </div>
                      </td>
                      <td className="py-2.5 pr-4 font-bold">{formatBdt(d.amount, lang)}</td>
                      <td className="py-2.5 pr-4">
                        <div>{getPaymentMethodLabel(d.payment_method, lang)}</div>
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
                              {getPaymentStatusLabel(st, lang)}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                  {donations.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-[var(--text-secondary)]">
                        {t("এখনো কোনো অনুদান রেকর্ড আসেনি।", "No donation records yet.")}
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
                {t("অনুদান তহবিলসমূহ", "Donation Funds")} ({localizeDigits(funds.length, lang)})
              </h3>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {funds.map((f) => (
                  <div
                    key={f.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold truncate">
                        {lang === "en" ? f.title_en || instantTranslateBnToEn(f.title_bn) : f.title_bn}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {t("সূরা", "Surah")} {localizeDigits(f.quran_ref, lang)} •{" "}
                        {t("সংগৃহীত", "Raised")} {formatBdt(f.raised_amount, lang)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <details className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-3">
                <summary className="cursor-pointer text-xs font-bold">
                  {t("+ নতুন তহবিল যুক্ত করুন", "+ Add New Fund")}
                </summary>
                <form onSubmit={handleCreateFund} className="mt-3 space-y-2.5 text-xs">
                  <input
                    type="text"
                    required
                    placeholder={t("বাংলা শিরোনাম *", "Bengali Title *")}
                    value={newFund.title_bn}
                    onChange={(e) => setNewFund({ ...newFund, title_bn: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5"
                  />
                  <input
                    type="text"
                    required
                    placeholder={t("ইংরেজি শিরোনাম *", "English Title *")}
                    value={newFund.title_en}
                    onChange={(e) => setNewFund({ ...newFund, title_en: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      placeholder={t("কুরআন আয়াত (যেমন 2:261)", "Quran Ref (e.g. 2:261)")}
                      value={newFund.quran_ref}
                      onChange={(e) => setNewFund({ ...newFund, quran_ref: e.target.value })}
                      className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5"
                    />
                    <input
                      type="number"
                      placeholder={t("লক্ষ্যমাত্রা (৳)", "Target Amount (BDT)")}
                      value={newFund.target_amount}
                      onChange={(e) => setNewFund({ ...newFund, target_amount: e.target.value })}
                      className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5"
                    />
                  </div>
                  <textarea
                    rows={2}
                    required
                    placeholder={t("বিবরণ *", "Description *")}
                    value={newFund.description_bn}
                    onChange={(e) => setNewFund({ ...newFund, description_bn: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5"
                  />
                  <button type="submit" className="btn-logo rounded-lg px-4 py-2 text-xs cursor-pointer">
                    {t("সংরক্ষণ করুন", "Save Fund")}
                  </button>
                </form>
              </details>
            </div>

            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 space-y-4">
              <h3 className="font-bengali text-lg font-bold">
                {t("সামাজিক কার্যক্রমসমূহ", "Social Activities")} ({localizeDigits(activities.length, lang)})
              </h3>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {activities.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold truncate">
                        {lang === "en" ? a.title_en || instantTranslateBnToEn(a.title_bn) : a.title_bn}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {getPillarLabel(a.pillar, lang)} • {t("আয়াত", "Ayah")}{" "}
                        {localizeDigits(a.quran_ref, lang)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteActivity(a.id)}
                      className="text-rose-600 dark:text-[#E0CEBA] hover:underline shrink-0 cursor-pointer"
                    >
                      {t("মুছুন", "Delete")}
                    </button>
                  </div>
                ))}
              </div>
              <details className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] p-3">
                <summary className="cursor-pointer text-xs font-bold">
                  {t("+ নতুন কার্যক্রম যুক্ত করুন", "+ Add New Activity")}
                </summary>
                <form onSubmit={handleCreateActivity} className="mt-3 space-y-2.5 text-xs">
                  <input
                    type="text"
                    required
                    placeholder={t("কার্যক্রমের বাংলা নাম *", "Activity Bengali Title *")}
                    value={newActivity.title_bn}
                    onChange={(e) => setNewActivity({ ...newActivity, title_bn: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5"
                  />
                  <input
                    type="text"
                    required
                    placeholder={t("ইংরেজি শিরোনাম *", "English Title *")}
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
                      <option value="education">{t("কুরআন শিক্ষা", "Quran Education")}</option>
                      <option value="service">{t("মানবকল্যাণ", "Humanitarian Service")}</option>
                      <option value="dawah">{t("দাওয়াহ ও সমাজ", "Da'wah & Society")}</option>
                    </select>
                    <input
                      type="text"
                      required
                      placeholder={t("আয়াত রেফ (যেমন 2:177)", "Quran Ref (e.g. 2:177)")}
                      value={newActivity.quran_ref}
                      onChange={(e) => setNewActivity({ ...newActivity, quran_ref: e.target.value })}
                      className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5"
                    />
                  </div>
                  <textarea
                    rows={2}
                    required
                    placeholder={t("সংক্ষিপ্ত বিবরণ *", "Summary *")}
                    value={newActivity.summary_bn}
                    onChange={(e) => setNewActivity({ ...newActivity, summary_bn: e.target.value })}
                    className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5"
                  />
                  <button type="submit" className="btn-logo rounded-lg px-4 py-2 text-xs cursor-pointer">
                    {t("সংরক্ষণ করুন", "Save Activity")}
                  </button>
                </form>
              </details>
            </div>
          </div>

          {/* Volunteers */}
          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 space-y-4">
            <h2 className="font-bengali text-lg font-bold">
              {t("স্বেচ্ছাসেবক আবেদনসমূহ", "Volunteer Applications")} ({localizeDigits(volunteers.length, lang)})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border-soft)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="py-2 pr-4">{t("নাম", "Name")}</th>
                    <th className="py-2 pr-4">{t("ফোন / ইমেইল", "Phone / Email")}</th>
                    <th className="py-2 pr-4">{t("জেলা", "District")}</th>
                    <th className="py-2 pr-4">{t("ভূমিকা", "Role")}</th>
                    <th className="py-2 pr-4">{t("অবস্থা", "Status")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-soft)]/50">
                  {volunteers.map((v) => (
                    <tr key={v.id}>
                      <td className="py-2.5 pr-4 font-medium">
                        {lang === "en" ? instantTranslateBnToEn(v.full_name) : v.full_name}
                      </td>
                      <td className="py-2.5 pr-4">
                        <div>{localizeDigits(v.phone, lang)}</div>
                        <div className="text-[11px] text-[var(--text-secondary)]">{v.email}</div>
                      </td>
                      <td className="py-2.5 pr-4">
                        {v.district ? (lang === "en" ? instantTranslateBnToEn(v.district) : v.district) : "—"}
                      </td>
                      <td className="py-2.5 pr-4">
                        {lang === "en" ? instantTranslateBnToEn(v.role_interest) : v.role_interest}
                      </td>
                      <td className="py-2.5 pr-4">
                        <select
                          value={v.status}
                          onChange={(e) =>
                            void handleVolunteerStatus(v.id, e.target.value as VolunteerStatus)
                          }
                          className="rounded border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2 py-1"
                        >
                          <option value="pending">{t("অপেক্ষমাণ (pending)", "pending")}</option>
                          <option value="approved">{t("অনুমোদিত (approved)", "approved")}</option>
                          <option value="active">{t("সক্রিয় (active)", "active")}</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                  {volunteers.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-[var(--text-secondary)]">
                        {t("এখনো কোনো স্বেচ্ছাসেবক আবেদন নেই।", "No volunteer applications yet.")}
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
