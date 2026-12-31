import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  Copy,
  Edit3,
  Mail,
  MessageSquare,
  RefreshCw,
  Send,
  Share2,
  ShieldCheck,
  Trash2,
  User,
} from "lucide-react";
import type { Article, ArticleComment, CommentMathChallenge } from "../../shared/types";
import { normalizePostImageSrc, parseYouTubeUrl } from "../../shared/post-html";
import { parseArticleCategories } from "../../shared/site-settings";
import { MarkdownRenderer } from "../components/MarkdownRenderer";
import { YouTubeVideoBox } from "../components/YouTubeVideoBox";
import { FacebookIcon, TelegramIcon, WhatsAppIcon } from "../components/SocialIcons";
import { useApp, usePageCopy } from "../context/AppContext";
import { apiFetch } from "../lib/api";
import {
  instantTranslateBnToEnCached as instantTranslateBnToEn,
  localizeDigits,
  useTranslationVersion,
} from "../lib/translate-runtime";

export function ArticleDetailPage() {
  useTranslationVersion();
  const { slug } = useParams();
  const { user, lang } = useApp();
  const t = usePageCopy("articles");
  const [article, setArticle] = useState<Article | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Visitor Comments + Math Anti-Spam Challenge
  const [comments, setComments] = useState<ArticleComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [challenge, setChallenge] = useState<CommentMathChallenge | null>(null);
  const [authorName, setAuthorName] = useState("");
  const [authorEmail, setAuthorEmail] = useState("");
  const [commentBody, setCommentBody] = useState("");
  const [mathAnswer, setMathAnswer] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [commentStatus, setCommentStatus] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (user?.full_name && !authorName) {
      setAuthorName(user.full_name);
    }
    if (user?.email && !authorEmail) {
      setAuthorEmail(user.email);
    }
  }, [user, authorName, authorEmail]);

  const loadCommentsAndChallenge = useCallback(async (articleSlug: string) => {
    setCommentsLoading(true);
    try {
      const res = await apiFetch<{
        comments: ArticleComment[];
        challenge: CommentMathChallenge;
      }>(`/api/articles/${encodeURIComponent(articleSlug)}/comments`);
      setComments(res.comments);
      setChallenge(res.challenge);
    } catch {
      try {
        const chRes = await apiFetch<{ challenge: CommentMathChallenge }>("/api/comments/challenge");
        setChallenge(chRes.challenge);
      } catch {
        // Ignore secondary failure
      }
    } finally {
      setCommentsLoading(false);
    }
  }, []);

  const refreshChallenge = async () => {
    try {
      const res = await apiFetch<{ challenge: CommentMathChallenge }>("/api/comments/challenge");
      setChallenge(res.challenge);
      setMathAnswer("");
    } catch {
      // Ignore network hiccup
    }
  };

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    setError(null);
    apiFetch<{ article: Article }>(`/api/articles/${encodeURIComponent(slug)}`)
      .then((res) => {
        setArticle(res.article);
        void loadCommentsAndChallenge(slug);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Article not found."))
      .finally(() => setLoading(false));
  }, [slug, loadCommentsAndChallenge]);

  async function handleSubmitComment(e: FormEvent) {
    e.preventDefault();
    if (!slug || !challenge) return;

    if (authorName.trim().length < 2) {
      setCommentStatus({
        type: "error",
        text: t("অনুগ্রহ করে আপনার নাম লিখুন (কমপক্ষে ২ অক্ষর)।", "Please enter your name (min 2 chars)."),
      });
      return;
    }
    if (commentBody.trim().length < 3) {
      setCommentStatus({
        type: "error",
        text: t("মন্তব্য কমপক্ষে ৩ অক্ষরের হতে হবে।", "Comment must be at least 3 characters."),
      });
      return;
    }
    if (!mathAnswer.trim()) {
      setCommentStatus({
        type: "error",
        text: t("স্প্যাম যাচাইয়ের জন্য যোগফলটি লিখুন।", "Please solve the verification sum."),
      });
      return;
    }

    setCommentSubmitting(true);
    setCommentStatus(null);
    try {
      const res = await fetch(`/api/articles/${encodeURIComponent(slug)}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        body: JSON.stringify({
          author_name: authorName.trim(),
          author_email: authorEmail.trim(),
          body: commentBody.trim(),
          challenge_token: challenge.token,
          challenge_answer: mathAnswer.trim(),
          website: honeypot,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        comment?: ArticleComment;
        challenge?: CommentMathChallenge;
        error?: string;
      };
      if (data.challenge) {
        setChallenge(data.challenge);
      }
      if (!res.ok || !data.comment) {
        setMathAnswer("");
        setCommentStatus({
          type: "error",
          text:
            data.error ??
            t("মন্তব্য জমা দেয়া যায়নি। আবার চেষ্টা করুন।", "Could not post comment."),
        });
        return;
      }

      setComments((prev) => [data.comment!, ...prev]);
      setCommentBody("");
      setMathAnswer("");
      setCommentStatus({
        type: "success",
        text: t("আপনার মন্তব্য সফলভাবে প্রকাশিত হয়েছে!", "Your comment has been published!"),
      });
    } catch {
      setCommentStatus({
        type: "error",
        text: t("নেটওয়ার্ক ত্রুটি — অনুগ্রহ করে আবার চেষ্টা করুন।", "Network error while posting."),
      });
      void refreshChallenge();
    } finally {
      setCommentSubmitting(false);
    }
  }

  async function handleDeleteComment(commentId: number) {
    if (!window.confirm(t("এই মন্তব্যটি স্থায়ীভাবে মুছে ফেলতে চান?", "Delete this comment permanently?"))) {
      return;
    }
    try {
      await apiFetch(`/api/admin/comments/${commentId}`, { method: "DELETE" });
      setComments((prev) => prev.filter((item) => item.id !== commentId));
    } catch (err) {
      setCommentStatus({
        type: "error",
        text: err instanceof Error ? err.message : t("মন্তব্য মুছতে ব্যর্থ।", "Delete failed."),
      });
    }
  }

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-5xl px-0 py-3 sm:px-6 sm:py-8 space-y-4 sm:space-y-5 min-h-[85vh]">
        <div className="mx-3 sm:mx-0 h-5 w-40 animate-pulse rounded-lg bg-[var(--bg-surface)]" />
        <div className="space-y-3 border-b border-[var(--border-soft)] px-3 pb-5 sm:px-0 sm:pb-6">
          <div className="h-6 w-32 animate-pulse rounded-full bg-[var(--bg-surface)]" />
          <div className="h-10 w-3/4 animate-pulse rounded-xl bg-[var(--bg-surface)]" />
          <div className="h-4 w-56 animate-pulse rounded-lg bg-[var(--bg-surface)]" />
        </div>
        <div className="min-h-[420px] animate-pulse rounded-none border-y border-x-0 sm:rounded-3xl sm:border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
      </div>
    );
  }

  if (error || !article) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center space-y-4">
        <h1 className="font-bengali text-2xl font-bold">
          {t("প্রবন্ধটি পাওয়া যায়নি", "Article Not Found")}
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">{error}</p>
        <Link
          to="/articles"
          className="btn-logo inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{t("প্রবন্ধ তালিকায় ফিরুন", "Back to Articles")}</span>
        </Link>
      </div>
    );
  }

  return (
    <article className="mx-auto w-full max-w-5xl px-0 py-3 sm:px-6 sm:py-8 space-y-4 sm:space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3 px-3 sm:px-0">
        <Link
          to="/articles"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 hover:underline dark:text-[#E0CEBA]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{t("সকল প্রবন্ধে ফিরুন", "Back to All Articles")}</span>
        </Link>

        {(user?.role === "admin" ||
          (user?.role === "author" &&
            article.author_member_id !== undefined &&
            article.author_member_id !== null &&
            Number(article.author_member_id) === Number(user.id))) && (
          <Link
            to={
              user.role === "admin"
                ? `/admin?tab=articles&articleId=${article.id}`
                : `/author?articleId=${article.id}`
            }
            className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs"
          >
            <Edit3 className="h-3.5 w-3.5" />
            <span>{t("প্রবন্ধ সম্পাদনা", "Edit Article")}</span>
          </Link>
        )}
      </div>

      <header className="space-y-3.5 sm:space-y-4 border-b border-[var(--border-soft)] px-3 pb-5 sm:px-0 sm:pb-6">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {parseArticleCategories(article.categories, article.category).map((cat) => (
            <Link
              key={cat}
              to={`/articles?category=${encodeURIComponent(cat)}`}
              className="rounded-full bg-amber-500/15 px-3 py-1 font-semibold text-amber-800 hover:opacity-85 dark:border dark:border-white/20 dark:bg-white/10 dark:text-[#E0CEBA]"
            >
              {lang === "en" ? instantTranslateBnToEn(cat) : cat}
            </Link>
          ))}
          {article.tags?.map((tg) => (
            <Link
              key={tg}
              to={`/articles?tag=${encodeURIComponent(tg)}`}
              className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-emerald-600/50 hover:text-emerald-700 dark:hover:text-[#E0CEBA]"
            >
              #{lang === "en" ? instantTranslateBnToEn(tg) : tg}
            </Link>
          ))}
          {article.is_published === 0 && (
            <span className="rounded-full bg-rose-500/15 px-3 py-1 font-semibold text-rose-700 dark:border dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]">
              {t("অপ্রকাশিত খসড়া", "Unpublished Draft")}
            </span>
          )}
        </div>

        {(() => {
          const primaryTitle =
            lang === "en"
              ? instantTranslateBnToEn(article.title || article.title_bn)
              : article.title_bn || article.title;
          const altTitle = lang === "en" ? "" : article.title;
          return (
            <>
              <h1 className="font-bengali text-2xl sm:text-3xl lg:text-4xl font-bold leading-snug text-[var(--text-primary)] break-words">
                {primaryTitle}
              </h1>
              {altTitle && altTitle !== primaryTitle && (
                <p
                  className={
                    lang === "en"
                      ? "text-sm font-bengali text-[var(--text-secondary)]"
                      : "text-base font-medium text-[var(--text-secondary)]"
                  }
                >
                  {altTitle}
                </p>
              )}
            </>
          );
        })()}

        <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <User className="h-4 w-4" />
            {lang === "en" ? instantTranslateBnToEn(article.author_name) : article.author_name}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="h-4 w-4" />
            {new Date(article.published_at || article.created_at).toLocaleDateString()}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-4 w-4" />
            {localizeDigits(article.reading_time_minutes, lang)}{" "}
            {t("মিনিট পাঠ", "min read")}
          </span>
        </div>
      </header>

      {(() => {
        const safeCover = normalizePostImageSrc(article.cover_image);
        const featuredYt = parseYouTubeUrl(article.video_url);
        return (
          <>
            {safeCover && (
              <div className="overflow-hidden rounded-none border-y border-x-0 sm:rounded-3xl sm:border border-[var(--border-soft)] bg-[var(--bg-surface)] shadow-sm">
                <img
                  src={safeCover}
                  alt={
                    lang === "en"
                      ? instantTranslateBnToEn(article.title || article.title_bn)
                      : article.title_bn || article.title
                  }
                  data-testid="article-cover-image"
                  className="max-h-[480px] w-full object-cover"
                />
              </div>
            )}

            <div className="min-w-0 rounded-none border-y border-x-0 sm:rounded-3xl sm:border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 py-4 sm:p-8 lg:p-10 shadow-sm space-y-5">
              {featuredYt && (
                <YouTubeVideoBox
                  urlOrId={featuredYt.watchUrl}
                  caption={
                    lang === "en"
                      ? instantTranslateBnToEn(article.title || article.title_bn)
                      : article.title_bn || article.title
                  }
                />
              )}
              <MarkdownRenderer content={article.content} />
            </div>
          </>
        );
      })()}

      {/* Post-End Social Share Bar */}
      {(() => {
        const shareUrl =
          typeof window !== "undefined" && window.location?.href
            ? window.location.href
            : `https://www.amilussalihat.org/articles/${article.slug}`;
        const shareTitle =
          lang === "en"
            ? instantTranslateBnToEn(article.title_bn || article.title)
            : article.title_bn || article.title;
        const encodedUrl = encodeURIComponent(shareUrl);
        const encodedTitle = encodeURIComponent(shareTitle);
        const encodedTextWithUrl = encodeURIComponent(`${shareTitle} — ${shareUrl}`);

        const handleCopyShareLink = async () => {
          try {
            if (navigator.clipboard?.writeText) {
              await navigator.clipboard.writeText(shareUrl);
            }
            setCopiedLink(true);
            window.setTimeout(() => setCopiedLink(false), 2200);
          } catch {
            // Fallback silently when clipboard API is restricted
          }
        };

        const btnClass =
          "inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] transition-all hover:-translate-y-0.5 hover:border-emerald-600/50 hover:text-emerald-700 dark:hover:border-[#E0CEBA]/60 dark:hover:text-[#E0CEBA]";

        return (
          <section
            aria-label={t("প্রবন্ধটি শেয়ার করুন", "Share this article")}
            data-testid="article-share-section"
            className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 rounded-none border-y border-x-0 sm:rounded-2xl sm:border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-3.5 sm:px-5 sm:py-4 shadow-sm"
          >
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-700/10 text-emerald-800 dark:bg-white/10 dark:text-[#E0CEBA]">
                <Share2 className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-bengali text-sm font-semibold text-[var(--text-primary)]">
                  {t("প্রবন্ধটি শেয়ার করুন", "Share this article")}
                </h2>
                <p className="font-bengali text-xs text-[var(--text-secondary)]">
                  {t("বন্ধু ও পরিবারের মাঝে কল্যাণের বার্তা ছড়িয়ে দিন", "Spread beneficial knowledge with others")}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("ফেসবুকে শেয়ার করুন", "Share on Facebook")}
                title="Facebook"
                data-testid="article-share-facebook"
                className={btnClass}
              >
                <FacebookIcon />
              </a>
              <a
                href={`https://wa.me/?text=${encodedTextWithUrl}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("হোয়াটসঅ্যাপে শেয়ার করুন", "Share on WhatsApp")}
                title="WhatsApp"
                data-testid="article-share-whatsapp"
                className={btnClass}
              >
                <WhatsAppIcon />
              </a>
              <a
                href={`https://t.me/share/url?url=${encodedUrl}&text=${encodedTitle}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("টেলিগ্রামে শেয়ার করুন", "Share on Telegram")}
                title="Telegram"
                data-testid="article-share-telegram"
                className={btnClass}
              >
                <TelegramIcon />
              </a>
              <a
                href={`mailto:?subject=${encodedTitle}&body=${encodeURIComponent(`${shareTitle}\n\n${shareUrl}`)}`}
                aria-label={t("ইমেইলে শেয়ার করুন", "Share via Email")}
                title="Email"
                data-testid="article-share-email"
                className={btnClass}
              >
                <Mail className="h-4 w-4" />
              </a>
              <button
                type="button"
                onClick={handleCopyShareLink}
                aria-label={t("লিংক কপি করুন", "Copy link")}
                title={copiedLink ? t("কপি হয়েছে!", "Copied!") : t("লিংক কপি করুন", "Copy link")}
                data-testid="article-share-copy"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 text-xs font-medium text-[var(--text-secondary)] transition-all hover:-translate-y-0.5 hover:border-emerald-600/50 hover:text-emerald-700 dark:hover:border-[#E0CEBA]/60 dark:hover:text-[#E0CEBA] cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-[#E0CEBA]" />
                    <span className="font-bengali">{t("কপি হয়েছে", "Copied")}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span className="font-bengali">{t("লিংক কপি", "Copy Link")}</span>
                  </>
                )}
              </button>
            </div>
          </section>
        );
      })()}

      {/* Visitor Comments & Anti-Spam Math Verification */}
      <section
        aria-label={t("পাঠক মন্তব্য", "Visitor Comments")}
        data-testid="article-comments-section"
        className="rounded-none border-y border-x-0 sm:rounded-3xl sm:border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 py-4 sm:p-8 shadow-sm space-y-5 sm:space-y-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-soft)] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-700/10 text-emerald-800 dark:bg-white/10 dark:text-[#E0CEBA]">
              <MessageSquare className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="font-bengali text-lg font-bold text-[var(--text-primary)]">
                {t("পাঠক মন্তব্য ও মতামত", "Reader Comments & Discussion")}
              </h2>
              <p className="font-bengali text-xs text-[var(--text-secondary)]">
                {t(
                  "আপনার গঠনমূলক মতামত, প্রশ্ন বা উপলব্ধি শেয়ার করুন",
                  "Share your reflections, questions, or feedback on this post"
                )}
              </p>
            </div>
          </div>

          <span className="rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-xs font-semibold text-emerald-800 dark:border dark:border-white/20 dark:text-[#E0CEBA]">
            {localizeDigits(comments.length, lang)} {t("টি মন্তব্য", comments.length === 1 ? "Comment" : "Comments")}
          </span>
        </div>

        {/* Comment Form */}
        <form
          onSubmit={handleSubmitComment}
          toolname="post_article_comment"
          tooldescription="Submit a reader comment or reflection on this Islamic article after solving the anti-spam addition question."
          className="space-y-4 rounded-xl sm:rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/70 p-2.5 sm:p-5"
        >
          {/* Honeypot field hidden from human visitors */}
          <input
            type="text"
            name="website"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            toolparamdescription="Leave blank; spam trap field."
            className="hidden"
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="comment-author-name"
                className="font-bengali block text-xs font-semibold mb-1 text-[var(--text-primary)]"
              >
                {t("আপনার নাম *", "Your Name *")}
              </label>
              <input
                id="comment-author-name"
                name="author_name"
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                placeholder={t("যেমন: আব্দুর রহমান", "e.g. Abdur Rahman")}
                toolparamdescription="Commenter display name (minimum 2 characters)."
                data-testid="comment-name-input"
                className="font-bengali w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-emerald-600 dark:focus:border-white/50 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="comment-author-email"
                className="font-bengali block text-xs font-semibold mb-1 text-[var(--text-primary)]"
              >
                {t("ইমেইল (ঐচ্ছিক — গোপন থাকবে)", "Email (Optional — Kept Private)")}
              </label>
              <input
                id="comment-author-email"
                name="author_email"
                type="email"
                value={authorEmail}
                onChange={(e) => setAuthorEmail(e.target.value)}
                placeholder="name@example.com"
                toolparamdescription="Optional private email address of the commenter."
                data-testid="comment-email-input"
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-emerald-600 dark:focus:border-white/50 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="comment-body"
              className="font-bengali block text-xs font-semibold mb-1 text-[var(--text-primary)]"
            >
              {t("আপনার মন্তব্য *", "Your Comment *")}
            </label>
            <textarea
              id="comment-body"
              name="body"
              rows={3}
              required
              minLength={3}
              maxLength={2000}
              value={commentBody}
              onChange={(e) => setCommentBody(e.target.value)}
              placeholder={t(
                "পোস্টটি সম্পর্কে আপনার মতামত বা প্রশ্ন লিখুন...",
                "Write your comment or reflection about this article..."
              )}
              toolparamdescription="The reader's comment or reflection message (minimum 3 characters)."
              data-testid="comment-body-input"
              className="font-bengali w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-emerald-600 dark:focus:border-white/50 focus:outline-none"
            />
          </div>

          {/* Spam Protection: Simple 1..9 Addition Challenge */}
          <div
            data-testid="comment-math-box"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 px-3.5 py-2.5 dark:border-white/20 dark:bg-white/5"
          >
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-bengali inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-[#E0CEBA]">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>{t("স্প্যাম যাচাই (যোগফল লিখুন) *", "Spam Check (Add the numbers) *")}</span>
              </span>

              {challenge ? (
                <div className="flex items-center gap-2">
                  <span
                    data-testid="comment-math-question"
                    className="inline-flex items-center rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-1 font-mono text-sm font-bold text-[var(--text-primary)]"
                  >
                    {localizeDigits(challenge.a, lang)} + {localizeDigits(challenge.b, lang)} =
                  </span>
                  <input
                    name="challenge_answer"
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={3}
                    value={mathAnswer}
                    onChange={(e) => setMathAnswer(e.target.value)}
                    placeholder={t("উত্তর", "Sum")}
                    aria-label={t("দুটি সংখ্যার যোগফল", "Sum of the two numbers")}
                    toolparamdescription="Numeric sum answering the displayed two-number addition spam check."
                    data-testid="comment-math-input"
                    className="w-20 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 py-1 text-center font-mono text-sm font-bold text-[var(--text-primary)] focus:border-emerald-600 dark:focus:border-white/50 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void refreshChallenge()}
                    title={t("নতুন যোগফল আনুন", "New numbers")}
                    aria-label={t("নতুন যোগফল আনুন", "New math challenge")}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <span className="text-xs text-[var(--text-secondary)]">
                  {t("যাচাই লোড হচ্ছে...", "Loading verification...")}
                </span>
              )}
            </div>

            <button
              type="submit"
              disabled={commentSubmitting || !challenge}
              data-testid="comment-submit-btn"
              className="btn-logo inline-flex w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-55 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              <span>
                {commentSubmitting
                  ? t("জমা হচ্ছে...", "Posting...")
                  : t("মন্তব্য প্রকাশ করুন", "Post Comment")}
              </span>
            </button>
          </div>

          {commentStatus && (
            <div
              role="status"
              data-testid="comment-status"
              className={`rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                commentStatus.type === "error"
                  ? "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-200"
                  : "border-emerald-700/25 bg-emerald-700/10 text-emerald-800 dark:border-white/25 dark:bg-white/10 dark:text-[#E0CEBA]"
              }`}
            >
              {commentStatus.type === "error" ? "⚠ " : "✓ "}
              {commentStatus.text}
            </div>
          )}
        </form>

        {/* Comments List */}
        {commentsLoading ? (
          <div className="space-y-3">
            <div className="h-20 animate-pulse rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/50" />
            <div className="h-20 animate-pulse rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/50" />
          </div>
        ) : comments.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-soft)] py-8 text-center text-sm text-[var(--text-secondary)] font-bengali">
            {t(
              "এখনো কোনো মন্তব্য নেই। প্রথম মন্তব্যটি আপনিই করুন!",
              "No comments yet. Be the first reader to share a reflection!"
            )}
          </div>
        ) : (
          <div className="space-y-3" data-testid="comments-list">
            {comments.map((c) => {
              const displayName =
                lang === "en" ? instantTranslateBnToEn(c.author_name) : c.author_name;
              const displayBody =
                lang === "en" ? instantTranslateBnToEn(c.body) : c.body;
              return (
              <div
                key={c.id}
                className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/60 p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-700/15 text-xs font-bold text-emerald-900 dark:bg-white/15 dark:text-[#E0CEBA]">
                      {displayName.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bengali text-sm font-bold text-[var(--text-primary)] truncate">
                        {displayName}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {formatCommentTimestamp(c.created_at)}
                      </div>
                    </div>
                  </div>

                  {user?.role === "admin" && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteComment(c.id)}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-500/10 dark:text-rose-200 dark:hover:bg-white/10 cursor-pointer"
                      aria-label={t("মন্তব্য মুছুন", "Delete comment")}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{t("মুছুন", "Delete")}</span>
                    </button>
                  )}
                </div>
                <p className="font-bengali text-sm leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap break-words">
                  {displayBody}
                </p>
              </div>
              );
            })}
          </div>
        )}
      </section>
    </article>
  );
}

function formatCommentTimestamp(raw: string): string {
  const iso = raw.includes("T") ? raw : `${raw.replace(" ", "T")}Z`;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? raw : parsed.toLocaleString();
}
