import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileText,
  Hash,
  LogIn,
  PenTool,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { buildAutoExcerpt, ensureEditorHtml } from "../../shared/post-html";
import {
  ADMIN_OFFICIAL_CATEGORY,
  isReservedAdminCategory,
  parseArticleCategories,
  parseArticleTags,
} from "../../shared/site-settings";
import type { Article, AuthorDirectoryEntry } from "../../shared/types";
import { ArticleMediaInputs } from "../components/ArticleMediaInputs";
import { MarkdownRenderer } from "../components/MarkdownRenderer";
import { RichTextEditor } from "../components/RichTextEditor";
import { useApp, usePageCopy } from "../context/AppContext";
import { apiFetch } from "../lib/api";
import {
  instantTranslateBnToEnCached as instantTranslateBnToEn,
  localizeDigits,
  useTranslationVersion,
} from "../lib/translate-runtime";

export function AuthorPage() {
  useTranslationVersion();
  const { user, lang, authLoading } = useApp();
  const t = usePageCopy("articles");
  const [searchParams, setSearchParams] = useSearchParams();

  const canWrite = user?.role === "author" || user?.role === "admin";
  const isAdminUser = user?.role === "admin";

  const [authorsDirectory, setAuthorsDirectory] = useState<AuthorDirectoryEntry[]>([]);
  const [directoryLoading, setDirectoryLoading] = useState(true);

  const [articles, setArticles] = useState<Article[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | "published" | "draft">("all");
  const [authorCategoryName, setAuthorCategoryName] = useState("");
  const [availableCategories, setAvailableCategories] = useState<string[]>([
    "Quranic Reflections",
  ]);
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newTagInput, setNewTagInput] = useState("");
  const [creatingTaxonomy, setCreatingTaxonomy] = useState(false);

  const [editingArticleId, setEditingArticleId] = useState<number | "new">("new");
  const [excerptAutoSynced, setExcerptAutoSynced] = useState(true);
  const [previewMode, setPreviewMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [articleStatus, setArticleStatus] = useState<{
    type: "success" | "error";
    text: string;
    slug?: string;
  } | null>(null);

  const [articleForm, setArticleForm] = useState({
    slug: "",
    title: "",
    title_bn: "",
    category: "",
    categories: [] as string[],
    tags: [] as string[],
    cover_image: "",
    video_url: "",
    author_name: "",
    excerpt: "",
    content: "",
    is_published: true,
  });

  const personalAutoCategory = useMemo(() => {
    if (isAdminUser) return ADMIN_OFFICIAL_CATEGORY;
    if (authorCategoryName && !isReservedAdminCategory(authorCategoryName)) {
      return authorCategoryName;
    }
    const cleanFullName = (user?.full_name ?? "").replace(/\s+/g, " ").trim();
    if (cleanFullName && !isReservedAdminCategory(cleanFullName)) {
      return cleanFullName;
    }
    return user?.id ? `লেখক #${user.id}` : "";
  }, [isAdminUser, authorCategoryName, user?.full_name, user?.id]);

  const visibleCategories = useMemo(() => {
    const base = parseArticleCategories(
      [
        ...(personalAutoCategory ? [personalAutoCategory] : []),
        ...availableCategories,
        ...articleForm.categories,
      ],
      articleForm.category
    );
    return isAdminUser ? base : base.filter((cat) => !isReservedAdminCategory(cat));
  }, [
    isAdminUser,
    personalAutoCategory,
    availableCategories,
    articleForm.categories,
    articleForm.category,
  ]);

  useEffect(() => {
    setDirectoryLoading(true);
    apiFetch<{ authors: AuthorDirectoryEntry[] }>("/api/authors")
      .then((res) => setAuthorsDirectory(res.authors ?? []))
      .catch(() => setAuthorsDirectory([]))
      .finally(() => setDirectoryLoading(false));
  }, []);

  useEffect(() => {
    if (!user) return;
    setArticleForm((prev) => {
      const nextAuthorName =
        editingArticleId === "new" && !prev.author_name && user.full_name
          ? user.full_name
          : prev.author_name;
      const nextCategory =
        editingArticleId === "new" && !prev.category && personalAutoCategory
          ? personalAutoCategory
          : prev.category;
      const nextCategories =
        editingArticleId === "new" && prev.categories.length === 0 && personalAutoCategory
          ? [personalAutoCategory]
          : prev.categories;
      if (
        nextAuthorName === prev.author_name &&
        nextCategory === prev.category &&
        nextCategories === prev.categories
      ) {
        return prev;
      }
      return {
        ...prev,
        author_name: nextAuthorName,
        category: nextCategory,
        categories: nextCategories,
      };
    });
  }, [user, editingArticleId, personalAutoCategory]);

  const loadAuthorArticles = useCallback(async () => {
    if (!canWrite) return;
    setLoadingPosts(true);
    try {
      const res = await apiFetch<{
        articles: Article[];
        categories: string[];
        tags: string[];
        author?: { category_name?: string };
      }>("/api/author/articles?scope=mine");
      setArticles(res.articles ?? []);
      if (res.author?.category_name) {
        setAuthorCategoryName(res.author.category_name);
      }
      if (res.categories) {
        setAvailableCategories(
          isAdminUser
            ? res.categories
            : res.categories.filter((c) => !isReservedAdminCategory(c))
        );
      }
      if (res.tags) setAvailableTags(res.tags);
    } catch (err) {
      setArticleStatus({
        type: "error",
        text: err instanceof Error ? err.message : t("পোস্ট তালিকা লোড করা যায়নি।", "Failed to load posts."),
      });
    } finally {
      setLoadingPosts(false);
    }
  }, [canWrite, isAdminUser, t]);

  useEffect(() => {
    if (canWrite) {
      void loadAuthorArticles();
    }
  }, [canWrite, loadAuthorArticles]);

  const loadArticleIntoForm = useCallback((art: Article) => {
    const cleanHtml = ensureEditorHtml(art.content);
    const existingExcerpt = art.excerpt.trim();
    const autoExcerpt = buildAutoExcerpt(cleanHtml || art.content);
    const rawCats = parseArticleCategories(art.categories, art.category);
    const safeCats = isAdminUser ? rawCats : rawCats.filter((c) => !isReservedAdminCategory(c));
    const safePrimary =
      safeCats[0] || personalAutoCategory || (!isAdminUser ? "" : ADMIN_OFFICIAL_CATEGORY);
    setEditingArticleId(art.id);
    setExcerptAutoSynced(!existingExcerpt || existingExcerpt === autoExcerpt);
    setArticleForm({
      slug: art.slug,
      title: art.title !== art.title_bn ? art.title : "",
      title_bn: art.title_bn || art.title,
      category: safePrimary,
      categories: safeCats,
      tags: parseArticleTags(art.tags),
      cover_image: art.cover_image || "",
      video_url: art.video_url || "",
      author_name: art.author_name || user?.full_name || "",
      excerpt: existingExcerpt || autoExcerpt,
      content: cleanHtml,
      is_published: art.is_published === 1,
    });
    setArticleStatus(null);
    setPreviewMode(false);
  }, [isAdminUser, personalAutoCategory, user?.full_name]);

  useEffect(() => {
    const requestedId = Number.parseInt(searchParams.get("articleId") ?? "", 10);
    if (!requestedId || articles.length === 0 || editingArticleId === requestedId) return;
    const match = articles.find((item) => item.id === requestedId);
    if (match) loadArticleIntoForm(match);
  }, [articles, editingArticleId, loadArticleIntoForm, searchParams]);

  function resetForm() {
    if (searchParams.has("articleId")) {
      const next = new URLSearchParams(searchParams);
      next.delete("articleId");
      setSearchParams(next, { replace: true });
    }
    setEditingArticleId("new");
    setExcerptAutoSynced(true);
    setPreviewMode(false);
    const defaultCat =
      personalAutoCategory || visibleCategories[0] || (isAdminUser ? ADMIN_OFFICIAL_CATEGORY : "Quranic Reflections");
    setArticleForm({
      slug: "",
      title: "",
      title_bn: "",
      category: defaultCat,
      categories: defaultCat ? [defaultCat] : [],
      tags: [],
      cover_image: "",
      video_url: "",
      author_name: user?.full_name || "",
      excerpt: "",
      content: "",
      is_published: true,
    });
    setArticleStatus(null);
  }

  function toggleFormCategory(catName: string) {
    if (!isAdminUser && isReservedAdminCategory(catName)) return;
    setArticleForm((prev) => {
      const current = parseArticleCategories(prev.categories, prev.category);
      const exists = current.some((c) => c.toLowerCase() === catName.toLowerCase());
      const nextList = exists
        ? current.filter((c) => c.toLowerCase() !== catName.toLowerCase())
        : [...current, catName];
      const withAuto = personalAutoCategory
        ? parseArticleCategories([...nextList, personalAutoCategory])
        : nextList;
      return {
        ...prev,
        category: withAuto[0] || catName,
        categories: withAuto,
      };
    });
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

  async function handleCreateCategory() {
    const clean = newCategoryName.trim();
    if (!clean || creatingTaxonomy) return;
    if (!isAdminUser && isReservedAdminCategory(clean)) {
      setArticleStatus({
        type: "error",
        text: t(
          `লেখক হিসেবে "${ADMIN_OFFICIAL_CATEGORY}" ক্যাটাগরি তৈরি বা ব্যবহার করা যাবে না।`,
          `Authors cannot create or post to "${ADMIN_OFFICIAL_CATEGORY}".`
        ),
      });
      return;
    }
    setCreatingTaxonomy(true);
    try {
      const res = await apiFetch<{ created: string; categories: string[]; tags: string[] }>(
        "/api/author/taxonomies",
        { method: "POST", body: JSON.stringify({ kind: "category", name: clean }) }
      );
      setAvailableCategories(
        isAdminUser
          ? res.categories
          : res.categories.filter((c) => !isReservedAdminCategory(c))
      );
      setArticleForm((prev) => {
        const nextCats = parseArticleCategories(
          [...prev.categories, res.created, ...(personalAutoCategory ? [personalAutoCategory] : [])],
          res.created
        );
        return { ...prev, category: res.created, categories: nextCats };
      });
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

  async function handleCreateTags() {
    const incoming = parseArticleTags(newTagInput);
    if (incoming.length === 0 || creatingTaxonomy) return;
    setCreatingTaxonomy(true);
    try {
      let latestTags = availableTags;
      const createdTags: string[] = [];
      for (const tg of incoming) {
        const res = await apiFetch<{ created: string; tags: string[] }>("/api/author/taxonomies", {
          method: "POST",
          body: JSON.stringify({ kind: "tag", name: tg }),
        });
        latestTags = res.tags;
        createdTags.push(res.created);
      }
      setAvailableTags(latestTags);
      setArticleForm((prev) => ({
        ...prev,
        tags: parseArticleTags([...prev.tags, ...createdTags]),
      }));
      setNewTagInput("");
    } catch (err) {
      setArticleStatus({
        type: "error",
        text: err instanceof Error ? err.message : t("ট্যাগ যোগ করা যায়নি।", "Failed to add tags."),
      });
    } finally {
      setCreatingTaxonomy(false);
    }
  }

  async function handleSaveArticle(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setArticleStatus(null);
    try {
      const titleBn = articleForm.title_bn.trim();
      const extraTags = parseArticleTags(newTagInput);
      const mergedTags = parseArticleTags([...articleForm.tags, ...extraTags]);
      const resolvedPrimary = articleForm.category.trim() || personalAutoCategory || "Quranic Reflections";
      const mergedCategories = parseArticleCategories(
        [...articleForm.categories, ...(personalAutoCategory ? [personalAutoCategory] : [])],
        resolvedPrimary
      ).filter((c) => isAdminUser || !isReservedAdminCategory(c));
      const payload = {
        ...articleForm,
        title: editingArticleId === "new" ? "" : articleForm.title,
        title_bn: titleBn,
        excerpt: articleForm.excerpt.trim() || buildAutoExcerpt(articleForm.content),
        category: resolvedPrimary,
        categories: mergedCategories,
        tags: mergedTags,
        author_name: articleForm.author_name.trim() || user?.full_name || "আমিলুস সালিহাত লেখক",
        slug: articleForm.slug.trim(),
      };
      if (extraTags.length > 0) setNewTagInput("");

      const res =
        editingArticleId === "new"
          ? await apiFetch<{ article: Article }>("/api/author/articles", {
              method: "POST",
              body: JSON.stringify(payload),
            })
          : await apiFetch<{ article: Article }>(`/api/author/articles/${editingArticleId}`, {
              method: "PUT",
              body: JSON.stringify(payload),
            });

      loadArticleIntoForm(res.article);
      setArticleStatus({
        type: "success",
        text: t("আপনার পোস্টটি সফলভাবে সংরক্ষণ ও প্রকাশিত হয়েছে!", "Your post has been saved!"),
        slug: res.article.slug,
      });
      void loadAuthorArticles();
      void apiFetch<{ authors: AuthorDirectoryEntry[] }>("/api/authors")
        .then((r) => setAuthorsDirectory(r.authors ?? []))
        .catch(() => {});
    } catch (err) {
      setArticleStatus({
        type: "error",
        text: err instanceof Error ? err.message : t("পোস্ট সেভ করা যায়নি।", "Failed to save post."),
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleTogglePublish(art: Article) {
    try {
      await apiFetch<{ article: Article }>(`/api/author/articles/${art.id}/publish`, {
        method: "PATCH",
        body: JSON.stringify({ is_published: art.is_published === 0 }),
      });
      await loadAuthorArticles();
    } catch (err) {
      setArticleStatus({
        type: "error",
        text: err instanceof Error ? err.message : t("স্ট্যাটাস পরিবর্তন করা যায়নি।", "Publish toggle failed."),
      });
    }
  }

  async function handleDelete(art: Article) {
    if (
      !window.confirm(
        t(
          `"${art.title_bn || art.title}" প্রবন্ধটি স্থায়ীভাবে মুছে ফেলতে চান?`,
          `Delete "${art.title_bn || art.title}" permanently?`
        )
      )
    ) {
      return;
    }
    try {
      await apiFetch(`/api/author/articles/${art.id}`, { method: "DELETE" });
      if (editingArticleId === art.id) resetForm();
      await loadAuthorArticles();
    } catch (err) {
      setArticleStatus({
        type: "error",
        text: err instanceof Error ? err.message : t("পোস্ট মুছে ফেলা যায়নি।", "Delete failed."),
      });
    }
  }

  const filteredArticles = useMemo(() => {
    if (statusFilter === "published") return articles.filter((a) => a.is_published === 1);
    if (statusFilter === "draft") return articles.filter((a) => a.is_published === 0);
    return articles;
  }, [articles, statusFilter]);

  const publishedCount = useMemo(
    () => articles.filter((a) => a.is_published === 1).length,
    [articles]
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8" data-testid="author-page">
      {/* Header Banner */}
      <section className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full bg-emerald-700/10 px-3 py-1 text-xs font-semibold text-emerald-800 dark:bg-white/10 dark:text-[#E0CEBA]">
              <PenTool className="h-3.5 w-3.5" />
              <span>{t("লেখক পেইজ ও স্টুডিও (Author Portal)", "Author Studio & Writers Directory")}</span>
            </div>
            <h1 className="font-bengali text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
              {canWrite
                ? t("প্রবন্ধ ও দাওয়াহ পোস্ট লিখুন", "Write & Publish Articles")
                : t("আমিলুস সালিহাত লেখক ও অবদানকারী", "Amilus Salihat Authors & Contributors")}
            </h1>
            <p className="font-bengali text-sm text-[var(--text-secondary)] max-w-2xl">
              {canWrite
                ? t(
                    "আপনি অনুমোদিত লেখক। এখানে নতুন প্রবন্ধ লিখুন, Cloudinary ছবির লিঙ্ক ও ইউটিউব ভিডিও বক্স যুক্ত করে সরাসরি প্রকাশ করুন।",
                    "You have Author privilege. Compose articles with Cloudinary photos and embedded YouTube videos."
                  )
                : t(
                    "কুরআনিক রিফ্লেকশন, তাফসীর ও দাওয়াহ বিষয়ক প্রবন্ধ লেখকবৃন্দের তালিকা এবং লেখক স্টুডিও।",
                    "Explore verified platform writers and sign in with Author privilege to publish articles."
                  )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {canWrite && (
              <button
                type="button"
                onClick={resetForm}
                data-testid="author-new-post-btn"
                className="btn-logo inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>{t("নতুন পোস্ট লিখুন", "New Post")}</span>
              </button>
            )}
            <Link
              to="/articles"
              className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
            >
              <BookOpen className="h-4 w-4" />
              <span>{t("সব প্রবন্ধ দেখুন", "Browse All Articles")}</span>
            </Link>
          </div>
        </div>

        {canWrite && user && (
          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[var(--border-soft)] pt-4 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-700/25 bg-emerald-700/10 px-3 py-1 font-semibold text-emerald-800 dark:border-[#E0CEBA]/30 dark:bg-white/10 dark:text-[#E0CEBA]">
              <UserCheck className="h-3.5 w-3.5" />
              {user.full_name} • {user.role === "admin" ? "Admin & Author" : t("অনুমোদিত লেখক (Author)", "Verified Author")}
            </span>
            <span className="text-[var(--text-secondary)]">
              {t("মোট লেখা:", "Total Posts:")}{" "}
              <strong className="text-[var(--text-primary)]">{localizeDigits(articles.length, lang)}</strong>
            </span>
            <span className="text-[var(--text-secondary)]">
              {t("প্রকাশিত:", "Published:")}{" "}
              <strong className="text-emerald-700 dark:text-[#E0CEBA]">{localizeDigits(publishedCount, lang)}</strong>
            </span>
          </div>
        )}
      </section>

      {/* Authorized Author Workspace */}
      {!authLoading && canWrite ? (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12" data-testid="author-studio-workspace">
          {/* Left: My Articles List */}
          <div className="lg:col-span-4 space-y-3">
            <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-bengali text-sm font-bold text-[var(--text-primary)]">
                  {t("আমার লেখাসমূহ", "My Articles")}
                </h2>
                <button
                  type="button"
                  onClick={() => void loadAuthorArticles()}
                  title={t("রিফ্রেশ", "Refresh")}
                  className="rounded-lg border border-[var(--border-soft)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingPosts ? "animate-spin" : ""}`} />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                {(
                  [
                    { id: "all", bn: "সব", en: "All" },
                    { id: "published", bn: "প্রকাশিত", en: "Live" },
                    { id: "draft", bn: "খসড়া", en: "Drafts" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`rounded-xl py-1.5 font-semibold cursor-pointer ${
                      statusFilter === tab.id
                        ? "btn-logo"
                        : "border border-[var(--border-soft)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                    }`}
                  >
                    {t(tab.bn, tab.en)}
                  </button>
                ))}
              </div>

              <div className="space-y-2 max-h-[600px] overflow-y-auto pr-0.5">
                {filteredArticles.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[var(--border-soft)] p-5 text-center text-xs text-[var(--text-secondary)]">
                    {loadingPosts
                      ? t("লোড হচ্ছে...", "Loading posts...")
                      : t("এখানে এখনো কোনো পোস্ট নেই। ডান পাশ থেকে নতুন পোস্ট লিখুন!", "No posts here yet. Start writing on the right!")}
                  </div>
                ) : (
                  filteredArticles.map((art) => {
                    const isEditing = editingArticleId === art.id;
                    return (
                      <div
                        key={art.id}
                        className={`rounded-xl border p-3 space-y-2 transition-colors ${
                          isEditing
                            ? "border-emerald-700 bg-emerald-700/8 dark:border-[#E0CEBA] dark:bg-white/10"
                            : "border-[var(--border-soft)] bg-[var(--bg-canvas)]/70"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-bengali text-xs font-bold text-[var(--text-primary)] line-clamp-2">
                            {lang === "en"
                              ? instantTranslateBnToEn(art.title || art.title_bn)
                              : art.title_bn || art.title}
                          </h3>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              art.is_published === 1
                                ? "bg-emerald-700/15 text-emerald-800 dark:bg-white/15 dark:text-[#E0CEBA]"
                                : "bg-amber-500/15 text-amber-800 dark:bg-white/10 dark:text-amber-200"
                            }`}
                          >
                            {art.is_published === 1 ? t("প্রকাশিত", "Live") : t("খসড়া", "Draft")}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => loadArticleIntoForm(art)}
                            className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 py-1 font-medium hover:border-emerald-600/50 cursor-pointer"
                          >
                            {t("সম্পাদনা", "Edit")}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleTogglePublish(art)}
                            className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 py-1 font-medium hover:border-emerald-600/50 cursor-pointer"
                          >
                            {art.is_published === 1 ? t("খসড়া করুন", "Unpublish") : t("প্রকাশ করুন", "Publish")}
                          </button>
                          <Link
                            to={`/articles/${art.slug}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 py-1 font-medium text-emerald-800 dark:text-[#E0CEBA]"
                          >
                            <span>{t("দেখুন", "View")}</span>
                            <ExternalLink className="h-3 w-3" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => void handleDelete(art)}
                            aria-label={t("পোস্ট মুছুন", "Delete post")}
                            className="ml-auto rounded-lg p-1 text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Right: Post Composer */}
          <div className="lg:col-span-8">
            <form
              onSubmit={handleSaveArticle}
              className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-soft)] pb-3">
                <h2 className="font-bengali text-lg font-bold text-[var(--text-primary)]">
                  {editingArticleId === "new"
                    ? t("নতুন প্রবন্ধ / পোস্ট তৈরি করুন", "Create New Post")
                    : t("পোস্ট সম্পাদনা করুন", "Edit Post")}
                </h2>
                <button
                  type="button"
                  onClick={() => setPreviewMode((v) => !v)}
                  className="btn-logo-outline inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs cursor-pointer"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>{previewMode ? t("এডিটরে ফিরুন", "Back to Editor") : t("প্রিভিউ দেখুন", "Preview")}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="font-bengali block text-xs font-semibold mb-1">
                    {t("পোস্টের শিরোনাম (Title) *", "Post Title *")}
                  </label>
                  <input
                    type="text"
                    required
                    value={articleForm.title_bn}
                    onChange={(e) => setArticleForm({ ...articleForm, title_bn: e.target.value })}
                    data-testid="author-post-title-input"
                    placeholder={t("এখানে প্রবন্ধের শিরোনাম লিখুন...", "Enter post title...")}
                    className="font-bengali w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  />
                </div>

                <div className="space-y-2">
                  <label className="font-bengali block text-xs font-semibold">
                    {t("বিভাগসমূহ (Categories) *", "Categories *")}
                  </label>
                  {personalAutoCategory && (
                    <div
                      data-testid="author-auto-category-badge"
                      className="rounded-xl border border-emerald-700/25 bg-emerald-700/8 px-3 py-1.5 text-[11px] font-medium text-emerald-900 dark:border-[#E0CEBA]/30 dark:bg-white/10 dark:text-[#E0CEBA]"
                    >
                      {isAdminUser
                        ? t(
                            `স্বয়ংক্রিয় অ্যাডমিন ক্যাটাগরি: "${personalAutoCategory}" (অ্যাডমিন পোস্টে স্বয়ংক্রিয়ভাবে যুক্ত হবে)`,
                            `Auto Admin Category: "${personalAutoCategory}" (automatically included)`
                          )
                        : t(
                            `স্বয়ংক্রিয় লেখক ক্যাটাগরি: "${personalAutoCategory}" (আপনার নামে ক্যাটাগরি স্বয়ংক্রিয় তৈরি/যুক্ত হবে)`,
                            `Auto Author Category: "${personalAutoCategory}" (automatically included on save)`
                          )}
                    </div>
                  )}
                  <select
                    value={articleForm.category || personalAutoCategory}
                    onChange={(e) => {
                      const chosen = e.target.value;
                      setArticleForm((prev) => ({
                        ...prev,
                        category: chosen,
                        categories: parseArticleCategories(
                          [
                            ...prev.categories,
                            chosen,
                            ...(personalAutoCategory ? [personalAutoCategory] : []),
                          ],
                          chosen
                        ),
                      }));
                    }}
                    data-testid="author-category-select"
                    className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm font-medium"
                  >
                    {visibleCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  {visibleCategories.length > 0 && (
                    <div
                      className="flex flex-wrap gap-1.5"
                      data-testid="author-category-chips"
                    >
                      {visibleCategories.map((cat) => {
                        const isAuto =
                          Boolean(personalAutoCategory) &&
                          cat.toLowerCase() === personalAutoCategory.toLowerCase();
                        const selected =
                          isAuto ||
                          parseArticleCategories(articleForm.categories, articleForm.category).some(
                            (c) => c.toLowerCase() === cat.toLowerCase()
                          );
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => {
                              if (!isAuto) toggleFormCategory(cat);
                            }}
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium cursor-pointer transition-colors ${
                              selected
                                ? "border-emerald-700 bg-emerald-700/15 text-emerald-900 dark:border-[#E0CEBA] dark:bg-white/15 dark:text-[#E0CEBA]"
                                : "border-[var(--border-soft)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-emerald-600/40"
                            }`}
                          >
                            {selected ? `✓ ${cat}` : `+ ${cat}`}
                            {isAuto ? ` (${t("স্বয়ংক্রিয়", "Auto")})` : ""}
                          </button>
                        );
                      })}
                    </div>
                  )}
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
                      data-testid="author-new-category-input"
                      placeholder={t("নতুন বিভাগ তৈরি...", "New category...")}
                      className="flex-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={!newCategoryName.trim() || creatingTaxonomy}
                      onClick={() => void handleCreateCategory()}
                      data-testid="author-create-category-btn"
                      className="btn-logo-outline inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{t("তৈরি", "Add")}</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="font-bengali block text-xs font-semibold mb-1">
                      {t("লেখকের নাম (Author Name)", "Author Name")}
                    </label>
                    <input
                      type="text"
                      value={articleForm.author_name}
                      onChange={(e) => setArticleForm({ ...articleForm, author_name: e.target.value })}
                      className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                    />
                  </div>
                  <label className="inline-flex items-center gap-2 text-sm font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={articleForm.is_published}
                      onChange={(e) =>
                        setArticleForm({ ...articleForm, is_published: e.target.checked })
                      }
                    />
                    <span className="font-bengali">{t("তাৎক্ষণিক প্রকাশ করুন", "Publish immediately")}</span>
                  </label>
                </div>

                {/* Tags */}
                <div className="sm:col-span-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/60 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bengali inline-flex items-center gap-1 text-xs font-semibold">
                      <Hash className="h-3.5 w-3.5 text-emerald-700 dark:text-[#E0CEBA]" />
                      {t("ট্যাগসমূহ (Tags)", "Tags")}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {articleForm.tags.map((tg) => (
                        <span
                          key={tg}
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-0.5 text-xs font-semibold text-white dark:bg-[#E0CEBA] dark:text-[#23262B]"
                        >
                          #{tg}
                          <button
                            type="button"
                            onClick={() => toggleFormTag(tg)}
                            className="cursor-pointer"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newTagInput}
                      onChange={(e) => setNewTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleCreateTags();
                        }
                      }}
                      placeholder={t("নতুন ট্যাগ লিখুন (যেমন: তাফসীর, রমাদান)...", "Add tags (comma-separated)...")}
                      className="flex-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={!newTagInput.trim() || creatingTaxonomy}
                      onClick={() => void handleCreateTags()}
                      className="btn-logo-outline rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {t("ট্যাগ যোগ", "Add Tag")}
                    </button>
                  </div>
                  {availableTags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {availableTags.slice(0, 18).map((tg) => {
                        const selected = articleForm.tags.some(
                          (item) => item.toLowerCase() === tg.toLowerCase()
                        );
                        return (
                          <button
                            key={tg}
                            type="button"
                            onClick={() => toggleFormTag(tg)}
                            className={`rounded-full border px-2 py-0.5 text-[11px] cursor-pointer ${
                              selected
                                ? "border-emerald-700 bg-emerald-700/15 text-emerald-800 dark:border-[#E0CEBA] dark:text-[#E0CEBA]"
                                : "border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                            }`}
                          >
                            {selected ? `✓ #${tg}` : `+ #${tg}`}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Cloudinary Photo & Featured YouTube Box */}
              <ArticleMediaInputs
                coverImage={articleForm.cover_image}
                videoUrl={articleForm.video_url}
                onChangeCoverImage={(cover_image) => setArticleForm({ ...articleForm, cover_image })}
                onChangeVideoUrl={(video_url) => setArticleForm({ ...articleForm, video_url })}
              />

              <div>
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <label className="font-bengali text-xs font-semibold">
                    {t("সংক্ষিপ্ত সারসংক্ষেপ (Excerpt)", "Short Excerpt")}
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
                    className="font-bengali inline-flex items-center gap-1 rounded-lg border border-[var(--border-soft)] px-2 py-0.5 text-[11px] cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>{t("লেখা থেকে অটো তৈরি", "Auto-generate")}</span>
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={articleForm.excerpt}
                  onChange={(e) => {
                    const val = e.target.value;
                    setExcerptAutoSynced(val.trim() === "");
                    setArticleForm({ ...articleForm, excerpt: val });
                  }}
                  placeholder={t("মূল লেখা লিখলে স্বয়ংক্রিয় সারসংক্ষেপ তৈরি হবে...", "Auto-generated excerpt...")}
                  className="font-bengali w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="font-bengali block text-xs font-semibold mb-1.5">
                  {t(
                    "পোস্টের মূল লেখা (Rich Text, Cloudinary ছবি ও YouTube ভিডিও) *",
                    "Post Body (Rich Text, Cloudinary Photos & YouTube Videos) *"
                  )}
                </label>
                {previewMode ? (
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
                      "এখানে লিখুন — ওপরের 'ছবি (Cloudinary)' ও 'ইউটিউব ভিডিও' বাটন দিয়ে সরাসরি ছবি বা ভিডিও বক্স যুক্ত করতে পারবেন...",
                      "Write here — use 'Photo' (Cloudinary) and 'YouTube' buttons to embed photos & playable videos..."
                    )}
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div>
                  {articleStatus && (
                    <div
                      role="status"
                      data-testid="author-post-status"
                      className={`inline-flex flex-wrap items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                        articleStatus.type === "error"
                          ? "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-200"
                          : "border-emerald-700/25 bg-emerald-700/10 text-emerald-800 dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]"
                      }`}
                    >
                      <span>{articleStatus.text}</span>
                      {articleStatus.slug && (
                        <Link
                          to={`/articles/${articleStatus.slug}`}
                          className="inline-flex items-center gap-1 underline"
                        >
                          <span>{t("পোস্ট দেখুন", "View Post")}</span>
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  data-testid="author-post-submit-btn"
                  className="btn-logo ml-auto inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm cursor-pointer disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>
                    {saving
                      ? t("সেভ হচ্ছে...", "Saving...")
                      : editingArticleId === "new"
                        ? t("পোস্ট প্রকাশ / সেভ করুন", "Save & Publish Post")
                        : t("পরিবর্তন সেভ করুন", "Update Post")}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </section>
      ) : !authLoading ? (
        <section
          className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 sm:p-8 space-y-4"
          data-testid="author-access-notice"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-[#E0CEBA]">
                <ShieldCheck className="h-4 w-4" />
                <span>{t("লেখক অনুমোদন (Author Privilege)", "Author Privilege")}</span>
              </div>
              <h2 className="font-bengali text-xl font-bold text-[var(--text-primary)]">
                {user
                  ? t(
                      "আপনার অ্যাকাউন্টে এখনো লেখক (Author) অনুমতি চালু করা হয়নি",
                      "Author privilege is not enabled on your account yet"
                    )
                  : t(
                      "পোস্ট লিখতে অনুমোদিত লেখক অ্যাকাউন্ট দিয়ে লগইন করুন",
                      "Sign in with an authorized Author account to write posts"
                    )}
              </h2>
              <p className="font-bengali text-sm text-[var(--text-secondary)] max-w-2xl">
                {user
                  ? t(
                      `আপনার বর্তমান রোল '${user.role}'। সাইটের অ্যাডমিন প্যানেল থেকে অ্যাডমিন আপনাকে লেখক (Author) প্রিভিলিজ দিলে এই পেইজেই প্রবন্ধ লেখার স্টুডিও চালু হয়ে যাবে।`,
                      `Your current role is '${user.role}'. Once an Admin grants you Author privilege in the Admin Panel, the publishing studio unlocks right here.`
                    )
                  : t(
                      "অ্যাডমিন যাঁদেরকে লেখক (Author) প্রিভিলিজ দিয়েছেন, তাঁরা লগইন করেই এই পেইজ থেকে Cloudinary ছবি ও ইউটিউব ভিডিওসহ প্রবন্ধ প্রকাশ করতে পারবেন।",
                      "Members granted Author privilege by an Admin can sign in to publish articles with Cloudinary photos & YouTube videos."
                    )}
              </p>
            </div>

            {!user ? (
              <Link
                to="/get-involved?auth=login&next=%2Fauthor"
                className="btn-logo shrink-0 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm"
              >
                <LogIn className="h-4 w-4" />
                <span>{t("লেখক লগইন করুন", "Author Sign In")}</span>
              </Link>
            ) : (
              <Link
                to="/get-involved"
                className="btn-logo-outline shrink-0 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
              >
                <Users className="h-4 w-4" />
                <span>{t("আমাদের সাথে যুক্ত হোন", "Get Involved")}</span>
              </Link>
            )}
          </div>
        </section>
      ) : null}

      {/* Published Writers Directory */}
      <section className="space-y-4">
        <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-700 dark:text-[#E0CEBA]" />
            <h2 className="font-bengali text-xl font-bold text-[var(--text-primary)]">
              {t("সাইটের প্রকাশিত লেখক ও সম্পাদকমণ্ডলী", "Published Authors & Editorial Contributors")}
            </h2>
          </div>
          <span className="text-xs text-[var(--text-secondary)]">
            {localizeDigits(authorsDirectory.length, lang)} {t("জন লেখক", "authors")}
          </span>
        </div>

        {directoryLoading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="h-32 animate-pulse rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]"
              />
            ))}
          </div>
        ) : authorsDirectory.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-secondary)]">
            {t("এখনো কোনো প্রকাশিত প্রবন্ধ নেই।", "No published articles yet.")}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {authorsDirectory.map((entry) => (
              <div
                key={`${entry.author_member_id ?? "ext"}-${entry.author_name}`}
                className="flex flex-col justify-between rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-5 space-y-3"
              >
                <div className="flex items-start gap-3">
                  {entry.avatar_url ? (
                    <img
                      src={entry.avatar_url}
                      alt={entry.author_name}
                      className="h-11 w-11 rounded-full object-cover border border-[var(--border-soft)] shrink-0"
                    />
                  ) : (
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-700/12 text-emerald-800 dark:bg-white/10 dark:text-[#E0CEBA] shrink-0">
                      <PenTool className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <h3 className="font-bengali text-base font-bold text-[var(--text-primary)] truncate">
                      {lang === "en"
                        ? instantTranslateBnToEn(entry.author_name)
                        : entry.author_name}
                    </h3>
                    <div className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-[#E0CEBA]">
                      <FileText className="h-3.5 w-3.5" />
                      <span>
                        {localizeDigits(entry.article_count, lang)} {t("টি প্রকাশিত প্রবন্ধ", "published posts")}
                      </span>
                    </div>
                  </div>
                </div>

                {entry.bio && (
                  <p className="font-bengali text-xs text-[var(--text-secondary)] line-clamp-2">
                    {entry.bio}
                  </p>
                )}

                <div className="pt-1">
                  <Link
                    to={`/articles?author=${encodeURIComponent(entry.author_name)}`}
                    className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold"
                  >
                    <span>{t("লেখাগুলো পড়ুন", "Read Posts")}</span>
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
