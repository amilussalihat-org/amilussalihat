import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Calendar, Clock, FileText, Search, User } from "lucide-react";
import type { Article } from "../../shared/types";
import { toBengaliDigits } from "../../shared/transliteration";
import { apiFetch } from "../lib/api";

export function ArticlesPage() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(true);
      const params = new URLSearchParams();
      if (selectedCategory !== "all") params.set("category", selectedCategory);
      if (query.trim()) params.set("q", query.trim());

      apiFetch<{ articles: Article[]; categories: string[] }>(
        `/api/articles?${params.toString()}`
      )
        .then((res) => {
          setArticles(res.articles);
          setCategories(res.categories);
        })
        .finally(() => setLoading(false));
    }, 180);

    return () => clearTimeout(timer);
  }, [selectedCategory, query]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 border-b border-[var(--border-soft)] pb-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-teal-300">
            <FileText className="h-4 w-4" />
            <span>আমিলুস সালিহাত ব্লগ ও প্রবন্ধ</span>
          </div>
          <h1 className="font-bengali text-3xl sm:text-4xl font-bold text-[var(--text-primary)]">
            কুরআনিক রিফ্লেকশন ও ইসলামী প্রবন্ধ
          </h1>
          <p className="font-bengali text-sm text-[var(--text-secondary)] max-w-2xl">
            তাফসীর ভাবনা, শব্দে শব্দে কুরআন শিক্ষার পদ্ধতি এবং দৈনন্দিন আমল বিষয়ে গবেষণামূলক লেখা।
          </p>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="প্রবন্ধ খুঁজুন..."
            className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] py-2 pl-9 pr-3 text-sm text-[var(--text-primary)] focus:border-emerald-600 focus:outline-none"
          />
        </div>
      </div>

      {/* Category Filters */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSelectedCategory("all")}
          className={`rounded-full px-4 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
            selectedCategory === "all"
              ? "border-emerald-700 bg-emerald-700 text-white dark:border-teal-400 dark:bg-teal-500 dark:text-slate-950"
              : "border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
          }`}
        >
          সকল বিষয় (All)
        </button>
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
              selectedCategory === cat
                ? "border-emerald-700 bg-emerald-700 text-white dark:border-teal-400 dark:bg-teal-500 dark:text-slate-950"
                : "border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Articles Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-56 animate-pulse rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]"
            />
          ))}
        </div>
      ) : articles.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-12 text-center text-sm text-[var(--text-secondary)]">
          এই বিভাগে এখনো কোনো প্রকাশিত প্রবন্ধ নেই।
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {articles.map((article) => (
            <Link
              key={article.id}
              to={`/articles/${article.slug}`}
              className="group flex flex-col justify-between rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 transition-all hover:-translate-y-0.5 hover:border-emerald-600/50 hover:shadow-md"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-semibold text-amber-800 dark:text-amber-300">
                    {article.category}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                    <Clock className="h-3.5 w-3.5" />
                    {toBengaliDigits(article.reading_time_minutes)} মিনিট
                  </span>
                </div>

                <h2 className="font-bengali text-xl font-bold text-[var(--text-primary)] group-hover:text-emerald-700 dark:group-hover:text-teal-300 transition-colors">
                  {article.title_bn || article.title}
                </h2>
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  {article.title}
                </p>
                <p className="font-bengali text-sm text-[var(--text-secondary)] leading-relaxed line-clamp-3">
                  {article.excerpt}
                </p>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-[var(--border-soft)] pt-3 text-xs text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1">
                  <User className="h-3.5 w-3.5" />
                  {article.author_name}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" />
                  {new Date(article.published_at || article.created_at).toLocaleDateString()}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
