export const HAS_BENGALI_RE = /[\u0980-\u09FF]/;
export const TRANSLATE_CHUNK_THRESHOLD = 4500;

/**
 * Splits long article HTML cleanly on top-level block closing tags (`</p>`, `</h3>`, `</ul>`, etc.)
 * so long articles translate in parallel ~4KB chunks with zero truncation or payload cap errors.
 */
export function splitHtmlIntoBlocks(html: string, targetChars = 4000): string[] {
  const parts = html.split(/(<\/(?:p|h[1-6]|li|ul|ol|blockquote|div|pre|table)>|<hr\s*\/?>)/gi);
  const blocks: string[] = [];
  let buf = "";

  for (let i = 0; i < parts.length; i++) {
    const piece = parts[i];
    if (!piece) continue;
    if (buf.length > 0 && buf.length + piece.length > targetChars && piece.startsWith("</")) {
      buf += piece;
      blocks.push(buf);
      buf = "";
    } else if (buf.length > targetChars && !piece.startsWith("</")) {
      blocks.push(buf);
      buf = piece;
    } else {
      buf += piece;
    }
  }
  if (buf) blocks.push(buf);
  return blocks.length > 0 ? blocks : [html];
}

/**
 * Splits long plain or Markdown text cleanly at line/paragraph boundaries so
 * multi-minute Markdown articles translate cleanly without losing structure.
 */
export function splitTextIntoBlocks(text: string, targetChars = 3500): string[] {
  const normalized = text.replace(/\r\n/g, "\n");
  if (normalized.length <= targetChars) {
    return [normalized];
  }

  const lines = normalized.split("\n");
  const blocks: string[] = [];
  let buf = "";

  const pushPiece = (piece: string) => {
    if (!buf) {
      buf = piece;
    } else if (buf.length + 1 + piece.length <= targetChars) {
      buf += `\n${piece}`;
    } else {
      blocks.push(buf);
      buf = piece;
    }
  };

  for (const line of lines) {
    if (line.length <= targetChars) {
      pushPiece(line);
      continue;
    }
    const sentences = line.split(/(?<=[।.!?])\s+/);
    let sentBuf = "";
    for (const s of sentences) {
      if (s.length > targetChars) {
        if (sentBuf) {
          pushPiece(sentBuf);
          sentBuf = "";
        }
        for (let i = 0; i < s.length; i += targetChars) {
          pushPiece(s.slice(i, i + targetChars));
        }
      } else if (!sentBuf) {
        sentBuf = s;
      } else if (sentBuf.length + 1 + s.length <= targetChars) {
        sentBuf += ` ${s}`;
      } else {
        pushPiece(sentBuf);
        sentBuf = s;
      }
    }
    if (sentBuf) pushPiece(sentBuf);
  }

  if (buf) blocks.push(buf);
  return blocks.length > 0 ? blocks : [normalized];
}
