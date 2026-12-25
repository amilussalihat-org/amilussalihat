import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, MapPin, Users } from "lucide-react";
import type { SocialActivity } from "../../shared/types";
import { useApp, usePageCopy } from "../context/AppContext";
import { instantTranslateBnToEnCached, localizeDigits } from "../lib/translate-runtime";
import { getPillarLabel, toQuranVersePath } from "../lib/format";

export function ActivityCard({
  activity,
  expandable = false,
}: {
  activity: SocialActivity;
  expandable?: boolean;
}) {
  const { lang } = useApp();
  const t = usePageCopy("activities");
  const [expanded, setExpanded] = useState(false);

  const title =
    lang === "en"
      ? instantTranslateBnToEnCached(activity.title_en || activity.title_bn)
      : activity.title_bn;
  const summary = lang === "en" ? instantTranslateBnToEnCached(activity.summary_bn) : activity.summary_bn;
  const quranVerse =
    lang === "en" ? instantTranslateBnToEnCached(activity.quran_verse_bn) : activity.quran_verse_bn;
  const details =
    lang === "en" ? instantTranslateBnToEnCached(activity.details_bn) : activity.details_bn;
  const location =
    lang === "en" ? instantTranslateBnToEnCached(activity.location_bn) : activity.location_bn;

  return (
    <article className="flex flex-col justify-between rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-5 sm:p-6 transition-all hover:-translate-y-0.5 hover:border-emerald-600/50 dark:hover:border-white/40 hover:shadow-lg">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="rounded-full bg-emerald-700/10 px-2.5 py-0.5 font-semibold text-emerald-800 dark:border dark:border-white/20 dark:bg-white/10 dark:text-[#E0CEBA]">
            {getPillarLabel(activity.pillar, lang)}
          </span>
          <Link
            to={toQuranVersePath(activity.quran_ref)}
            className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 font-semibold text-amber-800 hover:underline dark:border dark:border-white/20 dark:bg-white/10 dark:text-[#E0CEBA]"
            title={t("কুরআনে দলীল দেখুন", "View reference in Quran")}
          >
            <BookOpen className="h-3 w-3" />
            <span>
              {t("আয়াত", "Ayah")} {localizeDigits(activity.quran_ref, lang)}
            </span>
          </Link>
        </div>

        <h3 className="font-bengali text-lg font-bold text-[var(--text-primary)] leading-snug">
          {title}
        </h3>
        <p className="font-bengali text-sm text-[var(--text-secondary)] leading-relaxed">
          {summary}
        </p>

        {quranVerse && (
          <blockquote className="rounded-xl border-l-2 border-amber-500 dark:border-[#E0CEBA]/60 bg-[var(--bg-subtle)]/65 px-3 py-2 text-xs font-bengali italic text-[var(--text-secondary)]">
            {lang === "en" ? `"${quranVerse}"` : `“${quranVerse}”`}
          </blockquote>
        )}

        {expandable && expanded && details && (
          <p className="font-bengali text-xs leading-relaxed text-[var(--text-secondary)] pt-1 border-t border-[var(--border-soft)]/60">
            {details}
          </p>
        )}
      </div>

      <div className="mt-5 space-y-3 pt-3 border-t border-[var(--border-soft)]/70">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5" />
            {location}
          </span>
          {activity.beneficiary_count > 0 && (
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-800 dark:text-[#E0CEBA]">
              <Users className="h-3.5 w-3.5" />
              {localizeDigits(activity.beneficiary_count, lang)}+ {t("উপকারভোগী", "beneficiaries")}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {expandable && details && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="btn-logo-outline flex-1 rounded-xl px-3 py-2 text-xs cursor-pointer"
            >
              {expanded ? t("সংক্ষিপ্ত করুন", "Show Less") : t("বিস্তারিত দেখুন", "View Details")}
            </button>
          )}
          <Link
            to={activity.fund_slug ? `/donate/${activity.fund_slug}` : "/donate"}
            className="btn-logo flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold"
          >
            <span>{t("সহযোগিতা করুন", "Support Cause")}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </article>
  );
}
