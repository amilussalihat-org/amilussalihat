import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, Compass, HeartHandshake } from "lucide-react";
import type { ActivityPillar, SocialActivity } from "../../shared/types";
import { ActivityCard } from "../components/ActivityCard";
import { usePageCopy } from "../context/AppContext";
import { apiFetch } from "../lib/api";
import { PILLAR_LABELS, PILLAR_LABELS_EN } from "../lib/format";

export function ActivitiesPage() {
  const t = usePageCopy("activities");
  const [activities, setActivities] = useState<SocialActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [pillar, setPillar] = useState<"all" | ActivityPillar>("all");

  useEffect(() => {
    apiFetch<{ activities: SocialActivity[] }>("/api/activities")
      .then((res) => setActivities(res.activities))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    if (pillar === "all") return activities;
    return activities.filter((a) => a.pillar === pillar);
  }, [activities, pillar]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-[var(--border-soft)] pb-6">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-[#E0CEBA]">
            <Compass className="h-4 w-4" />
            <span>{t("কুরআনের আলোকে সামাজিক কার্যক্রম", "Quran-Guided Social Programs")}</span>
          </div>
          <h1 className="font-bengali text-3xl sm:text-4xl font-bold text-[var(--text-primary)]">
            {t("আমিলুস সালিহাত-এর চলমান কার্যক্রমসমূহ", "Ongoing Activities of Amilus Salihat")}
          </h1>
          <p className="font-bengali text-sm text-[var(--text-secondary)] leading-relaxed">
            {t(
              "আমাদের প্রতিটি মানবিক, শিক্ষা ও দাওয়াহ প্রকল্প পবিত্র কুরআনের সুস্পষ্ট নির্দেশনা ও নৈতিক ভিত্তির ওপর পরিচালিত—যাতে ব্যক্তি পরিশুদ্ধির পাশাপাশি একটি কল্যাণময় সমাজ গড়ে ওঠে।",
              "Every humanitarian, education, and outreach initiative operates upon clear Quranic guidance and ethical accountability to uplift both individuals and communities."
            )}
          </p>
        </div>

        <Link
          to="/donate"
          className="btn-cta inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm shrink-0 self-start"
        >
          <HeartHandshake className="h-4 w-4" />
          <span>{t("কার্যক্রমে অনুদান দিন", "Support Our Work")}</span>
        </Link>
      </div>

      {/* Pillar Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setPillar("all")}
          className={`rounded-full px-4 py-1.5 text-xs font-semibold cursor-pointer ${
            pillar === "all" ? "btn-logo" : "btn-logo-outline"
          }`}
        >
          {t("সকল কার্যক্রম", "All Programs")}
        </button>
        {(["education", "service", "dawah"] as ActivityPillar[]).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setPillar(p)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold cursor-pointer ${
              pillar === p ? "btn-logo" : "btn-logo-outline"
            }`}
          >
            {t(PILLAR_LABELS[p], PILLAR_LABELS_EN[p])}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-72 animate-pulse rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)]"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-10 text-center text-sm text-[var(--text-secondary)]">
          {t("এই বিভাগে এখনো কোনো কার্যক্রম যুক্ত হয়নি।", "No activities found in this pillar yet.")}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((activity) => (
            <ActivityCard key={activity.id} activity={activity} expandable />
          ))}
        </div>
      )}

      {/* Quran Constitution Banner */}
      <section className="rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] backdrop-blur-sm p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-[#E0CEBA]">
            <BookOpen className="h-4 w-4" />
            <span>
              {t(
                "সূরা আন-নাহল (১৬:৯০) ও সূরা আল-মায়িদাহ (৫:২)",
                "Surah An-Nahl (16:90) & Surah Al-Ma'idah (5:2)"
              )}
            </span>
          </div>
          <h2 className="font-bengali text-xl font-bold text-[var(--text-primary)]">
            {t(
              "স্বেচ্ছাসেবক হিসেবে মাঠপর্যায়ে বা কুরআন শিক্ষায় যুক্ত হতে চান?",
              "Want to volunteer on the field or assist with Quran literacy?"
            )}
          </h2>
          <p className="font-bengali text-xs sm:text-sm text-[var(--text-secondary)]">
            {t(
              "ত্রাণ বিতরণ, মক্তব পাঠদান, কুরআনিক লেখালেখি বা কারিগরি সহযোগিতার মাধ্যমে উম্মাহর সেবায় অংশ নিন।",
              "Join our relief efforts, maktab teaching, Islamic writing, or technical volunteer teams to serve the community."
            )}
          </p>
        </div>
        <Link
          to="/get-involved"
          className="btn-logo inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm shrink-0"
        >
          <span>{t("স্বেচ্ছাসেবক আবেদন করুন", "Apply as Volunteer")}</span>
        </Link>
      </section>
    </div>
  );
}
