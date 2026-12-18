import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { looksLikeHtml, normalizePostLinkHref, sanitizePostHtml } from "../../shared/post-html";
import { useApp } from "../context/AppContext";
import {
  instantTranslateBnToEnCached as instantTranslateBnToEn,
  instantTranslateHtmlToEnCached as instantTranslateHtmlToEn,
  useTranslationVersion,
} from "../lib/translate-runtime";

function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts = text.split(/(\[[^\]\n]+\]\([^)\s]+\)|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    const linkMatch = /^\[([^\]\n]+)\]\(([^)\s]+)\)$/.exec(part);
    if (linkMatch) {
      const [, label, rawUrl] = linkMatch;
      const normalized = normalizePostLinkHref(rawUrl);
      if (normalized) {
        if (normalized.startsWith("/")) {
          return (
            <Link key={idx} to={normalized} className="font-medium text-emerald-700 dark:text-[#E0CEBA] underline underline-offset-2">
              {label}
            </Link>
          );
        }
        return (
          <a
            key={idx}
            href={normalized}
            target={/^https?:\/\//i.test(normalized) ? "_blank" : undefined}
            rel={/^https?:\/\//i.test(normalized) ? "noopener noreferrer" : undefined}
            className="font-medium text-emerald-700 dark:text-[#E0CEBA] underline underline-offset-2"
          >
            {label}
          </a>
        );
      }
      return <React.Fragment key={idx}>{label}</React.Fragment>;
    }
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-[var(--text-primary)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-sm font-mono text-emerald-700 dark:text-[#E0CEBA]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function MarkdownRenderer({ content }: { content: string }) {
  useTranslationVersion();
  const { lang } = useApp();
  const navigate = useNavigate();

  if (looksLikeHtml(content)) {
    const cleanHtml = sanitizePostHtml(content);
    const renderedHtml = lang === "en" ? instantTranslateHtmlToEn(cleanHtml) : cleanHtml;
    return (
      <div
        className="article-prose font-bengali text-[15.5px] sm:text-[17px] leading-[1.8] text-[var(--text-secondary)]"
        onClick={(e) => {
          const anchor = e.target instanceof Element ? e.target.closest("a") : null;
          if (!anchor) return;
          const href = anchor.getAttribute("href") ?? "";
          const target = anchor.getAttribute("target");
          if (
            href.startsWith("/") &&
            target !== "_blank" &&
            !e.metaKey &&
            !e.ctrlKey &&
            !e.shiftKey &&
            !e.altKey
          ) {
            e.preventDefault();
            navigate(href);
          }
        }}
        dangerouslySetInnerHTML={{ __html: renderedHtml }}
      />
    );
  }

  const effectiveContent = lang === "en" ? instantTranslateBnToEn(content) : content;
  const lines = effectiveContent.split(/\r?\n/);
  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();

    if (!line) {
      i++;
      continue;
    }

    if (line === "---" || line === "***") {
      elements.push(<hr key={i} className="my-6 border-[var(--border-soft)]" />);
      i++;
      continue;
    }

    if (line.startsWith("### ")) {
      elements.push(
        <h3
          key={i}
          className="mt-6 mb-2 text-lg font-bold text-[var(--text-primary)] font-bengali"
        >
          {renderInlineFormatting(line.slice(4))}
        </h3>
      );
      i++;
      continue;
    }

    if (line.startsWith("## ")) {
      elements.push(
        <h2
          key={i}
          className="mt-8 mb-3 text-2xl font-bold text-emerald-800 dark:text-[#E0CEBA] font-bengali"
        >
          {renderInlineFormatting(line.slice(3))}
        </h2>
      );
      i++;
      continue;
    }

    if (line.startsWith("# ")) {
      elements.push(
        <h1
          key={i}
          className="mt-6 mb-4 text-3xl font-bold text-[var(--text-primary)] font-bengali"
        >
          {renderInlineFormatting(line.slice(2))}
        </h1>
      );
      i++;
      continue;
    }

    if (line.startsWith("> ")) {
      elements.push(
        <blockquote
          key={i}
          className="my-4 border-l-4 border-amber-500 dark:border-[#E0CEBA]/50 bg-[var(--bg-subtle)]/70 px-4 py-3 italic text-[var(--text-secondary)] rounded-r-xl"
        >
          {renderInlineFormatting(line.slice(2))}
        </blockquote>
      );
      i++;
      continue;
    }

    if (line.startsWith("- ") || line.startsWith("* ")) {
      const items: string[] = [];
      while (i < lines.length && (lines[i].trim().startsWith("- ") || lines[i].trim().startsWith("* "))) {
        items.push(lines[i].trim().slice(2));
        i++;
      }
      elements.push(
        <ul key={`ul-${i}`} className="my-3 list-disc pl-6 space-y-1.5 text-[var(--text-secondary)]">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineFormatting(item)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i++;
      }
      elements.push(
        <ol key={`ol-${i}`} className="my-3 list-decimal pl-6 space-y-1.5 text-[var(--text-secondary)]">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineFormatting(item)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    elements.push(
      <p key={i} className="my-3 leading-relaxed text-[var(--text-secondary)] font-bengali">
        {renderInlineFormatting(line)}
      </p>
    );
    i++;
  }

  return <div className="max-w-full break-words space-y-1 text-[15.5px] sm:text-[17px] leading-[1.8]">{elements}</div>;
}
