import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bold,
  Code2,
  Eye,
  Italic,
  LayoutGrid,
  List,
  ListOrdered,
  Quote,
  Redo2,
  Sparkles,
  Undo2,
} from "lucide-react";
import {
  autoFormatCleanHtml,
  ensureEditorHtml,
  looksLikeHtml,
  markdownToHtml,
  sanitizePostHtml,
} from "../../shared/post-html";
import { useApp } from "../context/AppContext";

interface RichTextEditorProps {
  value: string;
  onChange: (nextHtml: string) => void;
  editorKey?: string | number;
  placeholder?: string;
}

interface ActiveFormats {
  bold: boolean;
  italic: boolean;
  h1: boolean;
  h2: boolean;
  h3: boolean;
  ul: boolean;
  ol: boolean;
  blockquote: boolean;
}

const EMPTY_FORMATS: ActiveFormats = {
  bold: false,
  italic: false,
  h1: false,
  h2: false,
  h3: false,
  ul: false,
  ol: false,
  blockquote: false,
};

export function RichTextEditor({
  value,
  onChange,
  editorKey,
  placeholder,
}: RichTextEditorProps) {
  const { t } = useApp();
  const effectivePlaceholder =
    placeholder ?? t("এখানে আপনার পোস্ট বা প্রবন্ধ লিখুন...", "Write your post or article here...");
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastEmittedRef = useRef<string>("");
  const debounceTimerRef = useRef<number | null>(null);

  const [htmlMode, setHtmlMode] = useState(false);
  const [formats, setFormats] = useState<ActiveFormats>(EMPTY_FORMATS);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [isEmpty, setIsEmpty] = useState(() => !value.trim());

  const initialHtml = ensureEditorHtml(value);
  const historyRef = useRef<{ items: string[]; index: number }>({
    items: [initialHtml],
    index: 0,
  });
  const [historyMeta, setHistoryMeta] = useState({ canUndo: false, canRedo: false });

  const syncHistoryMeta = useCallback(() => {
    const h = historyRef.current;
    setHistoryMeta({
      canUndo: h.index > 0,
      canRedo: h.index < h.items.length - 1,
    });
  }, []);

  const pushSnapshot = useCallback(
    (html: string) => {
      const h = historyRef.current;
      if (h.items[h.index] === html) return;
      const truncated = h.items.slice(0, h.index + 1);
      truncated.push(html);
      if (truncated.length > 60) truncated.shift();
      historyRef.current = { items: truncated, index: truncated.length - 1 };
      syncHistoryMeta();
    },
    [syncHistoryMeta]
  );

  // Sync external article switches / resets cleanly without breaking cursor on typing
  useEffect(() => {
    const normalized = ensureEditorHtml(value);
    if (lastEmittedRef.current === value || lastEmittedRef.current === normalized) {
      return;
    }
    lastEmittedRef.current = normalized;
    if (editorRef.current && !htmlMode) {
      editorRef.current.innerHTML = normalized;
    }
    setIsEmpty(!normalized.replace(/<[^>]+>/g, "").trim());
    historyRef.current = { items: [normalized], index: 0 };
    syncHistoryMeta();
  }, [value, editorKey, htmlMode, syncHistoryMeta]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const showTempNote = (msg: string) => {
    setStatusNote(msg);
    window.setTimeout(() => setStatusNote(null), 2200);
  };

  const refreshActiveFormats = useCallback(() => {
    if (htmlMode || typeof document === "undefined") {
      setFormats(EMPTY_FORMATS);
      return;
    }
    try {
      const sel = window.getSelection();
      if (!sel || !sel.anchorNode || !editorRef.current?.contains(sel.anchorNode)) {
        return;
      }
      const blockTag = String(document.queryCommandValue("formatBlock") || "")
        .replace(/[<>]/g, "")
        .toLowerCase();
      setFormats({
        bold: document.queryCommandState("bold"),
        italic: document.queryCommandState("italic"),
        h1: blockTag === "h1",
        h2: blockTag === "h2",
        h3: blockTag === "h3",
        ul: document.queryCommandState("insertUnorderedList"),
        ol: document.queryCommandState("insertOrderedList"),
        blockquote: blockTag === "blockquote",
      });
    } catch {
      // Ignore browser selection query quirks
    }
  }, [htmlMode]);

  useEffect(() => {
    const onSelectionChange = () => refreshActiveFormats();
    document.addEventListener("selectionchange", onSelectionChange);
    return () => document.removeEventListener("selectionchange", onSelectionChange);
  }, [refreshActiveFormats]);

  const emitFromDom = useCallback(
    (immediateHistory = false) => {
      const el = editorRef.current;
      if (!el) return;
      const clean = sanitizePostHtml(el.innerHTML);
      lastEmittedRef.current = clean;
      setIsEmpty(!el.textContent?.trim() && !el.querySelector(".article-card-box"));
      onChange(clean);

      if (immediateHistory) {
        if (debounceTimerRef.current !== null) {
          window.clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        pushSnapshot(clean);
      } else {
        if (debounceTimerRef.current !== null) {
          window.clearTimeout(debounceTimerRef.current);
        }
        debounceTimerRef.current = window.setTimeout(() => {
          pushSnapshot(clean);
          debounceTimerRef.current = null;
        }, 420);
      }
    },
    [onChange, pushSnapshot]
  );

  const runCommand = (cmd: string, arg?: string) => {
    if (htmlMode || !editorRef.current) return;
    editorRef.current.focus();
    try {
      document.execCommand("defaultParagraphSeparator", false, "p");
    } catch {
      // Ignore if unsupported
    }
    document.execCommand(cmd, false, arg);
    emitFromDom(true);
    refreshActiveFormats();
  };

  const toggleHeading = (tag: "h1" | "h2" | "h3") => {
    const isCurrentlyActive = formats[tag];
    runCommand("formatBlock", isCurrentlyActive ? "<p>" : `<${tag}>`);
  };

  const toggleBlockquote = () => {
    runCommand("formatBlock", formats.blockquote ? "<p>" : "<blockquote>");
  };

  const insertCardBox = () => {
    if (htmlMode) {
      const snippet = `\n<div class="article-card-box">\n  <h3>কার্ড শিরোনাম</h3>\n  <p>এখানে মূল পয়েন্ট বা কুরআনের আয়াতের উদ্ধৃতি লিখুন...</p>\n</div>\n<p><br></p>`;
      const next = sanitizePostHtml(`${value}${snippet}`);
      lastEmittedRef.current = next;
      onChange(next);
      pushSnapshot(next);
      showTempNote(t("কার্ড বক্স যুক্ত হয়েছে", "Card box inserted"));
      return;
    }

    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    const selectedText = sel?.toString().trim();
    const anchorEl =
      sel?.anchorNode instanceof Element ? sel.anchorNode : sel?.anchorNode?.parentElement;
    const parentCard = anchorEl?.closest?.(".article-card-box");
    if (parentCard && el.contains(parentCard)) {
      const range = document.createRange();
      range.setStartAfter(parentCard);
      range.collapse(true);
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
    const cardHtml = `<div class="article-card-box"><h3>${
      selectedText ? "গুরুত্বপূর্ণ পয়েন্ট" : "কার্ড শিরোনাম"
    }</h3><p>${
      selectedText || "এখানে কুরআনের আয়াত, মূল বক্তব্য বা নোট লিখুন..."
    }</p></div><p><br></p>`;

    document.execCommand("insertHTML", false, cardHtml);
    emitFromDom(true);
    refreshActiveFormats();
    showTempNote(t("কার্ড বক্স যুক্ত হয়েছে", "Card box inserted"));
  };

  const handleAutoFormatClean = () => {
    const raw = htmlMode ? value : editorRef.current?.innerHTML ?? value;
    const cleaned = autoFormatCleanHtml(raw);
    lastEmittedRef.current = cleaned;
    if (editorRef.current && !htmlMode) {
      editorRef.current.innerHTML = cleaned;
    }
    setIsEmpty(!cleaned.replace(/<[^>]+>/g, "").trim());
    onChange(cleaned);
    pushSnapshot(cleaned);
    showTempNote(t("অটো ফরম্যাট ক্লিন সম্পন্ন", "Auto-format clean applied"));
  };

  const applyHistoryAt = (targetIndex: number) => {
    const h = historyRef.current;
    if (targetIndex < 0 || targetIndex >= h.items.length) return;
    h.index = targetIndex;
    const snapshot = h.items[targetIndex] ?? "";
    lastEmittedRef.current = snapshot;
    if (editorRef.current && !htmlMode) {
      editorRef.current.innerHTML = snapshot;
    }
    setIsEmpty(!snapshot.replace(/<[^>]+>/g, "").trim());
    onChange(snapshot);
    syncHistoryMeta();
    refreshActiveFormats();
  };

  const handleUndo = () => {
    applyHistoryAt(historyRef.current.index - 1);
  };

  const handleRedo = () => {
    applyHistoryAt(historyRef.current.index + 1);
  };

  const toggleHtmlMode = () => {
    if (!htmlMode) {
      const current = sanitizePostHtml(editorRef.current?.innerHTML ?? value);
      lastEmittedRef.current = current;
      onChange(current);
      setHtmlMode(true);
    } else {
      const sanitized = ensureEditorHtml(value);
      lastEmittedRef.current = sanitized;
      onChange(sanitized);
      pushSnapshot(sanitized);
      setHtmlMode(false);
      window.requestAnimationFrame(() => {
        if (editorRef.current) {
          editorRef.current.innerHTML = sanitized;
          setIsEmpty(!sanitized.replace(/<[^>]+>/g, "").trim());
        }
      });
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const htmlClip = e.clipboardData.getData("text/html");
    const textClip = e.clipboardData.getData("text/plain");
    if (htmlClip) {
      e.preventDefault();
      const cleaned = autoFormatCleanHtml(htmlClip);
      document.execCommand("insertHTML", false, cleaned || textClip);
      emitFromDom(true);
    } else if (
      textClip &&
      !looksLikeHtml(textClip) &&
      /(^#{1,3}\s|^\*\s|^-\s|^\d+\.\s|^>\s|\*\*[^*]+\*\*)/m.test(textClip)
    ) {
      e.preventDefault();
      const converted = sanitizePostHtml(markdownToHtml(textClip));
      document.execCommand("insertHTML", false, converted);
      emitFromDom(true);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) handleRedo();
      else handleUndo();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
      e.preventDefault();
      handleRedo();
    }
  };

  const iconBtnClass = (active = false, disabled = false) =>
    `inline-flex h-8 min-w-[30px] items-center justify-center rounded-lg px-2 text-xs font-bold transition-colors ${
      disabled
        ? "opacity-35 cursor-not-allowed text-[var(--text-secondary)]"
        : active
          ? "bg-emerald-700/15 text-emerald-900 ring-1 ring-emerald-700/30 dark:bg-white/20 dark:text-[#E0CEBA] dark:ring-white/30 cursor-pointer"
          : "text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
    }`;

  return (
    <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] overflow-hidden shadow-sm">
      {/* Rich Text Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-soft)] bg-[var(--bg-subtle)]/85 px-3 py-2">
        <button
          type="button"
          onClick={() => runCommand("bold")}
          disabled={htmlMode}
          title="Bold (Ctrl+B)"
          aria-label="Bold"
          className={iconBtnClass(formats.bold, htmlMode)}
        >
          <Bold className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => runCommand("italic")}
          disabled={htmlMode}
          title="Italic (Ctrl+I)"
          aria-label="Italic"
          className={iconBtnClass(formats.italic, htmlMode)}
        >
          <Italic className="h-3.5 w-3.5" />
        </button>

        <span className="mx-0.5 h-5 w-px bg-[var(--border-soft)]" />

        <button
          type="button"
          onClick={() => toggleHeading("h1")}
          disabled={htmlMode}
          title="Heading 1"
          aria-label="Heading 1"
          className={iconBtnClass(formats.h1, htmlMode)}
        >
          H<sub className="text-[9px] ml-0.5">1</sub>
        </button>

        <button
          type="button"
          onClick={() => toggleHeading("h2")}
          disabled={htmlMode}
          title="Heading 2"
          aria-label="Heading 2"
          className={iconBtnClass(formats.h2, htmlMode)}
        >
          H<sub className="text-[9px] ml-0.5">2</sub>
        </button>

        <button
          type="button"
          onClick={() => toggleHeading("h3")}
          disabled={htmlMode}
          title="Heading 3"
          aria-label="Heading 3"
          className={iconBtnClass(formats.h3, htmlMode)}
        >
          H<sub className="text-[9px] ml-0.5">3</sub>
        </button>

        <span className="mx-0.5 h-5 w-px bg-[var(--border-soft)]" />

        <button
          type="button"
          onClick={() => runCommand("insertUnorderedList")}
          disabled={htmlMode}
          title={t("বুলেট তালিকা (Bullet List)", "Bullet List")}
          aria-label="Bullet list"
          className={iconBtnClass(formats.ul, htmlMode)}
        >
          <List className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => runCommand("insertOrderedList")}
          disabled={htmlMode}
          title={t("ক্রমবদ্ধ তালিকা (Numbered List)", "Numbered List")}
          aria-label="Numbered list"
          className={iconBtnClass(formats.ol, htmlMode)}
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={toggleBlockquote}
          disabled={htmlMode}
          title={t("উদ্ধৃতি (Blockquote)", "Blockquote")}
          aria-label="Blockquote"
          className={iconBtnClass(formats.blockquote, htmlMode)}
        >
          <Quote className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={insertCardBox}
          title={t("কার্ড বক্স যুক্ত করুন", "Insert Card Box")}
          className="font-bengali inline-flex h-8 items-center gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] shadow-xs hover:border-emerald-700/40 dark:hover:border-white/40 cursor-pointer transition-colors"
        >
          <LayoutGrid className="h-3.5 w-3.5 text-emerald-700 dark:text-[#E0CEBA]" />
          <span>{t("কার্ড বক্স", "Card Box")}</span>
        </button>

        <button
          type="button"
          onClick={handleAutoFormatClean}
          title={t("অপ্রয়োজনীয় ফরম্যাট ও পেস্ট ক্লিন করুন", "Clean Pasted & Messy Formatting")}
          className="font-bengali inline-flex h-8 items-center gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] shadow-xs hover:border-amber-500/60 dark:hover:border-white/40 cursor-pointer transition-colors"
        >
          <Sparkles className="h-3.5 w-3.5 text-amber-500 dark:text-[#E0CEBA]" />
          <span>{t("অটো ফরম্যাট ক্লিন", "Auto Format Clean")}</span>
        </button>

        <span className="mx-0.5 h-5 w-px bg-[var(--border-soft)]" />

        <button
          type="button"
          onClick={handleUndo}
          disabled={!historyMeta.canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
          className={iconBtnClass(false, !historyMeta.canUndo)}
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={handleRedo}
          disabled={!historyMeta.canRedo}
          title="Redo (Ctrl+Y)"
          aria-label="Redo"
          className={iconBtnClass(false, !historyMeta.canRedo)}
        >
          <Redo2 className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={toggleHtmlMode}
          className={`font-bengali ml-auto inline-flex h-8 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold shadow-xs transition-colors cursor-pointer ${
            htmlMode
              ? "btn-logo"
              : "border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10"
          }`}
        >
          {htmlMode ? (
            <>
              <Eye className="h-3.5 w-3.5" />
              <span>{t("ভিজ্যুয়াল এডিটর", "Visual Editor")}</span>
            </>
          ) : (
            <>
              <Code2 className="h-3.5 w-3.5" />
              <span>{t("HTML কোড এডিটর", "HTML Code Editor")}</span>
            </>
          )}
        </button>
      </div>

      {/* Editor Body */}
      {htmlMode ? (
        <textarea
          rows={15}
          value={value}
          onChange={(e) => {
            lastEmittedRef.current = e.target.value;
            onChange(e.target.value);
          }}
          placeholder={t("<p>এখানে HTML লিখুন...</p>", "<p>Write HTML here...</p>")}
          className="w-full min-h-[340px] bg-[var(--bg-canvas)] p-4 text-xs sm:text-sm font-mono text-[var(--text-primary)] focus:outline-none resize-y"
        />
      ) : (
        <div className="relative bg-[var(--bg-canvas)]">
          {isEmpty && (
            <div className="font-bengali pointer-events-none absolute left-5 top-4 text-sm text-[var(--text-secondary)]/65">
              {effectivePlaceholder}
            </div>
          )}
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onInput={() => emitFromDom(false)}
            onCompositionEnd={() => emitFromDom(false)}
            onBlur={() => emitFromDom(true)}
            onPaste={handlePaste}
            onKeyDown={handleKeyDown}
            onKeyUp={refreshActiveFormats}
            onMouseUp={refreshActiveFormats}
            aria-label="Article Rich Text Editor"
            className="article-prose font-bengali min-h-[340px] max-h-[580px] overflow-y-auto px-5 py-4 text-base text-[var(--text-primary)] focus:outline-none"
          />
        </div>
      )}

      {/* Footer Status Bar */}
      <div className="flex items-center justify-between border-t border-[var(--border-soft)]/70 bg-[var(--bg-subtle)]/40 px-3.5 py-1.5 text-[11px] text-[var(--text-secondary)]">
        <span className="font-bengali">
          {htmlMode
            ? t(
                "HTML সোর্স মোড • সেভ করার আগে অটো ফরম্যাট ক্লিন বা ভিজ্যুয়াল এডিটর দেখে নিতে পারেন",
                "HTML Source Mode • Switch to Visual Editor or run Auto Format Clean before saving"
              )
            : t(
                "ভিজ্যুয়াল এডিটর • কপি-পেস্ট করা লেখায় 'অটো ফরম্যাট ক্লিন' ব্যবহার করুন",
                "Visual Editor • Use 'Auto Format Clean' on pasted text for crisp layout"
              )}
        </span>
        {statusNote && (
          <span className="font-bengali font-semibold text-emerald-700 dark:text-[#E0CEBA]">
            ✓ {statusNote}
          </span>
        )}
      </div>
    </div>
  );
}
