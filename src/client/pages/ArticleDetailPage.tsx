import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Calendar, Clock, Edit3, User } from "lucide-react";
import type { Article } from "../../shared/types";
import { toBengaliDigits } from "../../shared/transliteration";
import { MarkdownRenderer } from "../components/MarkdownRenderer";
import { useApp } from "../context/AppContext";
import { apiFetch } from "../lib/api";

export function ArticleDetailPage() {
  const { slug } = useParams();
  const { user } = useApp();
  const [article, setArticle] = useState<Article | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    apiFetch<{ article: Article }>(`/api/articles/${encodeURIComponent(slug)}`)
      .then((res) => setArticle(res.article))
      .catch((err) => setError(err instanceof Error ? err.message : "Article not found."))
      .finally(() => setLoading(false));
  }, [slug]);

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="h-80 animate-pulse rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
      </div>
    );
  }

  if (error || !article) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center space-y-4">
        <h1 className="font-bengali text-2xl font-bold">প্রবন্ধটি পাওয়া যায়নি</h1>
        <p className="text-sm text-[var(--text-secondary)]">{error}</p>
        <Link
          to="/articles"
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>প্রবন্ধ তালিকায় ফিরুন</span>
        </Link>
      </div>
    );
  }

  return (
    <article className="mx-auto max-w-3xl px-4 py-10 sm:px-6 space-y-8">
      <div className="flex items-center justify-between gap-4">
        <Link
          to="/articles"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 hover:underline dark:text-teal-300"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>সকল প্রবন্ধে ফিরুন</span>
        </Link>

        {user?.role === "admin" && (
          <Link
            to={`/admin?tab=articles&articleId=${article.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600/30 bg-emerald-700/10 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-teal-300"
          >
            <Edit3 className="h-3.5 w-3.5" />
            <span>Edit Article</span>
          </Link>
        )}
      </div>

      <header className="space-y-4 border-b border-[var(--border-soft)] pb-6">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-amber-500/15 px-3 py-1 font-semibold text-amber-800 dark:text-amber-300">
            {article.category}
          </span>
          {article.is_published === 0 && (
            <span className="rounded-full bg-rose-500/15 px-3 py-1 font-semibold text-rose-700 dark:text-rose-300">
              Unpublished Draft
            </span>
          )}
        </div>

        <h1 className="font-bengali text-3xl sm:text-4xl font-bold leading-snug text-[var(--text-primary)]">
          {article.title_bn || article.title}
        </h1>
        {article.title_bn && (
          <p className="text-base font-medium text-[var(--text-secondary)]">{article.title}</p>
        )}

        <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <User className="h-4 w-4" />
            {article.author_name}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="h-4 w-4" />
            {new Date(article.published_at || article.created_at).toLocaleDateString()}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-4 w-4" />
            {toBengaliDigits(article.reading_time_minutes)} মিনিট পাঠ ({article.reading_time_minutes}{" "}
            min read)
          </span>
        </div>
      </header>

      <div className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 sm:p-10 shadow-sm">
        <MarkdownRenderer content={article.content} />
      </div>
    </article>
  );
}
