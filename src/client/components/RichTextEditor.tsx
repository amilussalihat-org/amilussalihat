import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  Code2,
  Columns2,
  CornerDownLeft,
  ExternalLink,
  Eye,
  ImagePlus,
  Italic,
  LayoutGrid,
  Link2,
  List,
  ListOrdered,
  Minus,
  PlaySquare,
  Plus,
  Quote,
  Redo2,
  Rows3,
  Sparkles,
  Table2,
  Trash2,
  Underline,
  Undo2,
  Unlink,
  X,
} from "lucide-react";
import {
  autoFormatCleanHtml,
  buildYouTubeVideoBoxHtml,
  ensureEditorHtml,
  looksLikeHtml,
  markdownToHtml,
  normalizePostImageSrc,
  normalizePostLinkHref,
  parseYouTubeUrl,
  RICH_TEXT_BLOCK_PRESETS,
  type RichTextBlockPreset,
  sanitizePostHtml,
} from "../../shared/post-html";
import {
  addTableColumnAfter,
  addTableRowBelow,
  applyTextAlignmentToSelection,
  exitEnclosingRichContainer,
  removeActiveTableRow,
  resolveActiveTableContext,
  resolveActiveTextAlign,
  type ActiveTableContext,
  type RichTextAlignment,
} from "../lib/rich-block-dom";
import { MarkdownRenderer } from "./MarkdownRenderer";
import { RichBlockMenu } from "./RichBlockMenu";
import { useApp } from "../context/AppContext";
import { CloudinaryQuickTool } from "./CloudinaryQuickTool";

interface RichTextEditorProps {
  value: string;
  onChange: (nextHtml: string) => void;
  editorKey?: string | number;
  placeholder?: string;
}

interface ActiveBlockOverlay {
  kind: "blockquote" | "card" | "video" | "image";
  boxTop: number;
  boxLeft: number;
  boxWidth: number;
  boxHeight: number;
}

interface HistoryEntry {
  html: string;
  caretOffset: number | null;
}

function getCaretCharacterOffset(root: HTMLElement): number | null {
  if (typeof window === "undefined") return null;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !sel.anchorNode || !root.contains(sel.anchorNode)) {
    return null;
  }
  try {
    const range = sel.getRangeAt(0);
    const preRange = document.createRange();
    preRange.selectNodeContents(root);
    preRange.setEnd(range.endContainer, range.endOffset);
    return preRange.toString().length;
  } catch {
    return null;
  }
}

function computeDiffCaretOffset(prevText: string, nextText: string): number {
  let i = 0;
  const maxPrefix = Math.min(prevText.length, nextText.length);
  while (i < maxPrefix && prevText[i] === nextText[i]) {
    i++;
  }
  return i;
}

function restoreCaretCharacterOffset(root: HTMLElement, targetOffset: number): void {
  if (typeof window === "undefined") return;
  const sel = window.getSelection();
  if (!sel) return;
  const clampedTarget = Math.max(0, targetOffset);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let traversed = 0;
  let lastTextNode: Text | null = null;
  let node = walker.nextNode();
  while (node) {
    if (node instanceof Text) {
      lastTextNode = node;
      const len = node.textContent?.length ?? 0;
      if (traversed + len >= clampedTarget) {
        const range = document.createRange();
        range.setStart(node, Math.max(0, Math.min(len, clampedTarget - traversed)));
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        return;
      }
      traversed += len;
    }
    node = walker.nextNode();
  }
  const range = document.createRange();
  if (lastTextNode) {
    range.setStart(lastTextNode, lastTextNode.textContent?.length ?? 0);
  } else {
    range.selectNodeContents(root);
    range.collapse(false);
  }
  range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);
}
interface ActiveFormats {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  align: RichTextAlignment | null;
  h1: boolean;
  h2: boolean;
  h3: boolean;
  ul: boolean;
  ol: boolean;
  blockquote: boolean;
  link: boolean;
}

const EMPTY_FORMATS: ActiveFormats = {
  bold: false,
  italic: false,
  underline: false,
  align: null,
  h1: false,
  h2: false,
  h3: false,
  ul: false,
  ol: false,
  blockquote: false,
  link: false,
};

function escapeHtmlText(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function RichTextEditor({
  value,
  onChange,
  editorKey,
  placeholder,
}: RichTextEditorProps) {
  const { lang, t } = useApp();
  const effectivePlaceholder =
    placeholder ?? t("এখানে আপনার পোস্ট বা প্রবন্ধ লিখুন...", "Write your post or article here...");
  const editorRef = useRef<HTMLDivElement | null>(null);
  const editorBodyRef = useRef<HTMLDivElement | null>(null);
  const htmlTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const activeBlockElRef = useRef<HTMLElement | null>(null);
  const activeAnchorElRef = useRef<HTMLAnchorElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const lastEditorRangeRef = useRef<Range | null>(null);
  const savedHtmlSelectionRef = useRef<{ start: number; end: number; text: string } | null>(null);
  const linkUrlInputRef = useRef<HTMLInputElement | null>(null);
  const linkEditingExistingRef = useRef<boolean>(false);
  const lastEmittedRef = useRef<string>("");
  const lastKnownCaretOffsetRef = useRef<number | null>(null);
  const debounceTimerRef = useRef<number | null>(null);

  const [editorMode, setEditorMode] = useState<"visual" | "preview" | "html">("visual");
  const htmlMode = editorMode === "html";
  const previewMode = editorMode === "preview";
  const visualDisabled = editorMode !== "visual";
  const [richMenuOpen, setRichMenuOpen] = useState(false);
  const [activeTableCtx, setActiveTableCtx] = useState<ActiveTableContext | null>(null);
  const [formats, setFormats] = useState<ActiveFormats>(EMPTY_FORMATS);
  const [activeBlock, setActiveBlock] = useState<ActiveBlockOverlay | null>(null);
  const [activeAnchorHref, setActiveAnchorHref] = useState<string | null>(null);
  const [linkPanelOpen, setLinkPanelOpen] = useState(false);
  const [linkTextInput, setLinkTextInput] = useState("");
  const [linkUrlInput, setLinkUrlInput] = useState("");
  const [linkNewTab, setLinkNewTab] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [imagePanelOpen, setImagePanelOpen] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState("");
  const [imageAltInput, setImageAltInput] = useState("");
  const [imageError, setImageError] = useState<string | null>(null);
  const [youtubePanelOpen, setYoutubePanelOpen] = useState(false);
  const [youtubeUrlInput, setYoutubeUrlInput] = useState("");
  const [youtubeCaptionInput, setYoutubeCaptionInput] = useState("");
  const [youtubeError, setYoutubeError] = useState<string | null>(null);
  const imageUrlInputRef = useRef<HTMLInputElement | null>(null);
  const youtubeUrlInputRef = useRef<HTMLInputElement | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [isEmpty, setIsEmpty] = useState(() => !value.trim());

  const initialHtml = ensureEditorHtml(value);
  const historyRef = useRef<{ items: HistoryEntry[]; index: number }>({
    items: [{ html: initialHtml, caretOffset: null }],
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
    (html: string, caretOffset: number | null = null) => {
      const h = historyRef.current;
      const currentEntry = h.items[h.index];
      if (currentEntry?.html === html) return;
      const truncated = h.items.slice(0, h.index + 1);
      truncated.push({ html, caretOffset });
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
    if (editorRef.current && !visualDisabled) {
      editorRef.current.innerHTML = normalized;
    }
    activeBlockElRef.current = null;
    activeAnchorElRef.current = null;
    savedRangeRef.current = null;
    lastEditorRangeRef.current = null;
    lastKnownCaretOffsetRef.current = null;
    setActiveBlock(null);
    setActiveAnchorHref(null);
    setLinkPanelOpen(false);
    setImagePanelOpen(false);
    setYoutubePanelOpen(false);
    setIsEmpty(!normalized.replace(/<[^>]+>/g, "").trim() && !/<img\b|class="article-video-box"/i.test(normalized));
    historyRef.current = { items: [{ html: normalized, caretOffset: null }], index: 0 };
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

  const resolveSpecialBlock = useCallback((node: Node | null): HTMLElement | null => {
    const editorEl = editorRef.current;
    if (!editorEl || !node) return null;
    const baseEl = node instanceof Element ? node : node.parentElement;
    if (!baseEl || !editorEl.contains(baseEl)) return null;

    let cur: Element | null = baseEl;
    while (cur && cur !== editorEl) {
      if (
        cur instanceof HTMLElement &&
        (cur.classList.contains("article-video-box") ||
          cur.classList.contains("article-media-figure") ||
          cur.classList.contains("article-card-box") ||
          cur.classList.contains("qep-box") ||
          cur.classList.contains("qep-section") ||
          cur.classList.contains("qep-callout") ||
          cur.classList.contains("qep-callout-warn") ||
          cur.classList.contains("qep-table-wrap") ||
          cur.hasAttribute("data-qep") ||
          cur.tagName === "SECTION" ||
          cur.tagName === "BLOCKQUOTE")
      ) {
        return cur;
      }
      cur = cur.parentElement;
    }
    return null;
  }, []);

  const resolveParentContainer = useCallback((node: Node | null): HTMLElement | null => {
    const editorEl = editorRef.current;
    if (!editorEl) return null;
    if (!node) return editorEl;
    const baseEl = node instanceof Element ? node : node.parentElement;
    if (!baseEl || !editorEl.contains(baseEl)) return editorEl;

    let cur: Element | null = baseEl;
    while (cur && cur !== editorEl) {
      if (
        cur instanceof HTMLElement &&
        (cur.classList.contains("article-card-box") || cur.tagName === "BLOCKQUOTE")
      ) {
        return cur;
      }
      cur = cur.parentElement;
    }
    return editorEl;
  }, []);

  const resolveActiveAnchor = useCallback((node: Node | null): HTMLAnchorElement | null => {
    const editorEl = editorRef.current;
    if (!editorEl || !node) return null;
    const baseEl = node instanceof Element ? node : node.parentElement;
    if (!baseEl || !editorEl.contains(baseEl)) return null;
    const anchor = baseEl.closest("a");
    return anchor instanceof HTMLAnchorElement && editorEl.contains(anchor) ? anchor : null;
  }, []);

  const syncActiveBlockPosition = useCallback((targetEl: HTMLElement | null) => {
    const editorEl = editorRef.current;
    const bodyEl = editorBodyRef.current;
    if (!targetEl || !editorEl || !bodyEl || !editorEl.contains(targetEl)) {
      activeBlockElRef.current = null;
      setActiveBlock(null);
      return;
    }

    activeBlockElRef.current = targetEl;
    const bodyRect = bodyEl.getBoundingClientRect();
    const blockRect = targetEl.getBoundingClientRect();
    const rawTop = blockRect.top - bodyRect.top;
    const rawBottom = blockRect.bottom - bodyRect.top;

    if (rawBottom < 12 || rawTop > bodyRect.height - 12) {
      setActiveBlock(null);
      return;
    }

    const kind: ActiveBlockOverlay["kind"] = targetEl.classList.contains("article-video-box")
      ? "video"
      : targetEl.classList.contains("article-media-figure")
        ? "image"
        : targetEl.classList.contains("article-card-box") ||
            targetEl.classList.contains("qep-box") ||
            targetEl.classList.contains("qep-section") ||
            targetEl.classList.contains("qep-callout") ||
            targetEl.classList.contains("qep-callout-warn") ||
            targetEl.classList.contains("qep-table-wrap") ||
            targetEl.hasAttribute("data-qep") ||
            targetEl.tagName === "SECTION"
          ? "card"
          : "blockquote";

    setActiveBlock({
      kind,
      boxTop: Math.max(0, rawTop),
      boxLeft: Math.max(0, blockRect.left - bodyRect.left),
      boxWidth: Math.min(blockRect.width, bodyRect.width),
      boxHeight: Math.max(0, Math.min(rawBottom, bodyRect.height) - Math.max(0, rawTop)),
    });
  }, []);

  const syncActiveBlockFromSelection = useCallback(() => {
    if (visualDisabled || typeof document === "undefined") {
      activeBlockElRef.current = null;
      setActiveBlock(null);
      setActiveTableCtx(null);
      return;
    }
    const sel = window.getSelection();
    if (!sel || !sel.anchorNode) {
      return;
    }
    const found = resolveSpecialBlock(sel.anchorNode);
    if (found) {
      syncActiveBlockPosition(found);
    } else if (editorRef.current?.contains(sel.anchorNode)) {
      activeBlockElRef.current = null;
      setActiveBlock(null);
    }
  }, [visualDisabled, resolveSpecialBlock, syncActiveBlockPosition]);

  const refreshActiveFormats = useCallback(() => {
    if (visualDisabled || typeof document === "undefined") {
      setFormats(EMPTY_FORMATS);
      activeBlockElRef.current = null;
      setActiveBlock(null);
      setActiveTableCtx(null);
      return;
    }
    try {
      const sel = window.getSelection();
      if (!sel || !sel.anchorNode || !editorRef.current?.contains(sel.anchorNode)) {
        return;
      }
      if (sel.rangeCount > 0) {
        lastEditorRangeRef.current = sel.getRangeAt(0).cloneRange();
      }
      const blockTag = String(document.queryCommandValue("formatBlock") || "")
        .replace(/[<>]/g, "")
        .toLowerCase();
      const anchor = resolveActiveAnchor(sel.anchorNode);
      activeAnchorElRef.current = anchor;
      setActiveAnchorHref(anchor?.getAttribute("href") ?? null);
      setFormats({
        bold: document.queryCommandState("bold"),
        italic: document.queryCommandState("italic"),
        underline: document.queryCommandState("underline"),
        align: resolveActiveTextAlign(editorRef.current, sel.anchorNode),
        h1: blockTag === "h1",
        h2: blockTag === "h2",
        h3: blockTag === "h3",
        ul: document.queryCommandState("insertUnorderedList"),
        ol: document.queryCommandState("insertOrderedList"),
        blockquote: blockTag === "blockquote",
        link: Boolean(anchor),
      });
      setActiveTableCtx(resolveActiveTableContext(editorRef.current, sel.anchorNode));
      const liveOffset = editorRef.current ? getCaretCharacterOffset(editorRef.current) : null;
      if (liveOffset !== null) {
        lastKnownCaretOffsetRef.current = liveOffset;
      }
      syncActiveBlockFromSelection();
    } catch {
      // Ignore browser selection query quirks
    }
  }, [visualDisabled, resolveActiveAnchor, syncActiveBlockFromSelection]);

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
      const liveOffset = getCaretCharacterOffset(el);
      if (liveOffset !== null) {
        lastKnownCaretOffsetRef.current = liveOffset;
      }
      const caretOffset = liveOffset ?? lastKnownCaretOffsetRef.current;
      lastEmittedRef.current = clean;
      setIsEmpty(
        !el.textContent?.trim() &&
          !el.querySelector(
            "img, table, .article-video-box, .article-media-figure, .article-card-box, .qep-box, .qep-section, .qep-callout, .qep-callout-warn, [data-qep]"
          )
      );
      onChange(clean);

      if (immediateHistory) {
        if (debounceTimerRef.current !== null) {
          window.clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        pushSnapshot(clean, caretOffset);
      } else {
        if (debounceTimerRef.current !== null) {
          window.clearTimeout(debounceTimerRef.current);
        }
        debounceTimerRef.current = window.setTimeout(() => {
          const latestOffset = editorRef.current
            ? getCaretCharacterOffset(editorRef.current) ?? caretOffset
            : caretOffset;
          pushSnapshot(clean, latestOffset);
          debounceTimerRef.current = null;
        }, 420);
      }
    },
    [onChange, pushSnapshot]
  );

  const moveCaretToElement = useCallback((el: HTMLElement, selectContents = false) => {
    const editorEl = editorRef.current;
    if (!editorEl) return;
    editorEl.focus({ preventScroll: true });
    const sel = window.getSelection();
    if (!sel) return;
    const range = document.createRange();
    if (selectContents) {
      range.selectNodeContents(el);
    } else {
      range.setStart(el, 0);
      range.collapse(true);
    }
    sel.removeAllRanges();
    sel.addRange(range);
  }, []);

  const ensureSpacerAfter = (target: HTMLElement): HTMLParagraphElement => {
    const next = target.nextElementSibling;
    if (next instanceof HTMLParagraphElement && !next.textContent?.trim()) {
      return next;
    }
    const spacer = document.createElement("p");
    spacer.appendChild(document.createElement("br"));
    target.insertAdjacentElement("afterend", spacer);
    return spacer;
  };

  const runCommand = (cmd: string, arg?: string) => {
    if (htmlMode || !editorRef.current) return;
    editorRef.current.focus({ preventScroll: true });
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

  const openLinkPanel = useCallback(
    (forceEditAnchor?: HTMLAnchorElement | null) => {
      if (linkPanelOpen && !forceEditAnchor) {
        setLinkPanelOpen(false);
        return;
      }

      if (htmlMode) {
        const ta = htmlTextareaRef.current;
        const start = ta?.selectionStart ?? value.length;
        const end = ta?.selectionEnd ?? value.length;
        const selected = value.slice(start, end);
        savedHtmlSelectionRef.current = { start, end, text: selected };
        linkEditingExistingRef.current = false;
        setLinkTextInput(selected);
        setLinkUrlInput("");
        setLinkNewTab(false);
        setLinkError(null);
        setLinkPanelOpen(true);
        window.requestAnimationFrame(() => linkUrlInputRef.current?.focus());
        return;
      }

      const editorEl = editorRef.current;
      const sel = typeof window !== "undefined" ? window.getSelection() : null;
      const existingAnchor =
        forceEditAnchor ??
        (sel && sel.rangeCount > 0 && editorEl?.contains(sel.anchorNode)
          ? resolveActiveAnchor(sel.anchorNode)
          : activeAnchorElRef.current);

      if (existingAnchor && editorEl?.contains(existingAnchor)) {
        activeAnchorElRef.current = existingAnchor;
        linkEditingExistingRef.current = true;
        const currentHref = existingAnchor.getAttribute("href") ?? "";
        setLinkTextInput(existingAnchor.textContent ?? "");
        setLinkUrlInput(currentHref);
        setLinkNewTab(
          existingAnchor.getAttribute("target") === "_blank" || /^https?:\/\//i.test(currentHref)
        );
        savedRangeRef.current = null;
      } else {
        linkEditingExistingRef.current = false;
        if (sel && sel.rangeCount > 0 && editorEl?.contains(sel.anchorNode)) {
          savedRangeRef.current = sel.getRangeAt(0).cloneRange();
          setLinkTextInput(sel.toString());
        } else {
          savedRangeRef.current = null;
          setLinkTextInput("");
        }
        setLinkUrlInput("");
        setLinkNewTab(false);
      }

      setImagePanelOpen(false);
      setYoutubePanelOpen(false);
      setLinkError(null);
      setLinkPanelOpen(true);
      window.requestAnimationFrame(() => {
        linkUrlInputRef.current?.focus();
        linkUrlInputRef.current?.select();
      });
    },
    [htmlMode, linkPanelOpen, resolveActiveAnchor, value]
  );

  const handleApplyLink = useCallback(() => {
    const normalized = normalizePostLinkHref(linkUrlInput);
    if (!normalized) {
      setLinkError(
        t(
          "অনুগ্রহ করে সঠিক লিঙ্ক দিন (যেমন https://example.com অথবা /surah/2)",
          "Please enter a valid URL (e.g. https://example.com or /surah/2)"
        )
      );
      linkUrlInputRef.current?.focus();
      return;
    }

    const displayText = linkTextInput.trim() || normalized;
    const isExternal = /^https?:\/\//i.test(normalized);
    const shouldOpenNewTab = isExternal || linkNewTab;

    if (htmlMode) {
      const sel = savedHtmlSelectionRef.current ?? {
        start: value.length,
        end: value.length,
        text: "",
      };
      const targetAttr = shouldOpenNewTab ? ' target="_blank" rel="noopener noreferrer"' : "";
      const anchorMarkup = `<a href="${escapeHtmlText(normalized)}"${targetAttr}>${escapeHtmlText(displayText)}</a>`;
      const nextVal = `${value.slice(0, sel.start)}${anchorMarkup}${value.slice(sel.end)}`;
      lastEmittedRef.current = nextVal;
      onChange(nextVal);
      pushSnapshot(nextVal);
      setLinkPanelOpen(false);
      setLinkError(null);
      showTempNote(t("লিঙ্ক যুক্ত হয়েছে", "Link inserted"));
      window.requestAnimationFrame(() => {
        const ta = htmlTextareaRef.current;
        if (ta) {
          ta.focus();
          const caret = sel.start + anchorMarkup.length;
          ta.setSelectionRange(caret, caret);
        }
      });
      return;
    }

    const editorEl = editorRef.current;
    if (!editorEl) return;

    const existing = activeAnchorElRef.current;
    if (linkEditingExistingRef.current && existing && editorEl.contains(existing)) {
      existing.setAttribute("href", normalized);
      if (shouldOpenNewTab) {
        existing.setAttribute("target", "_blank");
        existing.setAttribute("rel", "noopener noreferrer");
      } else {
        existing.removeAttribute("target");
        existing.removeAttribute("rel");
      }
      existing.textContent = displayText;

      editorEl.focus({ preventScroll: true });
      const sel = window.getSelection();
      if (sel) {
        const range = document.createRange();
        range.setStartAfter(existing);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      }

      emitFromDom(true);
      refreshActiveFormats();
      setLinkPanelOpen(false);
      setLinkError(null);
      showTempNote(t("লিঙ্ক আপডেট হয়েছে", "Link updated"));
      return;
    }

    const anchorEl = document.createElement("a");
    anchorEl.setAttribute("href", normalized);
    if (shouldOpenNewTab) {
      anchorEl.setAttribute("target", "_blank");
      anchorEl.setAttribute("rel", "noopener noreferrer");
    }
    anchorEl.textContent = displayText;

    editorEl.focus({ preventScroll: true });
    const sel = window.getSelection();
    let range = savedRangeRef.current;
    if (!range || !editorEl.contains(range.startContainer)) {
      range = document.createRange();
      range.selectNodeContents(editorEl);
      range.collapse(false);
    }

    if (!range.collapsed) {
      range.deleteContents();
    }

    // Avoid nesting <a> inside an existing <a>
    const enclosing = resolveActiveAnchor(range.startContainer);
    if (enclosing) {
      enclosing.insertAdjacentElement("afterend", anchorEl);
    } else {
      range.insertNode(anchorEl);
    }

    // Add trailing space so typing continues cleanly outside the anchor tag
    const spaceNode = document.createTextNode(" ");
    anchorEl.after(spaceNode);
    if (sel) {
      const nextRange = document.createRange();
      nextRange.setStartAfter(spaceNode);
      nextRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    }

    savedRangeRef.current = null;
    emitFromDom(true);
    refreshActiveFormats();
    setLinkPanelOpen(false);
    setLinkError(null);
    showTempNote(t("লিঙ্ক যুক্ত হয়েছে", "Link inserted"));
  }, [
    emitFromDom,
    htmlMode,
    linkNewTab,
    linkTextInput,
    linkUrlInput,
    onChange,
    pushSnapshot,
    refreshActiveFormats,
    resolveActiveAnchor,
    t,
    value,
  ]);

  const handleUnlink = useCallback(() => {
    if (htmlMode || !editorRef.current) return;
    const editorEl = editorRef.current;
    const sel = window.getSelection();
    const target =
      (sel?.anchorNode ? resolveActiveAnchor(sel.anchorNode) : null) ??
      activeAnchorElRef.current;

    if (!target || !editorEl.contains(target)) {
      setLinkPanelOpen(false);
      return;
    }

    const plainText = target.textContent ?? "";
    const textNode = document.createTextNode(plainText);
    target.replaceWith(textNode);

    editorEl.focus({ preventScroll: true });
    if (sel) {
      const range = document.createRange();
      range.setStart(textNode, textNode.textContent?.length ?? 0);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }

    activeAnchorElRef.current = null;
    setActiveAnchorHref(null);
    setLinkPanelOpen(false);
    emitFromDom(true);
    refreshActiveFormats();
    showTempNote(t("লিঙ্ক সরানো হয়েছে", "Link removed"));
  }, [emitFromDom, htmlMode, refreshActiveFormats, resolveActiveAnchor, t]);

  const saveCurrentInsertionPoint = () => {
    if (htmlMode) {
      const ta = htmlTextareaRef.current;
      const start = ta?.selectionStart ?? value.length;
      const end = ta?.selectionEnd ?? value.length;
      savedHtmlSelectionRef.current = { start, end, text: value.slice(start, end) };
      return;
    }
    const editorEl = editorRef.current;
    const sel = window.getSelection();
    if (editorEl && sel && sel.rangeCount > 0 && editorEl.contains(sel.anchorNode)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    } else if (editorEl) {
      const range = document.createRange();
      range.selectNodeContents(editorEl);
      range.collapse(false);
      savedRangeRef.current = range;
    }
  };

  const insertHtmlBlockAtSelection = (rawHtml: string, note: string) => {
    if (htmlMode) {
      const sel = savedHtmlSelectionRef.current ?? {
        start: value.length,
        end: value.length,
        text: "",
      };
      const blockMarkup = `\n${rawHtml}\n<p><br></p>`;
      const nextVal = sanitizePostHtml(`${value.slice(0, sel.start)}${blockMarkup}${value.slice(sel.end)}`);
      lastEmittedRef.current = nextVal;
      onChange(nextVal);
      pushSnapshot(nextVal);
      showTempNote(note);
      return;
    }

    const editorEl = editorRef.current;
    if (!editorEl) return;
    editorEl.focus({ preventScroll: true });

    const wrapper = document.createElement("div");
    wrapper.innerHTML = sanitizePostHtml(rawHtml);
    const insertedNode = wrapper.firstElementChild as HTMLElement | null;
    if (!insertedNode) return;

    const sel = window.getSelection();
    let range = savedRangeRef.current;
    if (!range || !editorEl.contains(range.startContainer)) {
      range = document.createRange();
      range.selectNodeContents(editorEl);
      range.collapse(false);
    }

    const parentContainer = resolveParentContainer(range.startContainer) ?? editorEl;
    let cur: Node | null = range.startContainer;
    while (cur && cur.parentNode !== parentContainer) {
      cur = cur.parentNode;
    }
    const anchorChild = cur instanceof HTMLElement ? cur : null;

    if (
      anchorChild &&
      !anchorChild.textContent?.trim() &&
      !anchorChild.querySelector("img, .article-video-box, .article-card-box, blockquote") &&
      anchorChild.tagName !== "H3"
    ) {
      anchorChild.replaceWith(insertedNode);
    } else if (anchorChild) {
      anchorChild.insertAdjacentElement("afterend", insertedNode);
    } else {
      parentContainer.appendChild(insertedNode);
    }

    const spacer = ensureSpacerAfter(insertedNode);
    if (sel) {
      const nextRange = document.createRange();
      nextRange.setStart(spacer, 0);
      nextRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    }
    savedRangeRef.current = null;
    emitFromDom(true);
    refreshActiveFormats();
    showTempNote(note);
  };

  const openImagePanel = () => {
    const nextOpen = !imagePanelOpen;
    setLinkPanelOpen(false);
    setYoutubePanelOpen(false);
    setImageError(null);
    if (nextOpen) {
      saveCurrentInsertionPoint();
      window.requestAnimationFrame(() => imageUrlInputRef.current?.focus());
    }
    setImagePanelOpen(nextOpen);
  };

  const openYouTubePanel = () => {
    const nextOpen = !youtubePanelOpen;
    setLinkPanelOpen(false);
    setImagePanelOpen(false);
    setYoutubeError(null);
    if (nextOpen) {
      saveCurrentInsertionPoint();
      window.requestAnimationFrame(() => youtubeUrlInputRef.current?.focus());
    }
    setYoutubePanelOpen(nextOpen);
  };

  const handleInsertImage = () => {
    const safeSrc = normalizePostImageSrc(imageUrlInput);
    if (!safeSrc) {
      setImageError(
        t(
          "সঠিক HTTPS বা Cloudinary ছবির লিঙ্ক দিন (যেমন https://res.cloudinary.com/...)।",
          "Enter a valid HTTPS or Cloudinary image URL (e.g. https://res.cloudinary.com/...)."
        )
      );
      imageUrlInputRef.current?.focus();
      return;
    }
    const cleanAlt = imageAltInput.trim();
    const imgMarkup = `<img src="${escapeHtmlText(safeSrc)}" alt="${escapeHtmlText(cleanAlt)}" class="article-inline-image" loading="lazy">`;
    const figHtml = cleanAlt
      ? `<figure class="article-media-figure">${imgMarkup}<figcaption>${escapeHtmlText(cleanAlt)}</figcaption></figure>`
      : `<figure class="article-media-figure">${imgMarkup}</figure>`;

    insertHtmlBlockAtSelection(figHtml, t("ছবি যুক্ত হয়েছে", "Photo inserted"));
    setImageUrlInput("");
    setImageAltInput("");
    setImageError(null);
    setImagePanelOpen(false);
  };

  const handleInsertYouTube = () => {
    const parsed = parseYouTubeUrl(youtubeUrlInput);
    if (!parsed) {
      setYoutubeError(
        t(
          "সঠিক ইউটিউব ভিডিও লিঙ্ক দিন (যেমন https://www.youtube.com/watch?v=... বা https://youtu.be/...)।",
          "Enter a valid YouTube link (e.g. https://www.youtube.com/watch?v=... or https://youtu.be/...)."
        )
      );
      youtubeUrlInputRef.current?.focus();
      return;
    }
    const boxHtml = buildYouTubeVideoBoxHtml(parsed.watchUrl, youtubeCaptionInput);
    insertHtmlBlockAtSelection(boxHtml, t("ইউটিউব ভিডিও বক্স যুক্ত হয়েছে", "YouTube video box inserted"));
    setYoutubeUrlInput("");
    setYoutubeCaptionInput("");
    setYoutubeError(null);
    setYoutubePanelOpen(false);
  };

  const insertSpecialBlock = useCallback(
    (kind: "card" | "blockquote", afterEl?: HTMLElement | null) => {
      if (htmlMode) {
        const snippet =
          kind === "card"
            ? `\n<div class="article-card-box">\n  <h3>${t("কার্ড শিরোনাম", "Card Title")}</h3>\n  <p>${t(
                "এখানে মূল পয়েন্ট বা কুরআনের আয়াতের উদ্ধৃতি লিখুন...",
                "Write key points or a Quranic quote here..."
              )}</p>\n</div>\n<p><br></p>`
            : `\n<blockquote>\n  <p>${t(
                "এখানে গুরুত্বপূর্ণ উদ্ধৃতি বা আয়াত লিখুন...",
                "Write an important quote or verse here..."
              )}</p>\n</blockquote>\n<p><br></p>`;
        const next = sanitizePostHtml(`${value}${snippet}`);
        lastEmittedRef.current = next;
        onChange(next);
        pushSnapshot(next);
        showTempNote(
          kind === "card"
            ? t("কার্ড বক্স যুক্ত হয়েছে", "Card box inserted")
            : t("উদ্ধৃতি যুক্ত হয়েছে", "Blockquote inserted")
        );
        return;
      }

      const editorEl = editorRef.current;
      if (!editorEl) return;

      const sel = window.getSelection();
      let activeRange: Range | null = null;
      if (sel && sel.rangeCount > 0 && editorEl.contains(sel.anchorNode)) {
        activeRange = sel.getRangeAt(0).cloneRange();
      } else if (
        lastEditorRangeRef.current &&
        editorEl.contains(lastEditorRangeRef.current.startContainer)
      ) {
        activeRange = lastEditorRangeRef.current.cloneRange();
      }

      editorEl.focus({ preventScroll: true });
      const selectedText = afterEl ? "" : activeRange?.toString().trim() ?? "";

      const blockEl = document.createElement(kind === "card" ? "div" : "blockquote");
      let focusTarget: HTMLElement;
      if (kind === "card") {
        blockEl.className = "article-card-box";
        const h3 = document.createElement("h3");
        h3.textContent = selectedText
          ? t("গুরুত্বপূর্ণ পয়েন্ট", "Important Point")
          : t("কার্ড শিরোনাম", "Card Title");
        const p = document.createElement("p");
        p.textContent =
          selectedText ||
          t(
            "এখানে কুরআনের আয়াত, মূল বক্তব্য বা নোট লিখুন...",
            "Write a Quranic verse, key message, or note here..."
          );
        blockEl.append(h3, p);
        focusTarget = p;
      } else {
        const p = document.createElement("p");
        p.textContent =
          selectedText ||
          t(
            "এখানে গুরুত্বপূর্ণ উদ্ধৃতি বা আয়াত লিখুন...",
            "Write an important quote or verse here..."
          );
        blockEl.append(p);
        focusTarget = p;
      }

      if (afterEl && editorEl.contains(afterEl)) {
        afterEl.insertAdjacentElement("afterend", blockEl);
        ensureSpacerAfter(blockEl);
      } else if (activeRange && editorEl.contains(activeRange.startContainer)) {
        const container = resolveParentContainer(activeRange.startContainer) ?? editorEl;
        if (!activeRange.collapsed) {
          activeRange.deleteContents();
        }
        let cur: Node | null = activeRange.startContainer;
        while (cur && cur.parentNode !== container) {
          cur = cur.parentNode;
        }
        const targetChild = cur instanceof HTMLElement ? cur : null;
        if (
          targetChild &&
          !targetChild.textContent?.trim() &&
          !targetChild.querySelector("img, .article-video-box, .article-card-box, blockquote") &&
          targetChild.tagName !== "H3"
        ) {
          targetChild.replaceWith(blockEl);
          ensureSpacerAfter(blockEl);
        } else if (targetChild) {
          targetChild.insertAdjacentElement("afterend", blockEl);
          ensureSpacerAfter(blockEl);
        } else {
          container.appendChild(blockEl);
          ensureSpacerAfter(blockEl);
        }
      } else {
        editorEl.appendChild(blockEl);
        ensureSpacerAfter(blockEl);
      }

      moveCaretToElement(focusTarget, !selectedText);
      emitFromDom(true);
      refreshActiveFormats();
      window.requestAnimationFrame(() => syncActiveBlockPosition(blockEl));
      showTempNote(
        kind === "card"
          ? t("কার্ড বক্স যুক্ত হয়েছে", "Card box inserted")
          : t("উদ্ধৃতি যুক্ত হয়েছে", "Blockquote inserted")
      );
    },
    [
      emitFromDom,
      htmlMode,
      moveCaretToElement,
      onChange,
      pushSnapshot,
      refreshActiveFormats,
      resolveParentContainer,
      syncActiveBlockPosition,
      t,
      value,
    ]
  );

  const toggleBlockquote = () => {
    const editorEl = editorRef.current;
    const sel = typeof window !== "undefined" ? window.getSelection() : null;
    if (!htmlMode && editorEl && sel?.anchorNode && editorEl.contains(sel.anchorNode)) {
      const baseEl = sel.anchorNode instanceof Element ? sel.anchorNode : sel.anchorNode.parentElement;
      const enclosingQuote = baseEl?.closest("blockquote");
      if (enclosingQuote instanceof HTMLElement && editorEl.contains(enclosingQuote)) {
        // Unwrap the innermost blockquote back to normal paragraphs in place (works inside Card Boxes too)
        const frag = document.createDocumentFragment();
        let lastMoved: HTMLElement | null = null;
        while (enclosingQuote.firstChild) {
          const child = enclosingQuote.firstChild;
          if (child instanceof HTMLElement) {
            lastMoved = child;
            frag.appendChild(child);
          } else {
            const txt = child.textContent ?? "";
            child.remove();
            if (txt.trim()) {
              const p = document.createElement("p");
              p.textContent = txt;
              lastMoved = p;
              frag.appendChild(p);
            }
          }
        }
        enclosingQuote.replaceWith(frag);
        if (lastMoved) moveCaretToElement(lastMoved);
        activeBlockElRef.current = null;
        setActiveBlock(null);
        emitFromDom(true);
        refreshActiveFormats();
        return;
      }
    }
    insertSpecialBlock("blockquote");
  };

  const insertCardBox = () => {
    insertSpecialBlock("card");
  };

  const handleDeleteActiveBlock = () => {
    const editorEl = editorRef.current;
    const target = activeBlockElRef.current;
    if (!editorEl || !target || !editorEl.contains(target)) return;

    const wasCard = target.classList.contains("article-card-box");
    const nextFocusEl =
      (target.nextElementSibling instanceof HTMLElement ? target.nextElementSibling : null) ??
      (target.previousElementSibling instanceof HTMLElement ? target.previousElementSibling : null);

    target.remove();

    if (editorEl.children.length === 0) {
      const p = document.createElement("p");
      p.appendChild(document.createElement("br"));
      editorEl.appendChild(p);
      moveCaretToElement(p);
    } else if (nextFocusEl) {
      moveCaretToElement(nextFocusEl);
    } else {
      editorEl.focus({ preventScroll: true });
    }

    activeBlockElRef.current = null;
    setActiveBlock(null);
    emitFromDom(true);
    refreshActiveFormats();
    showTempNote(
      wasCard
        ? t("কার্ড বক্স মুছে ফেলা হয়েছে", "Card box removed")
        : t("উদ্ধৃতি মুছে ফেলা হয়েছে", "Blockquote removed")
    );
  };

  const handleExitActiveBlock = () => {
    const editorEl = editorRef.current;
    const target = activeBlockElRef.current;
    if (!editorEl || !target || !editorEl.contains(target)) return;

    const next = target.nextElementSibling;
    const targetPara =
      next instanceof HTMLParagraphElement ? next : ensureSpacerAfter(target);
    activeBlockElRef.current = null;
    setActiveBlock(null);
    moveCaretToElement(targetPara);
    emitFromDom(true);
    refreshActiveFormats();
  };

  const handleAutoFormatClean = () => {
    const raw = htmlMode ? value : editorRef.current?.innerHTML ?? value;
    const cleaned = autoFormatCleanHtml(raw);
    lastEmittedRef.current = cleaned;
    if (editorRef.current && !htmlMode) {
      editorRef.current.innerHTML = cleaned;
    }
    activeBlockElRef.current = null;
    setActiveBlock(null);
    setIsEmpty(!cleaned.replace(/<[^>]+>/g, "").trim());
    onChange(cleaned);
    pushSnapshot(cleaned);
    showTempNote(t("অটো ফরম্যাট ক্লিন সম্পন্ন", "Auto-format clean applied"));
  };

  const flushPendingSnapshot = () => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
      if (editorRef.current && !htmlMode) {
        const clean = sanitizePostHtml(editorRef.current.innerHTML);
        const offset =
          getCaretCharacterOffset(editorRef.current) ?? lastKnownCaretOffsetRef.current;
        pushSnapshot(clean, offset);
      } else if (htmlMode) {
        pushSnapshot(value, null);
      }
    }
  };

  const applyHistoryAt = (targetIndex: number) => {
    const h = historyRef.current;
    if (targetIndex < 0 || targetIndex >= h.items.length) return;
    h.index = targetIndex;
    const entry = h.items[targetIndex] ?? { html: "", caretOffset: null };
    const snapshot = entry.html;
    lastEmittedRef.current = snapshot;

    const editorEl = editorRef.current;
    const prevScrollTop = editorEl?.scrollTop ?? 0;
    const prevWinX = typeof window !== "undefined" ? window.scrollX : 0;
    const prevWinY = typeof window !== "undefined" ? window.scrollY : 0;
    const prevText = editorEl?.textContent ?? "";

    if (editorEl && !htmlMode) {
      editorEl.innerHTML = snapshot;
      const nextText = editorEl.textContent ?? "";
      const restoreOffset =
        entry.caretOffset !== null
          ? Math.min(entry.caretOffset, nextText.length)
          : computeDiffCaretOffset(prevText, nextText);
      lastKnownCaretOffsetRef.current = restoreOffset;
      editorEl.focus({ preventScroll: true });
      restoreCaretCharacterOffset(editorEl, restoreOffset);
      editorEl.scrollTop = prevScrollTop;
    }

    setIsEmpty(!snapshot.replace(/<[^>]+>/g, "").trim());
    onChange(snapshot);
    syncHistoryMeta();
    refreshActiveFormats();

    if (typeof window !== "undefined") {
      if (Math.abs(window.scrollY - prevWinY) > 2 || Math.abs(window.scrollX - prevWinX) > 2) {
        window.scrollTo(prevWinX, prevWinY);
      }
      window.requestAnimationFrame(() => {
        if (editorRef.current && !htmlMode) {
          editorRef.current.scrollTop = prevScrollTop;
        }
        if (Math.abs(window.scrollY - prevWinY) > 2 || Math.abs(window.scrollX - prevWinX) > 2) {
          window.scrollTo(prevWinX, prevWinY);
        }
        syncActiveBlockFromSelection();
      });
    }
  };

  const handleUndo = () => {
    flushPendingSnapshot();
    applyHistoryAt(historyRef.current.index - 1);
  };

  const handleRedo = () => {
    flushPendingSnapshot();
    applyHistoryAt(historyRef.current.index + 1);
  };

  const switchEditorMode = (nextMode: "visual" | "preview" | "html") => {
    setRichMenuOpen(false);
    setActiveBlock(null);
    if (nextMode === editorMode) return;

    if (editorMode === "visual") {
      const current = sanitizePostHtml(editorRef.current?.innerHTML ?? value);
      lastEmittedRef.current = current;
      onChange(current);
      setEditorMode(nextMode);
      return;
    }

    if (editorMode === "html") {
      const sanitized = ensureEditorHtml(value);
      lastEmittedRef.current = sanitized;
      onChange(sanitized);
      pushSnapshot(sanitized);
      setEditorMode(nextMode);
      if (nextMode === "visual") {
        window.requestAnimationFrame(() => {
          if (editorRef.current) {
            editorRef.current.innerHTML = sanitized;
            setIsEmpty(!sanitized.replace(/<[^>]+>/g, "").trim());
          }
        });
      }
      return;
    }

    // Leaving preview mode
    setEditorMode(nextMode);
    if (nextMode === "visual") {
      const sanitized = ensureEditorHtml(value);
      window.requestAnimationFrame(() => {
        if (editorRef.current) {
          editorRef.current.innerHTML = sanitized;
          setIsEmpty(!sanitized.replace(/<[^>]+>/g, "").trim());
        }
      });
    }
  };

  const insertRichBlockHtml = (html: string) => {
    if (visualDisabled || !editorRef.current) return;
    setRichMenuOpen(false);
    editorRef.current.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !editorRef.current.contains(sel.anchorNode)) {
      const range = document.createRange();
      range.selectNodeContents(editorRef.current);
      range.collapse(false);
      sel?.removeAllRanges();
      sel?.addRange(range);
    }

    // Never trap top-level rich containers or grids inside a table cell or another QEP grid/card
    const activeAnchorNode = sel?.anchorNode ?? null;
    const inTable = Boolean(resolveActiveTableContext(editorRef.current, activeAnchorNode));
    const anchorEl =
      activeAnchorNode instanceof Element ? activeAnchorNode : activeAnchorNode?.parentElement;
    const inQepBlock = Boolean(
      anchorEl?.closest(".qep-grid, .qep-box, .qep-section, .qep-callout, .qep-callout-warn, [data-qep]")
    );
    if (inTable || inQepBlock) {
      exitEnclosingRichContainer(editorRef.current, activeAnchorNode);
    }

    const sanitizedSnippet = sanitizePostHtml(html);
    document.execCommand("insertHTML", false, `${sanitizedSnippet}<p><br></p>`);
    emitFromDom(true);
    refreshActiveFormats();
    setActiveTableCtx(resolveActiveTableContext(editorRef.current, window.getSelection()?.anchorNode ?? null));
    syncActiveBlockFromSelection();
  };

  const applyTextAlignment = (align: RichTextAlignment) => {
    if (visualDisabled || !editorRef.current) return;
    editorRef.current.focus();
    const sel = window.getSelection();
    if ((!sel || sel.rangeCount === 0 || !editorRef.current.contains(sel.anchorNode)) && lastEditorRangeRef.current) {
      sel?.removeAllRanges();
      sel?.addRange(lastEditorRangeRef.current);
    }
    if (!applyTextAlignmentToSelection(editorRef.current, align)) {
      const range = document.createRange();
      range.selectNodeContents(editorRef.current);
      range.collapse(false);
      sel?.removeAllRanges();
      sel?.addRange(range);
      applyTextAlignmentToSelection(editorRef.current, align);
    }
    emitFromDom(true);
    refreshActiveFormats();
  };

  const handleInsertPreset = (preset: RichTextBlockPreset) => {
    insertRichBlockHtml(preset.html);
  };

  const handleTableMutation = (action: "add-row" | "del-row" | "add-col") => {
    if (visualDisabled || !editorRef.current) return;
    const ctx =
      resolveActiveTableContext(editorRef.current, window.getSelection()?.anchorNode ?? null) ??
      activeTableCtx;
    if (!ctx) return;

    if (action === "add-row") {
      addTableRowBelow(ctx);
    } else if (action === "del-row") {
      if (!removeActiveTableRow(ctx)) return;
    } else {
      addTableColumnAfter(ctx);
    }

    emitFromDom(true);
    setActiveTableCtx(resolveActiveTableContext(editorRef.current, window.getSelection()?.anchorNode ?? null));
    syncActiveBlockFromSelection();
  };

  const handleExitRichBlock = () => {
    if (visualDisabled || !editorRef.current) return;
    const exited = exitEnclosingRichContainer(
      editorRef.current,
      window.getSelection()?.anchorNode ?? null
    );
    if (exited) {
      emitFromDom(true);
      refreshActiveFormats();
      setActiveTableCtx(null);
      syncActiveBlockFromSelection();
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
    } else if (textClip) {
      const trimmed = textClip.trim();
      const parsedYt = !trimmed.includes("\n") ? parseYouTubeUrl(trimmed) : null;
      if (parsedYt) {
        e.preventDefault();
        document.execCommand(
          "insertHTML",
          false,
          `${buildYouTubeVideoBoxHtml(parsedYt.watchUrl)}<p><br></p>`
        );
        emitFromDom(true);
      } else if (
        !looksLikeHtml(textClip) &&
        /(^#{1,3}\s|^\*\s|^-\s|^\d+\.\s|^>\s|\*\*[^*]+\*\*)/m.test(textClip)
      ) {
        e.preventDefault();
        const converted = sanitizePostHtml(markdownToHtml(textClip));
        document.execCommand("insertHTML", false, converted);
        emitFromDom(true);
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      if (exitEnclosingRichContainer(editorRef.current, window.getSelection()?.anchorNode ?? null)) {
        e.preventDefault();
        e.stopPropagation();
        emitFromDom(true);
        refreshActiveFormats();
        setActiveTableCtx(null);
        syncActiveBlockFromSelection();
        return;
      }
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      e.stopPropagation();
      openLinkPanel();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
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
      <div
        onMouseDown={(e) => e.preventDefault()}
        className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-soft)] bg-[var(--bg-subtle)]/85 px-3 py-2"
      >
        <button
          type="button"
          onClick={() => runCommand("bold")}
          disabled={visualDisabled}
          title="Bold (Ctrl+B)"
          aria-label="Bold"
          className={iconBtnClass(formats.bold, visualDisabled)}
        >
          <Bold className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => runCommand("italic")}
          disabled={visualDisabled}
          title="Italic (Ctrl+I)"
          aria-label="Italic"
          className={iconBtnClass(formats.italic, visualDisabled)}
        >
          <Italic className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => runCommand("underline")}
          disabled={visualDisabled}
          title="Underline (Ctrl+U)"
          aria-label="Underline"
          data-testid="rte-underline-btn"
          className={iconBtnClass(formats.underline, visualDisabled)}
        >
          <Underline className="h-3.5 w-3.5" />
        </button>

        <span className="mx-0.5 h-5 w-px bg-[var(--border-soft)]" />

        <button
          type="button"
          onClick={() => toggleHeading("h1")}
          disabled={visualDisabled}
          title="Heading 1"
          aria-label="Heading 1"
          className={iconBtnClass(formats.h1, visualDisabled)}
        >
          H<sub className="text-[9px] ml-0.5">1</sub>
        </button>

        <button
          type="button"
          onClick={() => toggleHeading("h2")}
          disabled={visualDisabled}
          title="Heading 2"
          aria-label="Heading 2"
          className={iconBtnClass(formats.h2, visualDisabled)}
        >
          H<sub className="text-[9px] ml-0.5">2</sub>
        </button>

        <button
          type="button"
          onClick={() => toggleHeading("h3")}
          disabled={visualDisabled}
          title="Heading 3"
          aria-label="Heading 3"
          className={iconBtnClass(formats.h3, visualDisabled)}
        >
          H<sub className="text-[9px] ml-0.5">3</sub>
        </button>

        <span className="mx-0.5 h-5 w-px bg-[var(--border-soft)]" />

        <button
          type="button"
          onClick={() => runCommand("insertUnorderedList")}
          disabled={visualDisabled}
          title={t("বুলেট তালিকা (Bullet List)", "Bullet List")}
          aria-label="Bullet list"
          className={iconBtnClass(formats.ul, visualDisabled)}
        >
          <List className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => runCommand("insertOrderedList")}
          disabled={visualDisabled}
          title={t("ক্রমবদ্ধ তালিকা (Numbered List)", "Numbered List")}
          aria-label="Numbered list"
          className={iconBtnClass(formats.ol, visualDisabled)}
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={toggleBlockquote}
          disabled={visualDisabled}
          title={t("উদ্ধৃতি (Blockquote — বক্সের ভেতরেও বসানো যাবে)", "Blockquote (works inside Card Box too)")}
          aria-label="Blockquote"
          data-testid="rte-quote-btn"
          className={iconBtnClass(formats.blockquote, visualDisabled)}
        >
          <Quote className="h-3.5 w-3.5" />
        </button>

        <span className="mx-0.5 h-5 w-px bg-[var(--border-soft)]" />

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyTextAlignment("left")}
          disabled={visualDisabled}
          title={t("বাম অ্যালাইনমেন্ট (Left Align)", "Align Left")}
          aria-label="Align Left"
          data-testid="rte-align-left-btn"
          className={iconBtnClass(formats.align === "left", visualDisabled)}
        >
          <AlignLeft className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyTextAlignment("center")}
          disabled={visualDisabled}
          title={t("মাঝে অ্যালাইনমেন্ট (Centered)", "Align Center")}
          aria-label="Align Center"
          data-testid="rte-align-center-btn"
          className={iconBtnClass(formats.align === "center", visualDisabled)}
        >
          <AlignCenter className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyTextAlignment("right")}
          disabled={visualDisabled}
          title={t("ডান অ্যালাইনমেন্ট (Right Align)", "Align Right")}
          aria-label="Align Right"
          data-testid="rte-align-right-btn"
          className={iconBtnClass(formats.align === "right", visualDisabled)}
        >
          <AlignRight className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyTextAlignment("justify")}
          disabled={visualDisabled}
          title={t("জাস্টিফাইড অ্যালাইনমেন্ট (Justified)", "Justify")}
          aria-label="Justify"
          data-testid="rte-align-justify-btn"
          className={iconBtnClass(formats.align === "justify", visualDisabled)}
        >
          <AlignJustify className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => openLinkPanel()}
          title={t("লিঙ্ক তৈরি / এডিট করুন (Ctrl+K)", "Insert or Edit Link (Ctrl+K)")}
          aria-label={t("লিঙ্ক তৈরি করুন", "Insert Link")}
          data-testid="rte-link-btn"
          className={`font-bengali inline-flex h-8 items-center gap-1 rounded-xl border px-2.5 text-xs font-semibold shadow-xs transition-colors cursor-pointer ${
            formats.link || linkPanelOpen
              ? "btn-logo"
              : "border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-emerald-700/40 dark:hover:border-white/40"
          }`}
        >
          <Link2
            className={`h-3.5 w-3.5 ${
              formats.link || linkPanelOpen ? "" : "text-emerald-700 dark:text-[#E0CEBA]"
            }`}
          />
          <span>{t("লিঙ্ক", "Link")}</span>
        </button>

        {!htmlMode && formats.link && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleUnlink}
            title={t("লিঙ্ক সরান (Unlink)", "Remove Link")}
            aria-label={t("লিঙ্ক সরান", "Remove Link")}
            data-testid="rte-unlink-btn"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-rose-500/10 text-rose-700 hover:bg-rose-500/20 dark:bg-rose-950/50 dark:text-rose-200 cursor-pointer transition-colors"
          >
            <Unlink className="h-3.5 w-3.5" />
          </button>
        )}

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={openImagePanel}
          title={t("Cloudinary বা ছবির লিঙ্ক যুক্ত করুন", "Insert Cloudinary or Image Photo")}
          aria-label={t("ছবি যুক্ত করুন", "Insert Photo")}
          data-testid="rte-image-btn"
          className={`font-bengali inline-flex h-8 items-center gap-1 rounded-xl border px-2.5 text-xs font-semibold shadow-xs transition-colors cursor-pointer ${
            imagePanelOpen
              ? "btn-logo"
              : "border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-emerald-700/40 dark:hover:border-white/40"
          }`}
        >
          <ImagePlus
            className={`h-3.5 w-3.5 ${imagePanelOpen ? "" : "text-sky-600 dark:text-[#E0CEBA]"}`}
          />
          <span>{t("ছবি (Cloudinary)", "Photo")}</span>
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={openYouTubePanel}
          title={t("ইউটিউব ভিডিও বক্স যুক্ত করুন", "Insert Playable YouTube Video Box")}
          aria-label={t("ইউটিউব ভিডিও যুক্ত করুন", "Insert YouTube Video")}
          data-testid="rte-youtube-btn"
          className={`font-bengali inline-flex h-8 items-center gap-1 rounded-xl border px-2.5 text-xs font-semibold shadow-xs transition-colors cursor-pointer ${
            youtubePanelOpen
              ? "btn-logo"
              : "border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-rose-500/45 dark:hover:border-white/40"
          }`}
        >
          <PlaySquare
            className={`h-3.5 w-3.5 ${youtubePanelOpen ? "" : "text-rose-600 dark:text-[#E0CEBA]"}`}
          />
          <span>{t("ইউটিউব ভিডিও", "YouTube")}</span>
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={insertCardBox}
          disabled={visualDisabled}
          title={t("কার্ড বক্স যুক্ত করুন (বক্সের ভেতরেও আরেকটি বক্স করা যাবে)", "Insert Card Box (works inside another box too)")}
          data-testid="rte-card-btn"
          className="font-bengali inline-flex h-8 items-center gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] shadow-xs hover:border-emerald-700/40 dark:hover:border-white/40 disabled:opacity-40 cursor-pointer transition-colors"
        >
          <LayoutGrid className="h-3.5 w-3.5 text-emerald-700 dark:text-[#E0CEBA]" />
          <span>{t("কার্ড বক্স", "Card Box")}</span>
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          disabled={visualDisabled}
          onClick={() => {
            const preset = RICH_TEXT_BLOCK_PRESETS.find((p) => p.id === "columns_2");
            if (preset) handleInsertPreset(preset);
          }}
          data-testid="rte-quick-col2-btn"
          title={t("পাশাপাশি ২ কলাম বক্স", "Insert 2-Column Grid")}
          className="font-bengali inline-flex h-8 items-center gap-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] shadow-xs hover:border-emerald-700/40 dark:hover:border-white/40 disabled:opacity-40 cursor-pointer transition-colors"
        >
          <Columns2 className="h-3.5 w-3.5 text-emerald-700 dark:text-[#E0CEBA]" />
          <span>{t("২ কলাম", "2 Columns")}</span>
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          disabled={visualDisabled}
          onClick={() => {
            const preset = RICH_TEXT_BLOCK_PRESETS.find((p) => p.id === "nested_rows_card");
            if (preset) handleInsertPreset(preset);
          }}
          data-testid="rte-quick-nested-btn"
          title={t("কার্ডের ভেতরে সাজানো সারি", "Insert Nested Rows Card")}
          className="font-bengali inline-flex h-8 items-center gap-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] shadow-xs hover:border-emerald-700/40 dark:hover:border-white/40 disabled:opacity-40 cursor-pointer transition-colors"
        >
          <Rows3 className="h-3.5 w-3.5 text-emerald-700 dark:text-[#E0CEBA]" />
          <span>{t("নেস্টেড রো", "Nested Row")}</span>
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          disabled={visualDisabled}
          onClick={() => {
            const preset = RICH_TEXT_BLOCK_PRESETS.find((p) => p.id === "comparison_table");
            if (preset) handleInsertPreset(preset);
          }}
          data-testid="rte-quick-table-btn"
          title={t("শব্দ/তুলনামূলক টেবিল", "Insert Comparison Table")}
          className="font-bengali inline-flex h-8 items-center gap-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] shadow-xs hover:border-emerald-700/40 dark:hover:border-white/40 disabled:opacity-40 cursor-pointer transition-colors"
        >
          <Table2 className="h-3.5 w-3.5 text-emerald-700 dark:text-[#E0CEBA]" />
          <span>{t("টেবিল", "Table")}</span>
        </button>

        {!visualDisabled && (
          <RichBlockMenu
            open={richMenuOpen}
            onToggleOpen={() => setRichMenuOpen((v) => !v)}
            onInsertPreset={handleInsertPreset}
            lang={lang === "en" ? "en" : "bn"}
          />
        )}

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

        <div className="ml-auto inline-flex items-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-0.5 shadow-xs">
          <button
            type="button"
            data-testid="rte-mode-visual"
            onClick={() => switchEditorMode("visual")}
            className={`font-bengali inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
              editorMode === "visual"
                ? "btn-logo"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <span>{t("ভিজ্যুয়াল", "Visual")}</span>
          </button>
          <button
            type="button"
            data-testid="rte-mode-preview"
            onClick={() => switchEditorMode("preview")}
            className={`font-bengali inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
              editorMode === "preview"
                ? "btn-logo"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Eye className="h-3 w-3" />
            <span>{t("প্রিভিউ", "Preview")}</span>
          </button>
          <button
            type="button"
            data-testid="rte-mode-html"
            onClick={() => switchEditorMode("html")}
            className={`font-bengali inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
              editorMode === "html"
                ? "btn-logo"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Code2 className="h-3 w-3" />
            <span>{t("HTML কোড", "HTML")}</span>
          </button>
        </div>
      </div>

      {/* Contextual Table Controls Bar */}
      {!visualDisabled && activeTableCtx && (
        <div
          data-testid="rte-table-controls"
          onMouseDown={(e) => e.preventDefault()}
          className="flex flex-wrap items-center gap-1.5 border-b border-emerald-700/20 bg-emerald-700/[0.06] px-3.5 py-1.5 text-xs dark:border-[#E0CEBA]/20 dark:bg-white/[0.05]"
        >
          <span className="font-bengali mr-1 inline-flex items-center gap-1 font-bold text-emerald-900 dark:text-[#E0CEBA]">
            <Table2 className="h-3.5 w-3.5" />
            <span>{t("টেবিল কন্ট্রোল:", "Table:")}</span>
          </span>
          <button
            type="button"
            data-testid="rte-table-add-row"
            onClick={() => handleTableMutation("add-row")}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-semibold hover:border-emerald-700/40 cursor-pointer"
          >
            <Plus className="h-3 w-3 text-emerald-700 dark:text-[#E0CEBA]" />
            <span>{t("সারি", "Row")}</span>
          </button>
          <button
            type="button"
            data-testid="rte-table-del-row"
            onClick={() => handleTableMutation("del-row")}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-semibold hover:border-rose-500/40 cursor-pointer"
          >
            <Minus className="h-3 w-3 text-rose-600 dark:text-amber-300" />
            <span>{t("সারি", "Row")}</span>
          </button>
          <button
            type="button"
            data-testid="rte-table-add-col"
            onClick={() => handleTableMutation("add-col")}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-semibold hover:border-emerald-700/40 cursor-pointer"
          >
            <Plus className="h-3 w-3 text-emerald-700 dark:text-[#E0CEBA]" />
            <span>{t("কলাম", "Col")}</span>
          </button>
          <button
            type="button"
            data-testid="rte-exit-block-btn"
            onClick={handleExitRichBlock}
            className="ml-auto inline-flex items-center gap-1 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:border-emerald-700/40 dark:text-[#E0CEBA] cursor-pointer"
          >
            <CornerDownLeft className="h-3 w-3" />
            <span>{t("টেবিল থেকে নিচে বের হন", "Exit Table Below")}</span>
          </button>
        </div>
      )}

      {/* Non-Overlapping Docked Link Builder Bar */}
      {linkPanelOpen && (
        <div
          data-testid="rte-link-panel"
          className="border-b border-[var(--border-soft)] bg-[var(--bg-surface)] px-3.5 py-3 space-y-2.5"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              setLinkPanelOpen(false);
            } else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) {
              e.preventDefault();
              handleApplyLink();
            }
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bengali text-xs font-bold text-emerald-800 dark:text-[#E0CEBA]">
              <Link2 className="h-3.5 w-3.5" />
              <span>
                {linkEditingExistingRef.current
                  ? t("লিঙ্ক এডিট করুন", "Edit Link")
                  : t("নতুন লিঙ্ক যুক্ত করুন", "Insert Hyperlink")}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setLinkPanelOpen(false)}
              aria-label={t("বন্ধ করুন", "Close link panel")}
              className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label className="font-bengali mb-1 block text-[11px] font-semibold text-[var(--text-secondary)]">
                {t("প্রদর্শিত লেখা (Link Text)", "Display Text")}
              </label>
              <input
                type="text"
                value={linkTextInput}
                onChange={(e) => setLinkTextInput(e.target.value)}
                placeholder={t("যেমন: সূরা আল-ফাতিহা পড়ুন", "e.g. Read Surah Al-Fatihah")}
                data-testid="rte-link-text-input"
                className="font-bengali w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:border-emerald-700 dark:focus:border-[#E0CEBA] focus:outline-none"
              />
            </div>
            <div>
              <label className="font-bengali mb-1 block text-[11px] font-semibold text-[var(--text-secondary)]">
                {t("লিঙ্ক / URL *", "Link URL *")}
              </label>
              <input
                ref={linkUrlInputRef}
                type="text"
                value={linkUrlInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setLinkUrlInput(val);
                  if (linkError) setLinkError(null);
                  if (/^https?:\/\//i.test(val.trim())) {
                    setLinkNewTab(true);
                  } else if (val.trim().startsWith("/") || val.trim().startsWith("#")) {
                    setLinkNewTab(false);
                  }
                }}
                placeholder={t("https://... অথবা /surah/2?ayah=255", "https://... or /surah/2?ayah=255")}
                data-testid="rte-link-url-input"
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:border-emerald-700 dark:focus:border-[#E0CEBA] focus:outline-none"
              />
            </div>
          </div>

          {linkError && (
            <p className="font-bengali text-[11px] font-medium text-rose-600 dark:text-amber-300">
              {linkError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <label className="font-bengali inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={linkNewTab}
                onChange={(e) => setLinkNewTab(e.target.checked)}
                data-testid="rte-link-newtab-checkbox"
                className="rounded border-[var(--border-soft)] accent-emerald-700"
              />
              <span>{t("নতুন ট্যাবে খুলুন (Open in new tab)", "Open in new tab")}</span>
            </label>

            <div className="flex flex-wrap items-center gap-1.5">
              {!htmlMode && linkEditingExistingRef.current && (
                <button
                  type="button"
                  onClick={handleUnlink}
                  data-testid="rte-link-remove-btn"
                  className="font-bengali inline-flex items-center gap-1 rounded-xl bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-500/20 dark:bg-rose-950/50 dark:text-rose-200 cursor-pointer"
                >
                  <Unlink className="h-3.5 w-3.5" />
                  <span>{t("লিঙ্ক সরান", "Remove Link")}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setLinkPanelOpen(false)}
                className="font-bengali rounded-xl border border-[var(--border-soft)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                {t("বাতিল", "Cancel")}
              </button>
              <button
                type="button"
                onClick={handleApplyLink}
                data-testid="rte-link-apply-btn"
                className="btn-logo font-bengali inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs"
              >
                <Check className="h-3.5 w-3.5" />
                <span>
                  {linkEditingExistingRef.current
                    ? t("আপডেট করুন", "Update Link")
                    : t("লিঙ্ক যুক্ত করুন", "Insert Link")}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Docked Cloudinary Photo Insertion Bar */}
      {imagePanelOpen && (
        <div
          data-testid="rte-image-panel"
          className="border-b border-[var(--border-soft)] bg-[var(--bg-surface)] px-3.5 py-3 space-y-2.5"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              setImagePanelOpen(false);
            } else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) {
              e.preventDefault();
              handleInsertImage();
            }
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bengali text-xs font-bold text-emerald-800 dark:text-[#E0CEBA]">
              <ImagePlus className="h-3.5 w-3.5 text-sky-600 dark:text-[#E0CEBA]" />
              <span>{t("Cloudinary / ছবির লিঙ্ক যুক্ত করুন", "Insert Photo / Cloudinary Image URL")}</span>
            </div>
            <button
              type="button"
              onClick={() => setImagePanelOpen(false)}
              aria-label={t("বন্ধ করুন", "Close image panel")}
              className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <CloudinaryQuickTool
            compact
            onUploadedUrl={(url) => {
              setImageUrlInput(url);
              setImageError(null);
            }}
          />

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label className="font-bengali mb-1 block text-[11px] font-semibold text-[var(--text-secondary)]">
                {t("ছবির লিঙ্ক (Cloudinary URL) *", "Image / Cloudinary URL *")}
              </label>
              <input
                ref={imageUrlInputRef}
                type="url"
                value={imageUrlInput}
                onChange={(e) => {
                  setImageUrlInput(e.target.value);
                  if (imageError) setImageError(null);
                }}
                placeholder="https://res.cloudinary.com/..."
                data-testid="rte-image-url-input"
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="font-bengali mb-1 block text-[11px] font-semibold text-[var(--text-secondary)]">
                {t("ছবির ক্যাপশন / বিবরণ (ঐচ্ছিক)", "Caption / Alt Text (optional)")}
              </label>
              <input
                type="text"
                value={imageAltInput}
                onChange={(e) => setImageAltInput(e.target.value)}
                placeholder={t("ছবির নিচে ক্যাপশন দেখাবে...", "Optional photo caption...")}
                data-testid="rte-image-alt-input"
                className="font-bengali w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          {normalizePostImageSrc(imageUrlInput) && (
            <div className="flex items-center gap-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/70 p-2">
              <img
                src={normalizePostImageSrc(imageUrlInput) ?? ""}
                alt={imageAltInput || "Preview"}
                className="h-14 w-20 rounded-lg object-cover border border-[var(--border-soft)]"
              />
              <span className="font-bengali text-[11px] text-[var(--text-secondary)]">
                {t("প্রিভিউ প্রস্তুত — পোস্টে বসাতে নিচের বাটনে চাপুন", "Preview ready — click Insert to add into post")}
              </span>
            </div>
          )}

          {imageError && (
            <p className="font-bengali text-[11px] font-medium text-rose-600 dark:text-amber-300">
              {imageError}
            </p>
          )}

          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setImagePanelOpen(false)}
              className="font-bengali rounded-xl border border-[var(--border-soft)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              {t("বাতিল", "Cancel")}
            </button>
            <button
              type="button"
              onClick={handleInsertImage}
              data-testid="rte-image-apply-btn"
              className="btn-logo font-bengali inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{t("পোস্টে ছবি বসান", "Insert Photo")}</span>
            </button>
          </div>
        </div>
      )}

      {/* Docked YouTube Video Box Insertion Bar */}
      {youtubePanelOpen && (
        <div
          data-testid="rte-youtube-panel"
          className="border-b border-[var(--border-soft)] bg-[var(--bg-surface)] px-3.5 py-3 space-y-2.5"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              setYoutubePanelOpen(false);
            } else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) {
              e.preventDefault();
              handleInsertYouTube();
            }
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bengali text-xs font-bold text-rose-700 dark:text-[#E0CEBA]">
              <PlaySquare className="h-3.5 w-3.5 text-rose-600 dark:text-[#E0CEBA]" />
              <span>
                {t(
                  "ইউটিউব ভিডিও লিঙ্ক দিন (আমাদের সাইটে প্লে হবে + ইউটিউবে যাওয়ার বাটন থাকবে)",
                  "Insert YouTube Video (Plays in box here + Watch on YouTube button)"
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setYoutubePanelOpen(false)}
              aria-label={t("বন্ধ করুন", "Close YouTube panel")}
              className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label className="font-bengali mb-1 block text-[11px] font-semibold text-[var(--text-secondary)]">
                {t("ইউটিউব ভিডিও লিঙ্ক *", "YouTube Video URL *")}
              </label>
              <input
                ref={youtubeUrlInputRef}
                type="url"
                value={youtubeUrlInput}
                onChange={(e) => {
                  setYoutubeUrlInput(e.target.value);
                  if (youtubeError) setYoutubeError(null);
                }}
                placeholder="https://www.youtube.com/watch?v=... বা https://youtu.be/..."
                data-testid="rte-youtube-url-input"
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:border-rose-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="font-bengali mb-1 block text-[11px] font-semibold text-[var(--text-secondary)]">
                {t("ভিডিওর শিরোনাম / বিবরণ (ঐচ্ছিক)", "Video Title / Caption (optional)")}
              </label>
              <input
                type="text"
                value={youtubeCaptionInput}
                onChange={(e) => setYoutubeCaptionInput(e.target.value)}
                placeholder={t("ভিডিও বক্সে শিরোনাম দেখাবে...", "Optional title under video...")}
                data-testid="rte-youtube-title-input"
                className="font-bengali w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:border-rose-500 focus:outline-none"
              />
            </div>
          </div>

          {(() => {
            const yt = parseYouTubeUrl(youtubeUrlInput);
            if (!yt) return null;
            return (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/70 p-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={yt.thumbnailUrl}
                    alt="YouTube preview"
                    className="h-12 w-20 rounded-lg object-cover border border-[var(--border-soft)]"
                  />
                  <div className="text-[11px]">
                    <div className="font-semibold text-emerald-700 dark:text-[#E0CEBA]">
                      ✓ YouTube ID: {yt.videoId}
                    </div>
                    <div className="font-bengali text-[var(--text-secondary)]">
                      {t("সাইটের ভেতরে ভিডিও বক্সে প্লে হবে", "Will embed neatly in article")}
                    </div>
                  </div>
                </div>
                <a
                  href={yt.watchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-rose-500/40"
                >
                  <span>{t("ইউটিউবে যাচাই", "Open on YouTube")}</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            );
          })()}

          {youtubeError && (
            <p className="font-bengali text-[11px] font-medium text-rose-600 dark:text-amber-300">
              {youtubeError}
            </p>
          )}

          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setYoutubePanelOpen(false)}
              className="font-bengali rounded-xl border border-[var(--border-soft)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              {t("বাতিল", "Cancel")}
            </button>
            <button
              type="button"
              onClick={handleInsertYouTube}
              data-testid="rte-youtube-apply-btn"
              className="btn-logo font-bengali inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{t("ভিডিও বক্স বসান", "Insert Video Box")}</span>
            </button>
          </div>
        </div>
      )}

      {/* Editor Body */}
      <div className="relative bg-[var(--bg-canvas)]">
        {previewMode ? (
          <div
            data-testid="rte-preview-pane"
            className="min-h-[340px] max-h-[580px] overflow-y-auto px-5 py-4 bg-[var(--bg-canvas)]"
          >
            {value.trim() ? (
              <MarkdownRenderer content={value} />
            ) : (
              <p className="font-bengali text-sm text-[var(--text-secondary)]">
                {t("প্রিভিউ দেখার জন্য এখনো কোনো লেখা যুক্ত করা হয়নি।", "No content to preview yet.")}
              </p>
            )}
          </div>
        ) : htmlMode ? (
          <textarea
            ref={htmlTextareaRef}
            rows={15}
            value={value}
            onChange={(e) => {
              const nextVal = e.target.value;
              lastEmittedRef.current = nextVal;
              onChange(nextVal);
              if (debounceTimerRef.current !== null) {
                window.clearTimeout(debounceTimerRef.current);
              }
              debounceTimerRef.current = window.setTimeout(() => {
                pushSnapshot(nextVal);
                debounceTimerRef.current = null;
              }, 420);
            }}
            placeholder={t("<p>এখানে HTML লিখুন...</p>", "<p>Write HTML here...</p>")}
            className="w-full min-h-[340px] bg-[var(--bg-canvas)] p-4 pb-16 text-xs sm:text-sm font-mono text-[var(--text-primary)] focus:outline-none resize-y"
          />
        ) : (
          <div
            ref={editorBodyRef}
            onMouseLeave={() => {
              const sel = window.getSelection();
              const caretBlock = resolveSpecialBlock(sel?.anchorNode ?? null);
              if (!caretBlock) {
                activeBlockElRef.current = null;
                setActiveBlock(null);
              }
            }}
            className="relative bg-[var(--bg-canvas)]"
          >
          {isEmpty && (
            <div className="font-bengali pointer-events-none absolute left-5 top-4 text-sm text-[var(--text-secondary)]/65">
              {effectivePlaceholder}
            </div>
          )}

          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onInput={() => {
              emitFromDom(false);
              window.requestAnimationFrame(() =>
                syncActiveBlockPosition(activeBlockElRef.current)
              );
            }}
            onCompositionEnd={() => emitFromDom(false)}
            onBlur={() => emitFromDom(true)}
            onPaste={handlePaste}
            onKeyDown={handleKeyDown}
            onKeyUp={refreshActiveFormats}
            onMouseUp={refreshActiveFormats}
            onClick={(e) => {
              if (e.target instanceof Element && e.target.closest("a")) {
                e.preventDefault();
              }
              refreshActiveFormats();
            }}
            onScroll={() => syncActiveBlockPosition(activeBlockElRef.current)}
            onMouseMove={(e) => {
              const sel = window.getSelection();
              const caretBlock = resolveSpecialBlock(sel?.anchorNode ?? null);
              if (caretBlock) return;
              const hovered = resolveSpecialBlock(e.target as Node);
              if (hovered && hovered !== activeBlockElRef.current) {
                syncActiveBlockPosition(hovered);
              }
            }}
            aria-label="Article Rich Text Editor"
            className="article-prose font-bengali min-h-[340px] max-h-[580px] overflow-y-auto px-5 py-4 text-base text-[var(--text-primary)] focus:outline-none"
          />

          {/* Non-blocking dashed highlight outline around active/hovered Blockquote or Card Box */}
          {activeBlock && (
            <div
              aria-hidden="true"
              style={{
                top: `${activeBlock.boxTop}px`,
                left: `${activeBlock.boxLeft}px`,
                width: `${activeBlock.boxWidth}px`,
                height: `${activeBlock.boxHeight}px`,
              }}
              className={`pointer-events-none absolute z-10 rounded-xl border border-dashed ${
                activeBlock.kind === "card"
                  ? "border-emerald-600/65 dark:border-[#E0CEBA]/55"
                  : "border-amber-500/75 dark:border-[#E0CEBA]/55"
              }`}
            />
          )}
          </div>
        )}
      </div>

      {/* Docked Non-Overlapping Contextual Block & Quick Actions Bar */}
      <div
        onMouseDown={(e) => e.preventDefault()}
        onPointerDown={(e) => e.preventDefault()}
        className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-soft)]/70 bg-[var(--bg-subtle)]/65 px-3 py-1.5"
      >
        {!visualDisabled && activeBlock ? (
          <div
            data-testid="block-inline-actions"
            className="flex flex-wrap items-center gap-1"
          >
            <span
              className={`font-bengali mr-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                activeBlock.kind === "card"
                  ? "bg-emerald-700/12 text-emerald-800 dark:bg-white/15 dark:text-[#E0CEBA]"
                  : activeBlock.kind === "video"
                    ? "bg-rose-500/15 text-rose-800 dark:bg-white/15 dark:text-[#E0CEBA]"
                    : activeBlock.kind === "image"
                      ? "bg-sky-500/15 text-sky-800 dark:bg-white/15 dark:text-[#E0CEBA]"
                      : "bg-amber-500/15 text-amber-800 dark:bg-white/15 dark:text-[#E0CEBA]"
              }`}
            >
              {activeBlock.kind === "card"
                ? t("কার্ড বক্স", "Card Box")
                : activeBlock.kind === "video"
                  ? t("ইউটিউব ভিডিও", "YouTube Video")
                  : activeBlock.kind === "image"
                    ? t("ছবি", "Photo")
                    : t("উদ্ধৃতি", "Quote")}
            </span>

            <button
              type="button"
              onClick={handleUndo}
              disabled={!historyMeta.canUndo}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              data-testid="block-undo-btn"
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
              data-testid="block-redo-btn"
              className={iconBtnClass(false, !historyMeta.canRedo)}
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>

            <span className="h-4 w-px bg-[var(--border-soft)]" />

            {(activeBlock.kind === "card" || activeBlock.kind === "blockquote") && (
              <button
                type="button"
                onClick={() => insertSpecialBlock(activeBlock.kind as "card" | "blockquote", activeBlockElRef.current)}
                title={
                  activeBlock.kind === "card"
                    ? t("নিচে আরেকটি কার্ড বক্স যোগ করুন", "Add another Card Box below")
                    : t("নিচে আরেকটি উদ্ধৃতি যোগ করুন", "Add another Blockquote below")
                }
                data-testid="block-add-another-btn"
                className="font-bengali inline-flex h-7 items-center gap-1 rounded-lg bg-emerald-700/10 px-2 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-700/20 dark:bg-white/15 dark:text-[#E0CEBA] dark:hover:bg-white/25 cursor-pointer transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>
                  {activeBlock.kind === "card"
                    ? t("আরেকটা কার্ড", "Add Card")
                    : t("আরেকটা উদ্ধৃতি", "Add Quote")}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={handleExitActiveBlock}
              title={t("বক্সের বাইরে নিচে সাধারণ লাইন লিখুন", "Write normal paragraph below")}
              aria-label={t("বক্সের নিচে লিখুন", "Exit to paragraph below")}
              data-testid="block-exit-after-btn"
              className="font-bengali inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-black/5 hover:text-[var(--text-primary)] dark:hover:bg-white/10 cursor-pointer transition-colors"
            >
              <CornerDownLeft className="h-3 w-3" />
              <span className="hidden sm:inline">{t("বাইরে লিখুন", "Below")}</span>
            </button>

            <button
              type="button"
              onClick={handleDeleteActiveBlock}
              title={
                activeBlock.kind === "card"
                  ? t("এই কার্ড বক্সটি মুছে ফেলুন", "Delete this Card Box")
                  : t("এই উদ্ধৃতিটি মুছে ফেলুন", "Delete this Blockquote")
              }
              aria-label={t("মুছে ফেলুন", "Delete block")}
              data-testid="block-delete-btn"
              className="font-bengali inline-flex h-7 items-center gap-1 rounded-lg bg-rose-500/10 px-2 text-[11px] font-semibold text-rose-700 hover:bg-rose-500/20 dark:bg-rose-950/50 dark:text-rose-200 dark:hover:bg-rose-900/60 cursor-pointer transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t("মুছুন", "Delete")}</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => insertSpecialBlock("blockquote")}
              title={t("উদ্ধৃতি (Blockquote) যোগ করুন", "Add Blockquote")}
              data-testid="editor-box-add-quote"
              className="font-bengali inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-amber-800 hover:bg-amber-500/15 dark:text-[#E0CEBA] dark:hover:bg-white/10 cursor-pointer"
            >
              <Quote className="h-3 w-3" />
              <span>+ {t("উদ্ধৃতি", "Quote")}</span>
            </button>
            <button
              type="button"
              onClick={() => insertSpecialBlock("card")}
              title={t("কার্ড বক্স যোগ করুন", "Add Card Box")}
              data-testid="editor-box-add-card"
              className="font-bengali inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-700/15 dark:text-[#E0CEBA] dark:hover:bg-white/10 cursor-pointer"
            >
              <LayoutGrid className="h-3 w-3" />
              <span>+ {t("কার্ড", "Card")}</span>
            </button>
            {!htmlMode && activeAnchorHref && (
              <>
                <span className="h-4 w-px bg-[var(--border-soft)]" />
                <div
                  data-testid="anchor-inline-actions"
                  className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-emerald-700/10 px-2 py-0.5 text-[11px] dark:bg-white/10"
                >
                  <Link2 className="h-3 w-3 shrink-0 text-emerald-700 dark:text-[#E0CEBA]" />
                  <span className="max-w-[160px] truncate text-emerald-900 dark:text-[#E0CEBA] font-medium">
                    {activeAnchorHref}
                  </span>
                  <button
                    type="button"
                    onClick={() => openLinkPanel(activeAnchorElRef.current)}
                    className="font-bengali rounded px-1.5 py-0.5 font-semibold text-emerald-800 hover:bg-emerald-700/15 dark:text-[#E0CEBA] dark:hover:bg-white/15 cursor-pointer"
                  >
                    {t("এডিট", "Edit")}
                  </button>
                  <a
                    href={activeAnchorHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={t("নতুন ট্যাবে খুলুন", "Open in new tab")}
                    className="rounded p-0.5 text-emerald-700 hover:bg-emerald-700/15 dark:text-[#E0CEBA] cursor-pointer"
                  >
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <button
                    type="button"
                    onClick={handleUnlink}
                    className="font-bengali rounded px-1.5 py-0.5 font-semibold text-rose-700 hover:bg-rose-500/15 dark:text-rose-200 cursor-pointer"
                  >
                    {t("সরান", "Unlink")}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        <div
          data-testid="editor-canvas-quick-actions"
          className="ml-auto flex items-center gap-1"
        >
          <button
            type="button"
            onClick={handleUndo}
            disabled={!historyMeta.canUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            data-testid="editor-box-undo"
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
            data-testid="editor-box-redo"
            className={iconBtnClass(false, !historyMeta.canRedo)}
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          {!visualDisabled && activeBlock && (
            <>
              <span className="h-4 w-px bg-[var(--border-soft)]" />
              <button
                type="button"
                onClick={handleDeleteActiveBlock}
                title={t("সক্রিয় বক্সটি মুছে ফেলুন", "Delete active block")}
                aria-label={t("বক্স মুছুন", "Delete block")}
                data-testid="editor-box-delete-block"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-rose-500/10 text-rose-700 hover:bg-rose-500/20 dark:bg-rose-950/50 dark:text-rose-200 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Footer Status Bar */}
      <div className="flex items-center justify-between border-t border-[var(--border-soft)]/70 bg-[var(--bg-subtle)]/40 px-3.5 py-1.5 text-[11px] text-[var(--text-secondary)]">
        <span className="font-bengali">
          {previewMode
            ? t(
                "লাইভ প্রিভিউ মোড • পাঠকদের স্ক্রিনে লেখাটি ঠিক এভাবেই দেখা যাবে",
                "Live Preview Mode • Readers see this exact layout"
              )
            : htmlMode
              ? t(
                  "HTML সোর্স মোড • সেভ করার আগে প্রিভিউ বা ভিজ্যুয়াল এডিটর দেখে নিতে পারেন",
                  "HTML Source Mode • Switch to Visual or Preview before saving"
                )
              : t(
                  "ভিজ্যুয়াল এডিটর • কলাম/বক্স/টেবিল থেকে বের হতে Ctrl+Enter চাপুন",
                  "Visual Editor • Press Ctrl+Enter to exit active box or table"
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
