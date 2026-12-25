import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, HeartHandshake } from "lucide-react";
import type { DonationFund } from "../../shared/types";
import { useApp, usePageCopy } from "../context/AppContext";
import { instantTranslateBnToEnCached, localizeDigits } from "../lib/translate-runtime";
import {
  formatBdt,
  getFundCategoryLabel,
  toQuranVersePath,
} from "../lib/format";

export function FundCard({
  fund,
  selected = false,
  onSelect,
}: {
  fund: DonationFund;
  selected?: boolean;
  onSelect?: (fund: DonationFund) => void;
}) {
  const { lang } = useApp();
  const t = usePageCopy("donate");
  const pct =
    fund.target_amount > 0
      ? Math.min(100, Math.round((fund.raised_amount / fund.target_amount) * 100))
      : 0;

  return (
    <div
      className={`group flex flex-col justify-between rounded-2xl border bg-[var(--bg-surface)] p-5 sm:p-6 transition-all hover:-translate-y-0.5 hover:shadow-lg ${
        selected
          ? "border-emerald-700 ring-2 ring-emerald-600/20 dark:border-[#E0CEBA] dark:ring-[#E0CEBA]/20"
          : "border-[var(--border-soft)] hover:border-emerald-600/50 dark:hover:border-white/40"
      }`}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-700/10 px-2.5 py-0.5 font-semibold text-emerald-800 dark:border dark:border-white/20 dark:bg-white/10 dark:text-[#E0CEBA]">
            <HeartHandshake className="h-3 w-3" />
            {getFundCategoryLabel(fund.category, lang)}
          </span>
          <Link
            to={toQuranVersePath(fund.quran_ref)}
            className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 font-semibold text-amber-800 hover:underline dark:border dark:border-white/20 dark:bg-white/10 dark:text-[#E0CEBA]"
            title={t("কুরআনে আয়াতটি পড়ুন", "Read this ayah in the Quran")}
          >
            <BookOpen className="h-3 w-3" />
            <span>
              {t("সূরা", "Surah")} {localizeDigits(fund.quran_ref, lang)}
            </span>
          </Link>
        </div>

        <h3 className="font-bengali text-lg font-bold text-[var(--text-primary)] leading-snug">
          {lang === "en" ? instantTranslateBnToEnCached(fund.title_en || fund.title_bn) : fund.title_bn}
        </h3>
        {lang !== "en" && fund.title_en && (
          <p className="text-[11px] font-medium text-[var(--text-secondary)]">
            {fund.title_en}
          </p>
        )}

        <p className="font-bengali text-sm text-[var(--text-secondary)] leading-relaxed line-clamp-3">
          {lang === "en"
            ? instantTranslateBnToEnCached(fund.description_en || fund.description_bn)
            : fund.description_bn}
        </p>

        {fund.target_amount > 0 && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-xs font-medium">
              <span className="text-emerald-800 dark:text-[#E0CEBA]">
                {t("সংগৃহীত:", "Raised:")} {formatBdt(fund.raised_amount, lang)}
              </span>
              <span className="text-[var(--text-secondary)]">
                {t("লক্ষ্য:", "Goal:")} {formatBdt(fund.target_amount, lang)} ({localizeDigits(pct, lang)}%)
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
              <div
                className="h-full rounded-full bg-emerald-700 dark:bg-[#E0CEBA] transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      <div className="mt-5 pt-3 border-t border-[var(--border-soft)]/70 flex items-center justify-between gap-2">
        {onSelect ? (
          <button
            type="button"
            onClick={() => onSelect(fund)}
            className={`w-full inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold cursor-pointer ${
              selected ? "btn-cta" : "btn-logo"
            }`}
          >
            <span>
              {selected
                ? t("নির্বাচিত তহবিল", "Selected Fund")
                : t("এই তহবিলে দান করুন", "Donate to This Fund")}
            </span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : (
          <Link
            to={`/donate/${fund.slug}`}
            className="btn-logo w-full inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold"
          >
            <span>{t("দান করুন", "Donate")}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
    </div>
  );
}
