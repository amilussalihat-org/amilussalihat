import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Calendar, Clock, FileText, FolderOpen, Hash, Layers, PlaySquare, Search, User, X } from "lucide-react";
import { normalizePostImageSrc, parseYouTubeUrl } from "../../shared/post-html";
import { parseArticleCategories } from "../../shared/site-settings";
import type { Article } from "../../shared/types";
import { useApp, usePageCopy } from "../context/AppContext";
import {
  instantTranslateBnToEnCached as instantTranslateBnToEn,
  localizeDigits,
  useTranslationVersion,
} from "../lib/translate-runtime";
import { apiFetch } from "../lib/api";

export function ArticlesPage() {
  useTranslationVersion();
  const { lang, user } = useApp();
  const t = usePageCopy("articles");
  const [searchParams, setSearchParams] = useSearchParams();
  const [articles, setArticles] = useState<Article[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [totalArticlesCount, setTotalArticlesCount] = useState<number>(0);
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState(
    () => searchParams.get("category") || "all"
  );
  const [selectedTag, setSelectedTag] = useState(() => searchParams.get("tag") || "all");
  const [selectedAuthor, setSelectedAuthor] = useState(() => searchParams.get("author") || "");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [topicsIndexOpen, setTopicsIndexOpen] = useState(false);

  useEffect(() => {
    const paramCat = searchParams.get("category") || "all";
    const paramTag = searchParams.get("tag") || "all";
    const paramAuthor = searchParams.get("author") || "";
    setSelectedCategory(paramCat);
    setSelectedTag(paramTag);
    setSelectedAuthor(paramAuthor);
  }, [searchParams]);

  function clearAuthorFilter() {
    setSelectedAuthor("");
    const next = new URLSearchParams(searchParams);
    next.delete("author");
    setSearchParams(next, { replace: true });
  }

  function updateCategoryFilter(cat: string) {
    setSelectedCategory(cat);
    const next = new URLSearchParams(searchParams);
    if (cat === "all") next.delete("category");
    else next.set("category", cat);
    setSearchParams(next, { replace: true });
  }

  function updateTagFilter(tag: string) {
    setSelectedTag(tag);
    const next = new URLSearchParams(searchParams);
    if (tag === "all") next.delete("tag");
    else next.set("tag", tag);
    setSearchParams(next, { replace: true });
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(true);
      const params = new URLSearchParams();
      if (selectedCategory !== "all") params.set("category", selectedCategory);
      if (selectedTag !== "all") params.set("tag", selectedTag);
      if (selectedAuthor.trim()) params.set("author", selectedAuthor.trim());
      if (query.trim()) params.set("q", query.trim());

      apiFetch<{
        articles: Article[];
        categories: string[];
        categoryCounts?: Record<string, number>;
        totalArticlesCount?: number;
        tags?: string[];
      }>(
        `/api/articles?${params.toString()}`
      )
        .then((res) => {
          setArticles(res.articles);
          setCategories(res.categories);
          setCategoryCounts(res.categoryCounts ?? {});
          setTotalArticlesCount(res.totalArticlesCount ?? res.articles.length);
          setAvailableTags(res.tags ?? []);
        })
        .finally(() => setLoading(false));
    }, 180);

    return () => clearTimeout(timer);
  }, [selectedCategory, selectedTag, selectedAuthor, query]);

  return (
    <div className="min-h-screen">
      {/* Category & Articles Hero Band (matching quran-explore-pro-5574 layout) */}
      <section
        data-testid="articles-hero-section"
        className="islamic-pattern-bg relative border-b border-[var(--border-soft)] bg-gradient-to-b from-[#B8A186]/80 via-[#C4AF94]/75 to-[#CFB89E]/90 dark:from-[#1B1F24]/95 dark:via-[#22262B]/90 dark:to-[#23262B]"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 pt-7 pb-6 sm:pt-9 sm:pb-7">
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-800/25 bg-emerald-800/10 px-3.5 py-1 text-xs font-semibold text-emerald-900 shadow-xs backdrop-blur-xs dark:border-[#E0CEBA]/25 dark:bg-white/10 dark:text-[#E0CEBA]">
                <FileText className="h-3.5 w-3.5" />
                <span className="font-bengali">
                  {t("কুরআনিক গবেষণা ও প্রবন্ধমালা", "Quranic Reflections & Articles")}
                </span>
              </span>
              <h1 className="font-bengali text-3xl sm:text-4xl font-extrabold tracking-tight text-[var(--text-primary)]">
                {t("আর্টিকেল", "Articles")}
              </h1>
              <p className="font-bengali text-sm text-[var(--text-secondary)] max-w-2xl leading-relaxed">
                {t(
                  "পবিত্র কুরআনের গভীর আলোচনা, ভাষাতাত্ত্বিক বিশ্লেষণ ও আধুনিক তাদাব্বুর প্রবন্ধসমূহ।",
                  "Deep discussions on the Noble Quran, word-by-word insights, and contemporary reflections."
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setTopicsIndexOpen((v) => !v);
                  document
                    .getElementById("articles-category-strip")
                    ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                }}
                data-testid="articles-hero-topics-btn"
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold shadow-xs transition-colors cursor-pointer ${
                  topicsIndexOpen
                    ? "border-emerald-800 bg-emerald-800 text-white dark:border-[#E0CEBA] dark:bg-[#E0CEBA] dark:text-[#23262B]"
                    : "border-[#C4AA82]/75 bg-[var(--bg-surface)]/85 text-[var(--text-primary)] hover:border-emerald-700/50 dark:border-white/20 dark:bg-white/10 dark:text-[#E0CEBA]"
                }`}
              >
                <Layers className="h-3.5 w-3.5 text-emerald-700 dark:text-[#E0CEBA]" />
                <span className="font-bengali">{t("বিষয়ভিত্তিক প্রবন্ধ", "By Category")}</span>
              </button>

              <Link
                to="/author"
                data-testid="articles-hero-authors-btn"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#C4AA82]/75 bg-[var(--bg-surface)]/85 px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] shadow-xs hover:border-emerald-700/50 dark:border-white/20 dark:bg-white/10 dark:text-[#E0CEBA] transition-colors"
              >
                <User className="h-3.5 w-3.5" />
                <span className="font-bengali">
                  {user?.role === "author" || user?.role === "admin"
                    ? t("লেখক ও পোস্ট স্টুডিও", "Writers & Studio")
                    : t("লেখক ও গবেষকবৃন্দ", "Authors & Researchers")}
                </span>
              </Link>
            </div>
          </div>

          {/* Horizontal Divider + Category Pills Strip inside Hero Band */}
          <div
            id="articles-category-strip"
            className="border-t border-[var(--border-soft)]/80 pt-5 pb-6 space-y-3"
          >
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => updateCategoryFilter("all")}
                data-testid="article-category-pill-all"
                className={`font-bengali inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                  selectedCategory === "all"
                    ? "bg-emerald-900 text-white shadow-xs dark:bg-[#E0CEBA] dark:text-[#23262B]"
                    : "border border-[#362616]/25 bg-[#B8A186]/85 text-[var(--text-primary)] hover:bg-[#AD9579] dark:border-white/15 dark:bg-white/10 dark:text-[#E0CEBA] dark:hover:bg-white/15"
                }`}
              >
                <span>{t("সকল", "All")}</span>
                {totalArticlesCount > 0 && (
                  <span className="text-[11px] opacity-80">
                    ({localizeDigits(totalArticlesCount, lang)})
                  </span>
                )}
              </button>

              {categories.map((cat) => {
                const isSelected = selectedCategory === cat;
                const count = categoryCounts[cat];
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => updateCategoryFilter(isSelected ? "all" : cat)}
                    data-testid={`article-category-pill-${cat}`}
                    className={`font-bengali inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                      isSelected
                        ? "bg-emerald-900 text-white shadow-xs dark:bg-[#E0CEBA] dark:text-[#23262B]"
                        : "border border-[#362616]/25 bg-[#B8A186]/85 text-[var(--text-primary)] hover:bg-[#AD9579] dark:border-white/15 dark:bg-white/10 dark:text-[#E0CEBA] dark:hover:bg-white/15"
                    }`}
                  >
                    <span>{lang === "en" ? instantTranslateBnToEn(cat) : cat}</span>
                    {typeof count === "number" && (
                      <span className="text-[11px] opacity-75">
                        ({localizeDigits(count, lang)})
                      </span>
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setTopicsIndexOpen((v) => !v)}
                data-testid="articles-topics-index-btn"
                className={`font-bengali inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  topicsIndexOpen
                    ? "border-emerald-800 bg-emerald-800/15 text-emerald-900 dark:border-[#E0CEBA] dark:bg-white/15 dark:text-[#E0CEBA]"
                    : "border-[#362616]/30 bg-[#B8A186]/75 text-[var(--text-primary)] hover:border-emerald-800/60 dark:border-white/20 dark:bg-white/5 dark:text-[#E0CEBA]"
                }`}
              >
                <Layers className="h-3.5 w-3.5 text-emerald-700 dark:text-[#E0CEBA]" />
                <span>{t("বিষয়ভিত্তিক সূচী", "Topics Index")}</span>
                <FolderOpen className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" />
              </button>

              <div className="relative w-full sm:w-64 sm:ml-auto mt-1 sm:mt-0">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("প্রবন্ধ খুঁজুন...", "Search articles...")}
                  className="w-full rounded-full border border-[#362616]/25 bg-[var(--bg-surface)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[#1e2823]/75 dark:placeholder:text-[#E0CEBA]/65 focus:border-emerald-800 dark:border-white/20 dark:focus:border-[#E0CEBA] focus:outline-none"
                />
              </div>
            </div>

            {availableTags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-secondary)] mr-1">
                  <Hash className="h-3 w-3" />
                  {t("ট্যাগ:", "Tags:")}
                </span>
                {selectedTag !== "all" && (
                  <button
                    type="button"
                    onClick={() => updateTagFilter("all")}
                    className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    {t("সব ট্যাগ", "All Tags")} ×
                  </button>
                )}
                {availableTags.map((tg) => (
                  <button
                    key={tg}
                    type="button"
                    onClick={() => updateTagFilter(selectedTag === tg ? "all" : tg)}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium cursor-pointer transition-colors ${
                      selectedTag === tg
                        ? "bg-emerald-800 text-white dark:bg-[#E0CEBA] dark:text-[#23262B]"
                        : "border border-[var(--border-soft)] bg-[var(--bg-surface)]/80 text-[var(--text-secondary)] hover:border-emerald-600/40"
                    }`}
                  >
                    #{lang === "en" ? instantTranslateBnToEn(tg) : tg}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Main Content Container */}
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        {topicsIndexOpen && categories.length > 0 && (
          <div
            data-testid="articles-topics-index-panel"
            className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-5 shadow-xs space-y-3"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-2.5">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-emerald-700 dark:text-[#E0CEBA]" />
                <h2 className="font-bengali text-sm font-bold text-[var(--text-primary)]">
                  {t("বিষয়ভিত্তিক সূচী ও ক্যাটাগরি সমূহ", "Categories & Topics Directory")}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setTopicsIndexOpen(false)}
                className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                aria-label={t("বন্ধ করুন", "Close")}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {categories.map((cat) => {
                const count = categoryCounts[cat] ?? 0;
                const isSelected = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      updateCategoryFilter(cat);
                      setTopicsIndexOpen(false);
                    }}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                      isSelected
                        ? "border-emerald-700 bg-emerald-700/10 text-emerald-900 dark:border-[#E0CEBA] dark:bg-white/15 dark:text-[#E0CEBA]"
                        : "border-[var(--border-soft)] bg-[var(--bg-canvas)]/70 hover:border-emerald-700/40"
                    }`}
                  >
                    <span className="truncate font-bengali text-xs font-bold">
                      {lang === "en" ? instantTranslateBnToEn(cat) : cat}
                    </span>
                    <span className="shrink-0 rounded-full bg-emerald-700/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-white/10 dark:text-[#E0CEBA]">
                      {localizeDigits(count, lang)} {t("টি", "")}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {selectedAuthor && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-700/30 bg-emerald-700/10 px-3 py-1 font-semibold text-emerald-800 dark:border-[#E0CEBA]/30 dark:bg-white/10 dark:text-[#E0CEBA]">
              <User className="h-3.5 w-3.5" />
              <span>
                {t("লেখক:", "Author:")}{" "}
                {lang === "en" ? instantTranslateBnToEn(selectedAuthor) : selectedAuthor}
              </span>
              <button
                type="button"
                onClick={clearAuthorFilter}
                aria-label={t("ফিল্টার সরান", "Clear author filter")}
                className="ml-1 cursor-pointer hover:opacity-75"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          </div>
        )}

      {/* Articles Grid */}
      {loading ? (
        <div className="min-h-[75vh] grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-56 animate-pulse rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]"
            />
          ))}
        </div>
      ) : articles.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-12 text-center text-sm text-[var(--text-secondary)]">
          {t(
            "এই বিভাগে এখনো কোনো প্রকাশিত প্রবন্ধ নেই।",
            "No published articles found in this category yet."
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {articles.map((article) => {
            const safeCover = normalizePostImageSrc(article.cover_image);
            const hasVideo =
              Boolean(parseYouTubeUrl(article.video_url)) ||
              /class="article-video-box"/i.test(article.content);
            return (
              <Link
                key={article.id}
                to={`/articles/${article.slug}`}
                className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] backdrop-blur-sm transition-all hover:-translate-y-0.5 hover:border-emerald-600/50 dark:hover:border-white/40 hover:shadow-lg"
              >
                <div>
                  {safeCover && (
                    <div className="relative h-44 w-full overflow-hidden border-b border-[var(--border-soft)] bg-[var(--bg-subtle)]">
                      <img
                        src={safeCover}
                        alt={article.title_bn || article.title}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        loading="lazy"
                      />
                    </div>
                  )}
                  <div className="p-6 pb-0 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {parseArticleCategories(article.categories, article.category).map((cat) => (
                          <span
                            key={cat}
                            className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-semibold text-amber-800 dark:border dark:border-white/20 dark:bg-white/10 dark:text-[#E0CEBA]"
                          >
                            {lang === "en" ? instantTranslateBnToEn(cat) : cat}
                          </span>
                        ))}
                      </div>
                      <div className="flex items-center gap-2">
                        {hasVideo && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-200">
                            <PlaySquare className="h-3 w-3" />
                            <span>{t("ভিডিও", "Video")}</span>
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                          <Clock className="h-3.5 w-3.5" />
                          {localizeDigits(article.reading_time_minutes, lang)}{" "}
                          {t("মিনিট", "min read")}
                        </span>
                      </div>
                    </div>

                    {(() => {
                      const primaryTitle =
                        lang === "en"
                          ? instantTranslateBnToEn(article.title || article.title_bn)
                          : article.title_bn || article.title;
                      const altTitle = lang === "en" ? "" : article.title;
                      return (
                        <>
                          <h2 className="font-bengali text-xl font-bold text-[var(--text-primary)] group-hover:text-emerald-700 dark:group-hover:text-[#E0CEBA] transition-colors">
                            {primaryTitle}
                          </h2>
                          {altTitle && altTitle !== primaryTitle && (
                            <p className="text-xs font-medium text-[var(--text-secondary)]">
                              {altTitle}
                            </p>
                          )}
                        </>
                      );
                    })()}
                    <p className="font-bengali text-sm text-[var(--text-secondary)] leading-relaxed line-clamp-3">
                      {lang === "en" ? instantTranslateBnToEn(article.excerpt) : article.excerpt}
                    </p>
                    {article.tags && article.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {article.tags.slice(0, 3).map((tg) => (
                          <span
                            key={tg}
                            className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]"
                          >
                            #{lang === "en" ? instantTranslateBnToEn(tg) : tg}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="mx-6 mb-6 mt-5 flex items-center justify-between border-t border-[var(--border-soft)] pt-3 text-xs text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1">
                    <User className="h-3.5 w-3.5" />
                    {lang === "en"
                      ? instantTranslateBnToEn(article.author_name)
                      : article.author_name}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    {new Date(article.published_at || article.created_at).toLocaleDateString()}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
      </div>
    </div>
  );
}
