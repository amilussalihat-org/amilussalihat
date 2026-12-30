import { ExternalLink, PlaySquare } from "lucide-react";
import { parseYouTubeUrl } from "../../shared/post-html";
import { useApp } from "../context/AppContext";

interface YouTubeVideoBoxProps {
  urlOrId: string;
  caption?: string;
  compact?: boolean;
}

export function YouTubeVideoBox({ urlOrId, caption, compact = false }: YouTubeVideoBoxProps) {
  const { t } = useApp();
  const parsed = parseYouTubeUrl(urlOrId);
  if (!parsed) return null;

  const cleanCaption = caption?.trim();

  return (
    <div
      className={`not-prose overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]/75 shadow-sm ${
        compact ? "my-2" : "my-5"
      }`}
      data-testid="youtube-video-box"
      data-youtube-id={parsed.videoId}
    >
      <div className="relative aspect-video w-full bg-black">
        <iframe
          src={parsed.embedUrl}
          title={cleanCaption || `YouTube Video (${parsed.videoId})`}
          className="h-full w-full border-0"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
          loading="lazy"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-soft)] bg-[var(--bg-surface)] px-3.5 py-2.5 sm:px-4">
        <div className="min-w-0 flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          <PlaySquare className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span className="font-bengali truncate font-medium text-[var(--text-primary)]">
            {cleanCaption || t("ইউটিউব ভিডিও প্লেয়ার", "YouTube Video Player")}
          </span>
        </div>

        <a
          href={parsed.watchUrl}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="youtube-open-external-link"
          className="btn-logo-outline inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold shrink-0 hover:border-rose-500/50"
        >
          <span className="font-bengali">
            {t("ইউটিউবে দেখুন", "Watch on YouTube")}
          </span>
          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
        </a>
      </div>
    </div>
  );
}
