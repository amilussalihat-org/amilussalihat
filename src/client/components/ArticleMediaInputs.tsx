import { Image as ImageIcon, PlaySquare, X } from "lucide-react";
import { normalizePostImageSrc, parseYouTubeUrl } from "../../shared/post-html";
import { useApp } from "../context/AppContext";
import { CloudinaryQuickTool } from "./CloudinaryQuickTool";
import { YouTubeVideoBox } from "./YouTubeVideoBox";

interface ArticleMediaInputsProps {
  coverImage: string;
  videoUrl: string;
  onChangeCoverImage: (next: string) => void;
  onChangeVideoUrl: (next: string) => void;
}

export function ArticleMediaInputs({
  coverImage,
  videoUrl,
  onChangeCoverImage,
  onChangeVideoUrl,
}: ArticleMediaInputsProps) {
  const { t } = useApp();
  const safeCover = normalizePostImageSrc(coverImage);
  const parsedVideo = parseYouTubeUrl(videoUrl);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/55 p-4">
      {/* Cloudinary Cover Photo Field */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label className="font-bengali inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
            <ImageIcon className="h-3.5 w-3.5 text-sky-600 dark:text-[#E0CEBA]" />
            <span>
              {t("কভার ছবি / ফটো লিঙ্ক (Cloudinary URL)", "Cover Photo Link (Cloudinary URL)")}
            </span>
          </label>
          {coverImage && (
            <button
              type="button"
              onClick={() => onChangeCoverImage("")}
              className="inline-flex items-center gap-0.5 text-[11px] font-medium text-rose-600 hover:underline cursor-pointer"
            >
              <X className="h-3 w-3" />
              <span>{t("মুছুন", "Clear")}</span>
            </button>
          )}
        </div>

        <CloudinaryQuickTool onUploadedUrl={(url) => onChangeCoverImage(url)} />

        <input
          type="url"
          value={coverImage}
          onChange={(e) => onChangeCoverImage(e.target.value)}
          data-testid="article-cover-image-input"
          placeholder="https://res.cloudinary.com/.../image/upload/..."
          className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-emerald-700 focus:outline-none"
        />

        {coverImage.trim() && !safeCover && (
          <p className="font-bengali text-[11px] font-medium text-rose-600 dark:text-amber-300">
            {t(
              "বৈধ HTTPS বা Cloudinary (https://res.cloudinary.com/...) ছবির লিঙ্ক দিন।",
              "Enter a valid HTTPS or Cloudinary image URL."
            )}
          </p>
        )}

        {safeCover && (
          <div className="overflow-hidden rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)]">
            <img
              src={safeCover}
              alt={t("কভার ছবির প্রিভিউ", "Cover preview")}
              className="h-36 w-full object-cover"
              loading="lazy"
            />
          </div>
        )}
      </div>

      {/* Featured YouTube Video Field */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label className="font-bengali inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
            <PlaySquare className="h-3.5 w-3.5 text-rose-600 dark:text-[#E0CEBA]" />
            <span>
              {t(
                "ফিচার্ড ইউটিউব ভিডিও লিঙ্ক (সাইটে বক্সে প্লে হবে)",
                "Featured YouTube Video URL (Plays in box)"
              )}
            </span>
          </label>
          {videoUrl && (
            <button
              type="button"
              onClick={() => onChangeVideoUrl("")}
              className="inline-flex items-center gap-0.5 text-[11px] font-medium text-rose-600 hover:underline cursor-pointer"
            >
              <X className="h-3 w-3" />
              <span>{t("মুছুন", "Clear")}</span>
            </button>
          )}
        </div>

        <p className="font-bengali text-[11px] text-[var(--text-secondary)]">
          {t(
            "পোস্টের ভেতরে ভিডিও দিতে চাইলে নিচের এডিটরের 'ইউটিউব ভিডিও' বাটনটিও ব্যবহার করতে পারবেন।",
            "You can also embed videos inline anywhere using the 'YouTube' toolbar button below."
          )}
        </p>

        <input
          type="url"
          value={videoUrl}
          onChange={(e) => onChangeVideoUrl(e.target.value)}
          data-testid="article-video-url-input"
          placeholder="https://www.youtube.com/watch?v=... বা https://youtu.be/..."
          className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-rose-500 focus:outline-none"
        />

        {videoUrl.trim() && !parsedVideo && (
          <p className="font-bengali text-[11px] font-medium text-rose-600 dark:text-amber-300">
            {t(
              "সঠিক ইউটিউব লিঙ্ক দিন (যেমন https://www.youtube.com/watch?v=... বা https://youtu.be/...)।",
              "Enter a valid YouTube URL (youtube.com/watch?v=... or youtu.be/...)."
            )}
          </p>
        )}

        {parsedVideo && <YouTubeVideoBox urlOrId={parsedVideo.watchUrl} compact />}
      </div>
    </div>
  );
}
