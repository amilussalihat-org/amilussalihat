/**
 * DOM manipulation helpers for contentEditable rich-text blocks and tables
 * (inspired by quran-explore-pro-5574 tiptapRichBlocks behavior, zero external dependencies).
 */

export interface ActiveTableContext {
  tableWrap: HTMLElement | null;
  table: HTMLTableElement;
  row: HTMLTableRowElement;
  cell: HTMLTableCellElement;
  rowIndex: number;
  cellIndex: number;
  isHeaderRow: boolean;
}

const CONTAINER_CLASSES = [
  "article-card-box",
  "qep-box",
  "qep-section",
  "qep-col",
  "qep-nested-row",
  "qep-callout",
  "qep-callout-warn",
  "qep-table-wrap",
];

/**
 * Checks whether an element acts as an interactive QEP/Article rich container.
 */
export function isRichContainerElement(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.tagName === "BLOCKQUOTE" || el.tagName === "SECTION") return true;
  if (el.hasAttribute("data-qep")) return true;
  return CONTAINER_CLASSES.some((cls) => el.classList.contains(cls));
}

/**
 * Returns the nearest enclosing table, row, and cell inside the editor root.
 */
export function resolveActiveTableContext(
  editorEl: HTMLElement | null,
  node: Node | null
): ActiveTableContext | null {
  if (!editorEl || !node) return null;
  const baseEl = node instanceof Element ? node : node.parentElement;
  if (!baseEl || !editorEl.contains(baseEl)) return null;

  const cell = baseEl.closest("td, th");
  if (!(cell instanceof HTMLTableCellElement) || !editorEl.contains(cell)) {
    return null;
  }

  const row = cell.closest("tr");
  const table = cell.closest("table");
  if (
    !(row instanceof HTMLTableRowElement) ||
    !(table instanceof HTMLTableElement) ||
    !editorEl.contains(table)
  ) {
    return null;
  }

  const maybeWrap = table.parentElement;
  const tableWrap =
    maybeWrap instanceof HTMLElement &&
    maybeWrap.classList.contains("qep-table-wrap") &&
    editorEl.contains(maybeWrap)
      ? maybeWrap
      : null;

  const rows = Array.from(table.rows);
  const rowIndex = Math.max(0, rows.indexOf(row));
  const cellIndex = Math.max(0, Array.from(row.cells).indexOf(cell));
  const isHeaderRow =
    cell.tagName === "TH" || Boolean(row.parentElement && row.parentElement.tagName === "THEAD");

  return {
    tableWrap,
    table,
    row,
    cell,
    rowIndex,
    cellIndex,
    isHeaderRow,
  };
}

/**
 * Places the selection caret inside a node (typically the first paragraph inside a new cell).
 */
export function focusEditableNode(node: HTMLElement): void {
  const target = (node.querySelector("p") as HTMLElement | null) || node;
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  range.selectNodeContents(target);
  range.collapse(false);
  sel.removeAllRanges();
  sel.addRange(range);
}

/**
 * Inserts a new body row below the active row (or inside tbody if active cell was in thead).
 */
export function addTableRowBelow(ctx: ActiveTableContext): void {
  const { table, row, isHeaderRow, cellIndex } = ctx;
  const colCount = Math.max(
    1,
    row.cells.length,
    table.rows[0]?.cells.length ?? 1
  );

  let targetTbody = table.tBodies[0] || null;
  if (!targetTbody) {
    targetTbody = document.createElement("tbody");
    table.appendChild(targetTbody);
  }

  const newRow = document.createElement("tr");
  for (let i = 0; i < colCount; i += 1) {
    const td = document.createElement("td");
    const p = document.createElement("p");
    p.innerHTML = i === 0 ? "নতুন তথ্য" : "<br>";
    td.appendChild(p);
    newRow.appendChild(td);
  }

  if (isHeaderRow || row.parentElement !== targetTbody) {
    targetTbody.insertBefore(newRow, targetTbody.firstChild);
  } else if (row.nextElementSibling) {
    targetTbody.insertBefore(newRow, row.nextElementSibling);
  } else {
    targetTbody.appendChild(newRow);
  }

  const nextCell = newRow.cells[Math.min(cellIndex, newRow.cells.length - 1)] || newRow.cells[0];
  if (nextCell) focusEditableNode(nextCell);
}

/**
 * Removes the current body row (keeping at least 1 data row or removing only non-header rows).
 */
export function removeActiveTableRow(ctx: ActiveTableContext): boolean {
  const { table, row, isHeaderRow } = ctx;
  const tbody = table.tBodies[0];
  if (isHeaderRow || !tbody) {
    // Never delete the sole header row silently via -Row button; pick first body row if only 1 row left
    return false;
  }

  if (tbody.rows.length <= 1) {
    return false;
  }

  const sibling =
    (row.nextElementSibling as HTMLTableRowElement | null) ||
    (row.previousElementSibling as HTMLTableRowElement | null);
  row.remove();
  if (sibling && sibling.cells[0]) {
    focusEditableNode(sibling.cells[0]);
  }
  return true;
}

/**
 * Appends a new column to every row (thead & tbody) after the active column index.
 */
export function addTableColumnAfter(ctx: ActiveTableContext): void {
  const { table, cellIndex } = ctx;
  const rows = Array.from(table.rows);
  let focusTarget: HTMLElement | null = null;

  rows.forEach((r, idx) => {
    const isHdr = r.parentElement?.tagName === "THEAD" || r.cells[0]?.tagName === "TH";
    const newCell = document.createElement(isHdr ? "th" : "td");
    if (isHdr) newCell.setAttribute("scope", "col");
    const p = document.createElement("p");
    p.textContent = isHdr ? `কলাম ${r.cells.length + 1}` : "—";
    newCell.appendChild(p);

    const insertBeforeNode = r.cells[cellIndex + 1] || null;
    r.insertBefore(newCell, insertBeforeNode);
    if (idx === ctx.rowIndex) {
      focusTarget = newCell;
    }
  });

  if (focusTarget) {
    focusEditableNode(focusTarget);
  }
}

/**
 * Removes the current column when table has more than 1 column.
 */
export function removeActiveTableColumn(ctx: ActiveTableContext): boolean {
  const { table, cellIndex } = ctx;
  const rows = Array.from(table.rows);
  if (rows.some((r) => r.cells.length <= 1)) {
    return false;
  }
  rows.forEach((r) => {
    const target = r.cells[cellIndex];
    if (target) target.remove();
  });
  const anchorRow = rows[ctx.rowIndex] || rows[0];
  const nextCell = anchorRow?.cells[Math.max(0, cellIndex - 1)] || anchorRow?.cells[0];
  if (nextCell) focusEditableNode(nextCell);
  return true;
}

/**
 * Escapes the outermost enclosing QEP container, card box, blockquote, or table
 * by inserting a fresh paragraph directly after it and moving the caret there.
 */
export function exitEnclosingRichContainer(
  editorEl: HTMLElement | null,
  node: Node | null
): boolean {
  if (!editorEl || !node) return false;
  const baseEl = node instanceof Element ? node : node.parentElement;
  if (!baseEl || !editorEl.contains(baseEl)) return false;

  let outermost: HTMLElement | null = null;
  let cur: Element | null = baseEl;
  while (cur && cur !== editorEl) {
    if (
      cur instanceof HTMLElement &&
      (isRichContainerElement(cur) ||
        cur.tagName === "TABLE" ||
        cur.classList.contains("article-video-box") ||
        cur.classList.contains("article-media-figure"))
    ) {
      outermost = cur;
    }
    cur = cur.parentElement;
  }

  if (!outermost || !outermost.parentElement) return false;

  const p = document.createElement("p");
  p.innerHTML = "<br>";
  outermost.insertAdjacentElement("afterend", p);

  const sel = window.getSelection();
  if (sel) {
    const range = document.createRange();
    range.setStart(p, 0);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  }
  return true;
}
