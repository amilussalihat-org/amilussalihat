import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, BookOpen, EyeOff, Pencil } from "lucide-react";
import type { CustomPage } from "../../shared/types";
import { stripHtmlToText } from "../../shared/post-html";
import { MarkdownRenderer } from "../components/MarkdownRenderer";
import { useApp } from "../context/AppContext";
import { apiFetch } from "../lib/api";
import { instantTranslateBnToEnCached } from "../lib/translate-runtime";

export function CustomPageView() {
  const { slug } = useParams<{ slug: string }>();
  const { lang, t, user } = useApp();
  const [page, setPage] = useState<CustomPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    const cleanSlug = (slug || "").trim().toLowerCase();
    if (!cleanSlug) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setNotFound(false);

    apiFetch<{ page: CustomPage }>(`/api/pages/${encodeURIComponent(cleanSlug)}`)
      .then((res) => {
        if (!cancelled) {
          setPage(res.page ?? null);
          setNotFound(!res.page);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPage(null);
          setNotFound(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [slug, user?.id]);

  const resolvedTitle = page
    ? lang === "en"
      ? page.title_en.trim() || instantTranslateBnToEnCached(page.title_bn) || page.title_bn
      : page.title_bn.trim() || page.title_en
    : "";

  const resolvedBody = page
    ? lang === "en"
      ? stripHtmlToText(page.content_en).length > 0
        ? page.content_en
        : page.content_bn
      : stripHtmlToText(page.content_bn).length > 0
      ? page.content_bn
      : page.content_en
    : "";

  const resolvedDescription = page
    ? lang === "en"
      ? page.meta_description_en.trim() ||
        instantTranslateBnToEnCached(page.meta_description_bn) ||
        page.meta_description_bn
      : page.meta_description_bn.trim() || page.meta_description_en
    : "";

  useEffect(() => {
    if (!resolvedTitle || typeof document === "undefined") return;
    const prevTitle = document.title;
    document.title = `${resolvedTitle} | আমিলুস সালিহাত`;

    const metaDescEl = document.querySelector('meta[name="description"]');
    const prevMeta = metaDescEl?.getAttribute("content") ?? null;
    if (metaDescEl && resolvedDescription) {
      metaDescEl.setAttribute("content", resolvedDescription);
    }

    return () => {
      document.title = prevTitle;
      if (metaDescEl && prevMeta !== null) {
        metaDescEl.setAttribute("content", prevMeta);
      }
    };
  }, [resolvedDescription, resolvedTitle]);

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-3 py-8 sm:px-6 lg:px-8">
        <div className="h-72 animate-pulse rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)]" />
      </div>
    );
  }

  if (notFound || !page) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center space-y-5">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] text-emerald-700 dark:text-[#E0CEBA]">
          <BookOpen className="h-7 w-7" />
        </div>
        <div className="space-y-2">
          <h1 className="font-bengali text-2xl font-bold text-[var(--text-primary)]">
            {t("পেইজটি পাওয়া যায়নি", "Page Not Found")}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            {t(
              "আপনি যে পেইজটি খুঁজছেন তা সরানো হয়েছে অথবা এখনো প্রকাশিত হয়নি।",
              "The page you are looking for may have been moved or is not published yet."
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/"
            className="btn-logo inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t("হোম পেইজে ফিরুন", "Back to Home")}</span>
          </Link>
          <Link
            to="/quran"
            className="btn-logo-outline inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
          >
            <BookOpen className="h-4 w-4" />
            <span>{t("কুরআন অধ্যয়ন", "Study Al-Quran")}</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <article
      className="mx-auto max-w-4xl px-2.5 py-6 sm:px-6 sm:py-10 lg:px-8 space-y-5"
      data-testid="custom-page-view"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:underline dark:text-[#E0CEBA]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{t("হোম", "Home")}</span>
        </Link>

        {user?.role === "admin" && (
          <Link
            to="/admin?tab=pages"
            className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold"
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>{t("পেইজ সম্পাদনা", "Edit Page")}</span>
          </Link>
        )}
      </div>

      {Number(page.is_published) !== 1 && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-200">
          <EyeOff className="h-4 w-4 shrink-0" />
          <span>
            {t(
              "এটি একটি খসড়া (Draft) পেইজ — শুধুমাত্র অ্যাডমিন দেখতে পাচ্ছেন।",
              "Draft Preview — visible only to Administrators."
            )}
          </span>
        </div>
      )}

      <div className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-4 py-6 sm:px-8 sm:py-8 shadow-sm space-y-5">
        <header className="space-y-2 border-b border-[var(--border-soft)] pb-4">
          <h1 className="font-bengali text-2xl sm:text-3xl font-extrabold leading-tight text-[var(--text-primary)]">
            {resolvedTitle}
          </h1>
          {resolvedDescription && (
            <p className="font-bengali text-sm leading-relaxed text-[var(--text-secondary)]">
              {resolvedDescription}
            </p>
          )}
        </header>

        <div className="custom-page-body">
          <MarkdownRenderer content={resolvedBody} />
        </div>
      </div>
    </article>
  );
}
