import {
  AlertTriangle,
  BookOpen,
  ChevronDown,
  Columns2,
  Columns3,
  Layers,
  LayoutGrid,
  Lightbulb,
  Quote,
  Table2,
} from "lucide-react";
import { RICH_TEXT_BLOCK_PRESETS, type RichTextBlockPreset } from "../../shared/post-html";

interface RichBlockMenuProps {
  open: boolean;
  onToggleOpen: () => void;
  onInsertPreset: (preset: RichTextBlockPreset) => void;
  lang: "bn" | "en";
}

function getPresetIcon(id: string) {
  switch (id) {
    case "lead_quote":
      return Quote;
    case "section_box":
      return Layers;
    case "ayah_card":
      return BookOpen;
    case "columns_2":
      return Columns2;
    case "columns_3":
      return Columns3;
    case "nested_rows_card":
      return LayoutGrid;
    case "callout_warning":
      return AlertTriangle;
    case "comparison_table":
      return Table2;
    case "callout_note":
    default:
      return Lightbulb;
  }
}

export function RichBlockMenu({
  open,
  onToggleOpen,
  onInsertPreset,
  lang,
}: RichBlockMenuProps) {
  const t = (bn: string, en: string) => (lang === "en" ? en : bn);

  return (
    <div className="relative">
      <button
        type="button"
        onMouseDown={(e) => {
          e.preventDefault();
          onToggleOpen();
        }}
        data-testid="rte-rich-blocks-btn"
        aria-expanded={open}
        title={t("সব রিচ টেক্সট ব্লক ও লেআউট", "All Rich Text Blocks & Layouts")}
        className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-semibold transition-colors cursor-pointer ${
          open
            ? "border-emerald-700 bg-emerald-700 text-white dark:border-[#E0CEBA] dark:bg-[#E0CEBA] dark:text-[#23262B]"
            : "border-emerald-700/35 bg-emerald-700/10 text-emerald-900 hover:bg-emerald-700/15 dark:border-[#E0CEBA]/35 dark:bg-white/10 dark:text-[#E0CEBA]"
        }`}
      >
        <LayoutGrid className="h-3.5 w-3.5" />
        <span>{t("রিচ ব্লক", "Rich Blocks")}</span>
        <ChevronDown className="h-3 w-3 opacity-80" />
      </button>

      {open && (
        <div
          data-testid="rte-rich-blocks-popover"
          className="absolute left-0 top-full z-40 mt-1.5 w-[min(92vw,380px)] rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-2.5 shadow-2xl"
        >
          <div className="mb-2 flex items-center justify-between border-b border-[var(--border-soft)] px-1.5 pb-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wide text-emerald-800 dark:text-[#E0CEBA]">
              {t("রিচ টেক্সট ব্লক ইনসার্ট করুন", "Insert Rich Text Block")}
            </span>
            <span className="text-[10px] text-[var(--text-secondary)]">
              Ctrl+Enter {t("দিয়ে বের হন", "to exit")}
            </span>
          </div>

          <div className="grid max-h-[340px] grid-cols-1 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-2">
            {RICH_TEXT_BLOCK_PRESETS.map((preset) => {
              const Icon = getPresetIcon(preset.id);
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`rte-preset-${preset.id}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onInsertPreset(preset);
                  }}
                  className="group flex items-start gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/75 p-2 text-left transition-all hover:border-emerald-700/45 hover:bg-emerald-700/8 dark:hover:border-[#E0CEBA]/45 dark:hover:bg-white/10 cursor-pointer"
                >
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-700/10 text-emerald-800 group-hover:bg-emerald-700 group-hover:text-white dark:bg-white/10 dark:text-[#E0CEBA] dark:group-hover:bg-[#E0CEBA] dark:group-hover:text-[#23262B] transition-colors">
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-bengali text-xs font-bold leading-snug text-[var(--text-primary)]">
                      {t(preset.labelBn, preset.labelEn)}
                    </span>
                    <span className="mt-0.5 block text-[10px] leading-tight text-[var(--text-secondary)]">
                      {t(preset.descBn, preset.descEn)}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
