// Tables: one top-level block holding rows of cells, in the structure the editor's table uses
// (table > tableRow > tableHeader | tableCell > paragraphs). A merged cell is one element with a
// colspan or rowspan; the places it covers have no element of their own.
import type * as Y from 'yjs';
import { acceptedMd, blockId, el, kids, para, retyped, texts } from './nodes.ts';
import { applyLook, formatBlock, lookOf, type Alignment, type Look } from './format.ts';

export const MAX_ROWS = 200, MAX_COLS = 26;
export interface Cell { el: Y.XmlElement; row: number; col: number; rowspan: number; colspan: number; /** Its place among the elements of its row. */ index: number }
export interface Grid { rows: number; cols: number; cells: Cell[]; /** at[row][col] is the cell that shows there, merged or not. */ at: (Cell | undefined)[][]; rowEls: Y.XmlElement[] }

const span = (cell: Y.XmlElement, key: string) => Math.max(1, Math.round(Number(cell.getAttribute(key) ?? 1)) || 1);
/** Lay the stored rows out as a grid, so cells can be named by row and column whatever is merged. */
export function grid(table: Y.XmlElement): Grid {
  const rowEls = kids(table).filter(r => r.nodeName === 'tableRow');
  const at: (Cell | undefined)[][] = rowEls.map(() => []);
  const cells: Cell[] = [];
  rowEls.forEach((rowEl, r) => {
    let c = 0;
    kids(rowEl).forEach((cellEl, index) => {
      while (at[r]![c]) c++;
      const cell: Cell = { el: cellEl, row: r, col: c, rowspan: Math.min(span(cellEl, 'rowspan'), rowEls.length - r), colspan: span(cellEl, 'colspan'), index };
      cells.push(cell);
      for (let dr = 0; dr < cell.rowspan; dr++) for (let dc = 0; dc < cell.colspan; dc++) at[r + dr]![c + dc] = cell;
      c += cell.colspan;
    });
  });
  return { rows: rowEls.length, cols: Math.max(0, ...at.map(r => r.length)), cells, at, rowEls };
}

export const cellText = (cell: Y.XmlElement): string => texts(cell).map(acceptedMd).join('\n');
const isHeader = (g: Grid) => g.rows > 0 && g.cells.some(c => c.row === 0) && g.cells.filter(c => c.row === 0).every(c => c.el.nodeName === 'tableHeader');
const headerColumn = (g: Grid) => g.rows > 1 && g.rowEls.every((_, r) => g.at[r]![0]?.el.nodeName === 'tableHeader');

export function buildCell(text: string, header: boolean): Y.XmlElement {
  return el(header ? 'tableHeader' : 'tableCell', { colspan: 1, rowspan: 1 }, String(text ?? '').split('\n').map(para));
}
/** A table from rows of cell text. Short rows are filled out so every row has the same number of cells. */
export function buildTable(rows: string[][], header: boolean, id: string = blockId()): Y.XmlElement {
  const body = (rows.length ? rows : [['']]).slice(0, MAX_ROWS);
  const cols = Math.min(MAX_COLS, Math.max(1, ...body.map(r => r.length)));
  return el('table', { id }, body.map((r, i) => el('tableRow', {}, Array.from({ length: cols }, (_, c) => buildCell(r[c] ?? '', header && i === 0)))));
}
/** Rows of a Markdown pipe table, or null when the text is not one. */
export function pipeRows(text: string): string[][] | null {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  if (!lines.length || !lines.every(l => l.includes('|'))) return null;
  const rows = lines.filter(l => !/^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(l)).map(l => l.replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, '\n')));
  return rows.length ? rows : null;
}

export interface TableInfo { rows: string[][]; header: boolean; merged: boolean; cols: number }
/** The table as rows of text. A merged cell's text is at its top left place; the places it covers are empty. */
export function tableInfo(table: Y.XmlElement): TableInfo {
  const g = grid(table);
  const rows = g.at.map((line, r) => Array.from({ length: g.cols }, (_, c) => { const cell = line[c]; return cell && cell.row === r && cell.col === c ? cellText(cell.el) : ''; }));
  return { rows, header: isHeader(g), merged: g.cells.some(c => c.rowspan > 1 || c.colspan > 1), cols: g.cols };
}
/** Lines for the model: one per row, cells between bars, with a note on any merged cell. */
export function tableLines(table: Y.XmlElement, maxRows = 60): string[] {
  const g = grid(table);
  const one = (s: string) => { const t = s.replace(/\n/g, ' / ').replace(/\|/g, '\\|'); return t.length > 120 ? t.slice(0, 117) + '…' : t; };
  const lines = g.at.slice(0, maxRows).map((line, r) => `row ${r + 1}: | ${Array.from({ length: g.cols }, (_, c) => {
    const cell = line[c];
    if (!cell) return '';
    if (cell.row !== r || cell.col !== c) return '(merged)';
    const note = [cell.colspan > 1 ? `${cell.colspan} columns wide` : '', cell.rowspan > 1 ? `${cell.rowspan} rows tall` : '', cell.el.getAttribute('backgroundColor') ? `fill ${cell.el.getAttribute('backgroundColor')}` : ''].filter(Boolean).join(', ');
    return one(cellText(cell.el)) + (note ? ` {${note}}` : '');
  }).join(' | ')} |`);
  if (g.rows > maxRows) lines.push(`… and ${g.rows - maxRows} more rows`);
  return lines;
}

const rowIndex = (table: Y.XmlElement, rowEl: Y.XmlElement) => table.toArray().indexOf(rowEl);
const range = (what: string, n: number, max: number) => `There is no ${what} ${n}. The table has ${max} ${what}${max === 1 ? '' : 's'}, counted from 1.`;

/** Each edit returns null when done, or a sentence saying why it could not be done. Rows and columns count from 0 here. */
export function setCell(table: Y.XmlElement, row: number, col: number, text: string): string | null {
  const g = grid(table);
  if (row < 0 || row >= g.rows) return range('row', row + 1, g.rows);
  if (col < 0 || col >= g.cols) return range('column', col + 1, g.cols);
  const cell = g.at[row]![col];
  if (!cell) return `Row ${row + 1} has no cell in column ${col + 1}.`;
  const look = lookOf(cell.el); // new words keep the alignment, font and colour the cell had throughout
  if (!look.font && !cellText(cell.el)) { const font = table.getAttribute('font'); if (typeof font === 'string' && font) look.font = font; }
  cell.el.delete(0, cell.el.length);
  cell.el.insert(0, text.split('\n').map(para));
  applyLook(cell.el, look);
  return null;
}

/** What a new cell takes from the cell beside it, so a row or column added to a table set in one font does not arrive in another.
 *  The font and size always carry over. Colour, and alignment when asked for, only from a cell of the same kind: a body cell
 *  under a header row must not come out in the header's white. */
function borrowed(fresh: Y.XmlElement, from: (Cell | undefined)[], align: boolean): Look {
  // An empty cell has no font to give, so the next nearest is asked.
  for (const cell of from) {
    if (!cell) continue;
    const l = lookOf(cell.el), alike = cell.el.nodeName === fresh.nodeName;
    if (l.font || l.size) return { font: l.font, size: l.size, color: alike ? l.color : undefined, align: alike && align ? l.align : undefined };
  }
  const first = from.find(Boolean);
  return first && align && first.el.nodeName === fresh.nodeName ? { align: lookOf(first.el).align } : {};
}
/** A new cell with no neighbour font still takes the font stored on the table. */
function withTableFont(table: Y.XmlElement, look: Look): Look {
  if (look.font) return look;
  const font = table.getAttribute('font');
  return typeof font === 'string' && font ? { ...look, font } : look;
}

export function addRow(table: Y.XmlElement, at: number | undefined, cells: string[] = []): string | null {
  const g = grid(table);
  if (g.rows >= MAX_ROWS) return `A table can have ${MAX_ROWS} rows at most.`;
  const where = Math.min(Math.max(at ?? g.rows, 0), g.rows), cols = g.cols || Math.max(1, cells.length);
  const header = isHeader(g), top = where === 0 && header; // a row put above the header row becomes the header row
  const fresh: Y.XmlElement[] = [], looks: Look[] = [], grown = new Set<Cell>();
  for (let c = 0; c < cols; c++) {
    const above = where > 0 ? g.at[where - 1]![c] : undefined, below = where < g.rows ? g.at[where]![c] : undefined;
    if (above && above === below) { if (!grown.has(above)) { above.el.setAttribute('rowspan', (above.rowspan + 1) as unknown as string); grown.add(above); } continue; }
    const cell = buildCell(cells[c] ?? '', top || (c === 0 && headerColumn(g)));
    // The row above is the better guide, unless it is the header row and this is not.
    const guide = [above, below].find(x => x && x.el.nodeName === cell.nodeName) ?? above ?? below;
    fresh.push(cell); looks.push(withTableFont(table, borrowed(cell, [guide, above, below], true)));
  }
  if (top) {
    const keepFirst = headerColumn(g), old = g.rowEls[0]!;
    kids(old).forEach((cellEl, i) => { if (keepFirst && i === 0) return; old.insert(i, [retyped(cellEl, 'tableCell')]); old.delete(i + 1, 1); });
  }
  table.insert(where < g.rows ? rowIndex(table, g.rowEls[where]!) : table.length, [el('tableRow', {}, fresh)]);
  fresh.forEach((cell, i) => applyLook(cell, looks[i]!));
  return null;
}

export function removeRow(table: Y.XmlElement, row: number): string | null {
  const g = grid(table);
  if (row < 0 || row >= g.rows) return range('row', row + 1, g.rows);
  if (g.rows <= 1) return 'A table needs at least one row. To remove the whole table, use delete_blocks.';
  const seen = new Set<Cell>();
  let moved = 0;
  for (let c = 0; c < g.cols; c++) {
    const cell = g.at[row]![c];
    if (!cell || seen.has(cell)) continue;
    seen.add(cell);
    if (cell.rowspan === 1) continue; // it goes with the row
    if (cell.row < row) { cell.el.setAttribute('rowspan', (cell.rowspan - 1) as unknown as string); continue; }
    // It starts in this row and reaches below: it moves down a row and loses one row of height.
    const copy = cell.el.clone() as Y.XmlElement;
    copy.setAttribute('rowspan', (cell.rowspan - 1) as unknown as string);
    g.rowEls[row + 1]!.insert(g.cells.filter(x => x.row === row + 1 && x.col < cell.col).length + moved++, [copy]);
  }
  table.delete(rowIndex(table, g.rowEls[row]!), 1);
  return null;
}

export function addColumn(table: Y.XmlElement, at: number | undefined, cells: string[] = []): string | null {
  const g = grid(table);
  if (g.cols >= MAX_COLS) return `A table can have ${MAX_COLS} columns at most.`;
  const where = Math.min(Math.max(at ?? g.cols, 0), g.cols), firstIsHeader = headerColumn(g), grown = new Set<Cell>();
  for (let r = 0; r < g.rows; r++) {
    const left = where > 0 ? g.at[r]![where - 1] : undefined, right = where < g.cols ? g.at[r]![where] : undefined;
    if (left && left === right) {
      if (grown.has(left)) continue;
      grown.add(left);
      left.el.setAttribute('colspan', (left.colspan + 1) as unknown as string);
      const w = left.el.getAttribute('colwidth') as unknown;
      if (Array.isArray(w)) { const next = [...w]; next.splice(where - left.col, 0, w[where - left.col - 1] ?? 0); left.el.setAttribute('colwidth', next as unknown as string); }
      continue;
    }
    const mine = g.cells.filter(x => x.row === r);
    const header = mine.length > 0 && mine.every(x => x.el.nodeName === 'tableHeader');
    const cell = buildCell(cells[r] ?? '', header || (where === 0 && firstIsHeader)), look = withTableFont(table, borrowed(cell, [left, right, ...mine], false));
    g.rowEls[r]!.insert(mine.filter(x => x.col < where).length, [cell]);
    applyLook(cell, look);
  }
  return null;
}

export function removeColumn(table: Y.XmlElement, col: number): string | null {
  const g = grid(table);
  if (col < 0 || col >= g.cols) return range('column', col + 1, g.cols);
  if (g.cols <= 1) return 'A table needs at least one column. To remove the whole table, use delete_blocks.';
  const seen = new Set<Cell>();
  for (let r = 0; r < g.rows; r++) {
    const cell = g.at[r]![col];
    if (!cell || seen.has(cell)) continue;
    seen.add(cell);
    if (cell.colspan === 1) { g.rowEls[cell.row]!.delete(cell.index, 1); continue; }
    cell.el.setAttribute('colspan', (cell.colspan - 1) as unknown as string);
    const w = cell.el.getAttribute('colwidth') as unknown;
    if (Array.isArray(w)) { const next = [...w]; next.splice(col - cell.col, 1); cell.el.setAttribute('colwidth', next as unknown as string); }
  }
  return null;
}

/** Make the first row a header row, or an ordinary one. */
export function setHeader(table: Y.XmlElement, on: boolean): string | null {
  const g = grid(table);
  if (!g.rows) return 'The table has no rows.';
  const row = g.rowEls[0]!, name = on ? 'tableHeader' : 'tableCell';
  kids(row).forEach((cellEl, i) => { if (cellEl.nodeName === name) return; row.insert(i, [retyped(cellEl, name)]); row.delete(i + 1, 1); });
  return null;
}

/** Fill colour and alignment for one cell, a whole row, a whole column, or every cell when neither is given. */
export function styleCells(table: Y.XmlElement, where: { row?: number; col?: number }, style: { fill?: string | null; align?: Alignment }): string | null {
  const g = grid(table);
  if (where.row !== undefined && (where.row < 0 || where.row >= g.rows)) return range('row', where.row + 1, g.rows);
  if (where.col !== undefined && (where.col < 0 || where.col >= g.cols)) return range('column', where.col + 1, g.cols);
  for (const cell of g.cells) {
    if (where.row !== undefined && (where.row < cell.row || where.row >= cell.row + cell.rowspan)) continue;
    if (where.col !== undefined && (where.col < cell.col || where.col >= cell.col + cell.colspan)) continue;
    if (style.fill !== undefined) { if (style.fill) cell.el.setAttribute('backgroundColor', style.fill); else cell.el.removeAttribute('backgroundColor'); }
    if (style.align) formatBlock(cell.el, { align: style.align });
  }
  return null;
}
