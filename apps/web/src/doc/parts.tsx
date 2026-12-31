// What the Doc editor adds to plain text: tables, pictures, and the marks that show where comments are.
// Each stores exactly what the agent's tools store (see packages/format-doc), so either can change the other's work.
import { useEffect, useRef, useState } from 'react';
import { Extension, InputRule, Node, mergeAttributes, nodeInputRule, wrappingInputRule, type Editor } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import { Table, TableCell, TableHeader, TableRow, TableView } from '@tiptap/extension-table';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import * as Y from 'yjs';
import { CHECK_LIST, findBlock, fontAround, takeDocFont, topLevel } from '@telloffice/format-doc';
import { yUndoPluginKey } from '@tiptap/y-tiptap';
import { I, addIcons } from '../icons.tsx';
import type { ViewNote } from '../views.tsx';

addIcons({
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16M15 4v16"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.500" r="1.600"/><path d="m4 18 5.500-5.500 4 4 2.500-2.500 4 4"/>',
  comment: '<path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-6l-4.500 3.500V17H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/>',
  fill: '<path d="m12 4 6.500 6.500a2 2 0 0 1 0 2.800l-4 4a2 2 0 0 1-2.800 0l-5-5a2 2 0 0 1 0-2.800z"/><path d="M5.500 12.500h13.500"/>',
  swap: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
});

// ---------------------------------------------------------------- tables

/** The table's own view (it draws the column widths), with the block id on the outer element like every other block. */
class DocTableView extends TableView {
  constructor(node: PMNode, cellMinWidth: number, view?: EditorView, attrs?: Record<string, unknown>) {
    super(node, cellMinWidth, view, attrs);
    if (node.attrs.id) this.dom.setAttribute('data-id', String(node.attrs.id));
  }
  update(node: PMNode): boolean {
    const kept = super.update(node);
    if (kept && node.attrs.id) this.dom.setAttribute('data-id', String(node.attrs.id));
    return kept;
  }
}
const hex = (css: string): string | null => {
  const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(css);
  if (m) return '#' + [m[1], m[2], m[3]].map(n => Number(n).toString(16).padStart(2, '0')).join('').toUpperCase();
  return /^#[0-9a-f]{6}$/i.test(css) ? css.toUpperCase() : null;
};
/** A cell's fill colour, stored as `backgroundColor`, the attribute the agent's edit_table tool writes. */
const cellFill = {
  backgroundColor: {
    default: null,
    parseHTML: (el: HTMLElement) => el.getAttribute('data-fill') ?? hex(el.style.backgroundColor),
    renderHTML: (a: { backgroundColor?: string | null }) => (a.backgroundColor ? { 'data-fill': a.backgroundColor, style: `background-color:${a.backgroundColor}` } : {}),
  },
};
/** The font a new table took from the doc, stored on the table so empty cells can take it when someone types. */
const tableFont = {
  font: {
    default: null,
    parseHTML: (el: HTMLElement) => el.getAttribute('data-font'),
    renderHTML: (a: { font?: string | null }) => (a.font ? { 'data-font': a.font } : {}),
  },
};
const cellKey = (cell: PMNode) => {
  const id = cell.firstChild?.attrs.id;
  return id ? String(id) : '';
};
/** Ids of table cells that still have no words, so a later first keystroke can take the table font. */
function emptyCells(doc: PMNode) {
  const ids = new Set<string>();
  doc.descendants(node => {
    if ((node.type.name === 'tableCell' || node.type.name === 'tableHeader') && !node.textContent) {
      const id = cellKey(node);
      if (id) ids.add(id);
    }
  });
  return ids;
}
/** The table font is a starting point: apply it only when an empty cell first gets words. */
const TableDocFont = Extension.create({
  name: 'tableDocFont',
  addProseMirrorPlugins() {
    return [new Plugin({
      appendTransaction(trs, old, state) {
        if (!trs.some(tr => tr.docChanged)) return null;
        const mark = state.schema.marks.textStyle;
        if (!mark) return null;
        const wasEmpty = emptyCells(old.doc);
        let tr = state.tr, changed = false;
        state.doc.descendants((node, pos) => {
          if (node.type.name !== 'table' || !node.attrs.font) return;
          const font = String(node.attrs.font);
          node.descendants((cell, at) => {
            if (cell.type.name !== 'tableCell' && cell.type.name !== 'tableHeader') return;
            if (!cell.textContent || !wasEmpty.has(cellKey(cell))) return;
            cell.descendants((child, inner) => {
              if (!child.isText) return;
              const style = child.marks.find(m => m.type === mark);
              if (style?.attrs.fontFamily) return;
              const from = pos + 1 + at + 1 + inner;
              tr = tr.addMark(from, from + child.nodeSize, mark.create({ ...style?.attrs, fontFamily: font }));
              changed = true;
            });
          });
        });
        return changed ? tr : null;
      },
    })];
  },
});
export const TableParts = [
  Table.extend({ addAttributes() { return { ...this.parent?.(), ...tableFont }; } }).configure({ resizable: true, cellMinWidth: 48, View: DocTableView }),
  TableRow,
  TableCell.extend({ addAttributes() { return { ...this.parent?.(), ...cellFill }; } }),
  TableHeader.extend({ addAttributes() { return { ...this.parent?.(), ...cellFill }; } }),
  TableDocFont,
];

/** After a table or picture is put at the very end, add an empty line under it so there is somewhere to keep writing. */
function keepLineBelow(editor: Editor) {
  const last = editor.state.doc.lastChild;
  if (last && (last.type.name === 'table' || last.type.name === 'image')) editor.view.dispatch(editor.state.tr.insert(editor.state.doc.content.size, editor.schema.nodes.paragraph!.create()));
}
export function insertTable(editor: Editor, rows: number, cols: number, doc: Y.Doc) {
  editor.chain().focus().insertTable({ rows, cols, withHeaderRow: true }).run();
  keepLineBelow(editor);
  const { $from } = editor.state.selection;
  let id = '';
  for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === 'table') { id = String($from.node(d).attrs.id ?? ''); break; }
  const hit = id ? findBlock(doc, id) : null;
  if (!hit) return;
  const font = fontAround(topLevel(doc), hit.index);
  takeDocFont(hit.node, font);
  if (font) editor.commands.updateAttributes('table', { font });
}

/** A grid to drag across: pick how many rows and columns the new table has. */
export function TablePicker({ onPick }: { onPick(rows: number, cols: number): void }) {
  const [at, setAt] = useState<[number, number]>([3, 3]);
  const ROWS = 8, COLS = 8;
  return (
    <div className="tpick" onMouseLeave={() => setAt([3, 3])}>
      <div className="tgrid" role="grid" aria-label="Table size">
        {Array.from({ length: ROWS * COLS }, (_, i) => {
          const r = Math.floor(i / COLS) + 1, c = (i % COLS) + 1;
          return <button key={i} type="button" className={r <= at[0] && c <= at[1] ? 'on' : ''} aria-label={`${r} rows by ${c} columns`} onMouseEnter={() => setAt([r, c])} onFocus={() => setAt([r, c])} onMouseDown={e => e.preventDefault()} onClick={() => onPick(r, c)} />;
        })}
      </div>
      <p className="muted">{at[0]} rows by {at[1]} columns</p>
    </div>
  );
}

// ---------------------------------------------------------------- pictures

const KINDS = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml'];
const MAX = 10 * 1024 * 1024;
/** Messages for the person from parts of the editor that have no place of their own to show them. */
export const notices = new EventTarget();
const say = (message: string) => notices.dispatchEvent(new CustomEvent('note', { detail: message }));

/** Send a picture to the server and get back the address the document stores. */
export async function uploadImage(file: File): Promise<string> {
  if (!KINDS.includes(file.type)) throw new Error('That file is not a picture this document can show. Use a PNG, JPEG, GIF, WebP or SVG file.');
  if (file.size > MAX) throw new Error('That picture is larger than 10 MB. Make it smaller and try again.');
  const res = await fetch('/api/assets', { method: 'POST', headers: { 'content-type': file.type }, body: file });
  const body = await res.json().catch(() => ({})) as { url?: string; error?: string };
  if (!res.ok || !body.url) throw new Error(body.error ?? `The picture could not be saved (the server answered ${res.status}).`);
  return body.url;
}
/** Upload pictures and put them in the document, at `pos` when given (a drop), otherwise where the cursor is. */
export async function insertImages(editor: Editor, files: File[], pos?: number) {
  for (const file of files) {
    try {
      const src = await uploadImage(file);
      const node = { type: 'image', attrs: { src } };
      if (pos === undefined) editor.chain().focus().insertContent(node).run();
      else editor.chain().focus().insertContentAt(Math.min(pos, editor.state.doc.content.size), node).run();
      keepLineBelow(editor);
    } catch (e) { say(e instanceof Error ? e.message : 'The picture could not be added.'); }
  }
}
const pictures = (list: FileList | null | undefined) => Array.from(list ?? []).filter(f => f.type.startsWith('image/'));
/** Open the computer's file chooser for one picture. */
export function pickImage(then: (file: File) => void) {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = KINDS.join(','); input.hidden = true;
  input.onchange = () => { const f = input.files?.[0]; input.remove(); if (f) then(f); };
  input.addEventListener('cancel', () => input.remove());
  document.body.append(input); // some browsers open the chooser only for an input that is in the page
  input.click();
}

const WIDTHS: [string, string | null][] = [['Small', '25%'], ['Half', '50%'], ['Large', '75%'], ['Full', '100%'], ['Own size', null]];
function ImageView({ node, selected, updateAttributes, deleteNode, editor }: ReactNodeViewProps) {
  const a = node.attrs as { src: string | null; alt: string | null; caption: string | null; width: string | null; align: string | null };
  const frame = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState<number | null>(null); // the width while a corner is being dragged, as a share of the page
  const [caption, setCaption] = useState(a.caption ?? ''), [alt, setAlt] = useState(a.alt ?? ''), [asking, setAsking] = useState(false);
  useEffect(() => setCaption(a.caption ?? ''), [a.caption]);
  useEffect(() => setAlt(a.alt ?? ''), [a.alt]);
  const align = a.align === 'left' || a.align === 'right' ? a.align : 'center';
  const can = editor.isEditable;
  const resize = (e: React.PointerEvent, side: 1 | -1) => {
    e.preventDefault();
    const box = frame.current, page = box?.closest('.ProseMirror');
    if (!box || !page) return;
    const whole = page.getBoundingClientRect().width, from = box.getBoundingClientRect().width, x0 = e.clientX, pull = align === 'center' ? 2 : 1;
    let pct = Math.round(from / whole * 100);
    const move = (ev: PointerEvent) => { pct = Math.min(100, Math.max(5, Math.round((from + (ev.clientX - x0) * side * pull) / whole * 100))); setLive(pct); };
    const up = () => { removeEventListener('pointermove', move); setLive(null); updateAttributes({ width: `${pct}%` }); };
    addEventListener('pointermove', move); addEventListener('pointerup', up, { once: true });
  };
  const commit = (key: 'caption' | 'alt', v: string) => { if ((v.trim() || null) !== (a[key] ?? null)) updateAttributes({ [key]: v.trim() || null }); };
  // Clicking away can take the alt text box off the page before it reports losing focus, so what was typed is kept here.
  useEffect(() => { if (!selected && asking) { commit('alt', alt); setAsking(false); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [selected]);
  const onEnter = (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.currentTarget.blur(); } };
  const bar = (label: string, on: boolean, run: () => void, body: React.ReactNode) => <button type="button" className={`ib${on ? ' on' : ''}`} title={label} aria-label={label} aria-pressed={on} onClick={run}>{body}</button>;
  return (
    <NodeViewWrapper className={`fig a-${align}${selected ? ' sel' : ''}`} data-image="">
      <div className="frame" ref={frame} style={{ width: live ? `${live}%` : a.width ?? undefined }}>
        {a.src ? <img src={a.src} alt={a.alt ?? ''} draggable={false} /> : <div className="noimg">No picture</div>}
        {selected && can && (['nw', 'ne', 'sw', 'se'] as const).map(c => <button key={c} type="button" tabIndex={-1} className={`grip ${c}`} aria-label="Drag to resize" onPointerDown={e => resize(e, c[1] === 'e' ? 1 : -1)} />)}
        {live !== null && <span className="dim">{live}% of the page</span>}
        {selected && can && live === null && (
          <div className="imgbar" contentEditable={false}>
            {bar('Left', align === 'left', () => updateAttributes({ align: 'left' }), <I n="alignl" s={15} />)}
            {bar('Centre', align === 'center', () => updateAttributes({ align: 'center' }), <I n="alignc" s={15} />)}
            {bar('Right', align === 'right', () => updateAttributes({ align: 'right' }), <I n="alignr" s={15} />)}
            <span className="sep" />
            <label className="vh" htmlFor={`w${node.attrs.id}`}>Width</label>
            <select id={`w${node.attrs.id}`} title="Width" value={a.width ?? ''} onChange={e => updateAttributes({ width: e.target.value || null })}>
              {a.width && !WIDTHS.some(([, v]) => v === a.width) && <option value={a.width}>{a.width}</option>}
              {WIDTHS.map(([name, v]) => <option key={name} value={v ?? ''}>{name}</option>)}
            </select>
            <span className="sep" />
            <button type="button" className={`tb${asking || a.alt ? ' on' : ''}`} title="Describe the picture for people who cannot see it" aria-pressed={asking} onClick={() => setAsking(o => !o)}>Alt text</button>
            {bar('Replace the picture', false, () => pickImage(f => { uploadImage(f).then(src => updateAttributes({ src }), e => say(e instanceof Error ? e.message : 'The picture could not be replaced.')); }), <I n="swap" s={15} />)}
            {bar('Delete the picture', false, deleteNode, <I n="trash" s={15} />)}
            {asking && <input className="altin" autoFocus value={alt} placeholder="What does the picture show?" aria-label="Alt text" onChange={e => setAlt(e.target.value)} onBlur={() => commit('alt', alt)} onKeyDown={onEnter} />}
          </div>
        )}
      </div>
      {can && (selected || a.caption || caption) ? <input className="cap" value={caption} placeholder="Add a caption" aria-label="Caption" onChange={e => setCaption(e.target.value)} onBlur={() => commit('caption', caption)} onKeyDown={onEnter} />
        : a.caption ? <div className="cap">{a.caption}</div> : null}
    </NodeViewWrapper>
  );
}

const plainAttr = { default: null, rendered: false };
/** A picture: one block that stores where the file is, what it shows, its caption, its width and where it sits. */
export const DocImage = Node.create({
  name: 'image', group: 'block', atom: true, selectable: true, draggable: false,
  addAttributes() { return { src: plainAttr, alt: plainAttr, caption: plainAttr, width: plainAttr, align: { default: 'center', rendered: false } }; },
  parseHTML() {
    return [
      { tag: 'figure[data-image]', getAttrs: el => { const img = el.querySelector('img'); return img ? { src: img.getAttribute('src'), alt: img.getAttribute('alt') || null, caption: el.querySelector('figcaption')?.textContent || null, width: el.getAttribute('data-width'), align: el.getAttribute('data-align') ?? 'center' } : false; } },
      // A picture pasted from elsewhere is kept by its web address. One written into the page as data is left out: paste or drop the file itself to store it.
      { tag: 'img[src]', getAttrs: el => { const src = el.getAttribute('src') ?? ''; return /^(https?:\/\/|\/api\/assets\/)/.test(src) ? { src, alt: el.getAttribute('alt') || null } : false; } },
    ];
  },
  renderHTML({ node, HTMLAttributes }) {
    const a = node.attrs as { src: string; alt: string | null; caption: string | null; width: string | null; align: string };
    const fig = mergeAttributes(HTMLAttributes, { 'data-image': '', 'data-align': a.align, ...(a.width ? { 'data-width': a.width } : {}), style: `margin:1em 0;text-align:${a.align}` });
    const img = ['img', { src: a.src, alt: a.alt ?? '', style: `max-width:100%;height:auto${a.width ? `;width:${a.width}` : ''}` }] as const;
    return a.caption ? ['figure', fig, img, ['figcaption', { style: 'font-size:.85em;color:#6B6A63;margin-top:.4em' }, a.caption]] : ['figure', fig, img];
  },
  addNodeView() { return ReactNodeViewRenderer(ImageView, { attrs: ({ node }): Record<string, string> => ({ ...(node.attrs.id ? { 'data-id': String(node.attrs.id) } : {}), ...(node.attrs.cols === '2' || node.attrs.cols === '3' ? { 'data-cols': String(node.attrs.cols) } : {}), ...(node.attrs.colLine === 'on' ? { 'data-col-line': 'on' } : {}) }) }); },
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [new Plugin({
      key: new PluginKey('docImageFiles'),
      props: {
        handlePaste(_view, event) {
          const files = pictures(event.clipboardData?.files);
          // Copying from a word processor or a sheet also puts a picture of the text on the clipboard; the text is what is wanted then.
          if (!files.length || event.clipboardData?.getData('text/plain').trim()) return false;
          void insertImages(editor, files);
          return true;
        },
        handleDrop(view, event, _slice, moved) {
          const files = pictures(event.dataTransfer?.files);
          if (moved || !files.length) return false;
          event.preventDefault();
          void insertImages(editor, files, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos);
          return true;
        },
      },
    })];
  },
});

// ---------------------------------------------------------------- page break

/** A divider, or a page break when `break` is the known value `page`. The stored node stays `horizontalRule`. */
export const DocRule = Node.create({
  name: 'horizontalRule', group: 'block',
  addAttributes() { return { break: { default: null, parseHTML: (el: HTMLElement) => (el.getAttribute('data-break') === 'page' ? 'page' : null), renderHTML: (a: { break?: string | null }) => (a.break === 'page' ? { 'data-break': 'page' } : {}) } }; },
  parseHTML() { return [{ tag: 'div[data-break="page"]' }, { tag: 'hr[data-break="page"]' }, { tag: 'hr' }]; },
  renderHTML({ node, HTMLAttributes }) {
    return node.attrs.break === 'page' ? ['div', mergeAttributes(HTMLAttributes, { class: 'pgbrk', 'data-break': 'page' }), ['span', {}, 'Page break']] : ['hr', mergeAttributes(HTMLAttributes)];
  },
  addNodeView() {
    return ({ node, HTMLAttributes }) => {
      if (node.attrs.break !== 'page') { const hr = document.createElement('hr'); if (HTMLAttributes['data-id']) hr.setAttribute('data-id', String(HTMLAttributes['data-id'])); return { dom: hr }; }
      const wrap = document.createElement('div');
      wrap.className = 'pgbrk'; wrap.dataset.break = 'page'; wrap.contentEditable = 'false';
      wrap.setAttribute('role', 'separator'); wrap.setAttribute('aria-label', 'Page break');
      if (HTMLAttributes['data-id']) wrap.setAttribute('data-id', String(HTMLAttributes['data-id']));
      const label = document.createElement('span'); label.textContent = 'Page break'; wrap.append(label);
      return { dom: wrap };
    };
  },
  addCommands() {
    return { setHorizontalRule: () => ({ chain, state }) => chain().insertContent({ type: this.name }).command(({ tr, dispatch }) => {
      if (dispatch && !tr.selection.$to.nodeAfter) { const pos = tr.selection.$to.end(); tr.insert(pos, state.schema.nodes.paragraph!.create()); tr.setSelection(TextSelection.create(tr.doc, pos + 1)); }
      return true;
    }).run() };
  },
  addKeyboardShortcuts() { return { 'Mod-Enter': () => insertPageBreak(this.editor as Editor) }; },
  addInputRules() { return [nodeInputRule({ find: /^(?:---|—-|___\s|\*\*\*\s)$/, type: this.type })]; },
});
/** Insert a top-level page break. Inside a list or table, the break goes after that block. */
export function insertPageBreak(editor: Editor) {
  const { $from } = editor.state.selection;
  const at = $from.depth > 1 ? $from.after(1) : undefined;
  const chain = editor.chain().focus();
  const put = { type: 'horizontalRule', attrs: { break: 'page' } };
  return (at === undefined ? chain.insertContent(put) : chain.insertContentAt(at, put)).command(({ tr, state, dispatch }) => {
    if (!dispatch) return true;
    const { $to } = tr.selection;
    if (!$to.nodeAfter) { const pos = $to.end(); tr.insert(pos, state.schema.nodes.paragraph!.create()); tr.setSelection(TextSelection.create(tr.doc, pos + 1)); }
    return true;
  }).run();
}
/** Plain-text download. A doc with no break keeps the main getText output. */
export function plainDownload(editor: Editor) {
  let special = false;
  editor.state.doc.forEach(n => { if ((n.type.name === 'horizontalRule' && n.attrs.break === 'page') || n.attrs.check === CHECK_LIST) special = true; });
  if (!special) return editor.getText({ blockSeparator: '\n\n' });
  const bits: string[] = [];
  const walk = (n: PMNode, depth: number) => {
    if (n.type.name === 'horizontalRule' && n.attrs.break === 'page') { bits.push('[page break]'); return; }
    if (n.type.name === 'bulletList' && n.attrs.check === CHECK_LIST) {
      const lines: string[] = [];
      const items = (list: PMNode, d: number) => list.forEach(li => {
        lines.push(`${'  '.repeat(d)}[${li.attrs.checked === 'true' ? 'x' : ' '}] ${li.firstChild?.textContent ?? ''}`);
        li.forEach(c => { if (c.type.name === 'bulletList' || c.type.name === 'orderedList') items(c, d + 1); });
      });
      items(n, depth); bits.push(lines.join('\n'));
      return;
    }
    bits.push(n.textBetween(0, n.content.size, '\n\n'));
  };
  editor.state.doc.forEach(n => walk(n, 0));
  return bits.join('\n\n');
}

export const CHECK_ORIGIN = 'telloffice-check';
export const checklistRuleOk = (depth: number, parent: string) => depth === 1 && parent === 'paragraph';
const checkedOf = (v: unknown) => (v === true || v === 'true' ? 'true' : v === false || v === 'false' ? 'false' : null);
const checkOf = (v: unknown) => (v === CHECK_LIST ? CHECK_LIST : null);

/** Bullet lists, including checklists stored as `check="list"` on the same node. */
export const DocBulletList = Node.create({
  name: 'bulletList', group: 'block list', content: 'listItem+',
  addAttributes() { return { check: { default: null, parseHTML: (el: HTMLElement) => checkOf(el.getAttribute('data-check')), renderHTML: (a: { check?: string | null }) => (a.check === CHECK_LIST ? { 'data-check': CHECK_LIST } : {}) } }; },
  parseHTML() { return [{ tag: 'ul[data-check="list"]', priority: 51 }, { tag: 'ul' }]; },
  renderHTML({ HTMLAttributes }) { return ['ul', mergeAttributes(HTMLAttributes), 0]; },
  addCommands() { return { toggleBulletList: () => ({ commands }) => commands.toggleList(this.name, 'listItem') }; },
  addKeyboardShortcuts() { return { 'Mod-Shift-8': () => this.editor.commands.toggleBulletList() }; },
  addInputRules() {
    return [
      wrappingInputRule({ find: /^\s*([-+*])\s$/, type: this.type }),
      new InputRule({
        find: /^\s*\[([ xX])\]\s$/,
        handler: ({ chain, range, match, state }) => {
          if (!checklistRuleOk(state.selection.$from.depth, state.selection.$from.parent.type.name)) return null;
          chain().deleteRange(range).toggleBulletList().updateAttributes('bulletList', { check: CHECK_LIST }).updateAttributes('listItem', { checked: match[1]!.toLowerCase() === 'x' ? 'true' : 'false' }).run();
        },
      }),
    ];
  },
});

export const DocListItem = Node.create({
  name: 'listItem', content: 'paragraph block*', defining: true,
  addAttributes() { return { checked: { default: null, keepOnSplit: false, parseHTML: (el: HTMLElement) => checkedOf(el.getAttribute('data-checked')), renderHTML: (a: { checked?: string | null }) => (a.checked === 'true' || a.checked === 'false' ? { 'data-checked': a.checked } : {}) } }; },
  parseHTML() { return [{ tag: 'li[data-checked]', priority: 51 }, { tag: 'li' }]; },
  renderHTML({ node, HTMLAttributes }) {
    if (node.attrs.checked !== 'true' && node.attrs.checked !== 'false') return ['li', mergeAttributes(HTMLAttributes), 0];
    return ['li', mergeAttributes(HTMLAttributes), ['label', { contenteditable: 'false' }, ['input', { type: 'checkbox', ...(node.attrs.checked === 'true' ? { checked: 'checked' } : {}) }]], ['div', 0]];
  },
  addNodeView() {
    return ({ node, HTMLAttributes, getPos, editor }) => {
      if (node.attrs.checked !== 'true' && node.attrs.checked !== 'false') {
        const li = document.createElement('li');
        Object.entries(HTMLAttributes).forEach(([k, v]) => { if (v != null) li.setAttribute(k, String(v)); });
        return { dom: li, contentDOM: li };
      }
      const li = document.createElement('li'), label = document.createElement('label'), box = document.createElement('input'), body = document.createElement('div');
      label.contentEditable = 'false'; box.type = 'checkbox'; box.checked = node.attrs.checked === 'true';
      box.setAttribute('aria-label', `Tick ${node.textContent || 'item'}`);
      box.addEventListener('mousedown', e => e.preventDefault());
      box.addEventListener('change', () => {
        if (!editor.isEditable || typeof getPos !== 'function') { box.checked = !box.checked; return; }
        const pos = getPos(); if (typeof pos !== 'number') return;
        tickAt(editor, pos, box.checked);
      });
      li.dataset.checked = node.attrs.checked; label.append(box); li.append(label, body);
      Object.entries(HTMLAttributes).forEach(([k, v]) => { if (v != null) li.setAttribute(k, String(v)); });
      return {
        dom: li, contentDOM: body,
        update: (next: PMNode) => {
          if (next.type !== this.type || (next.attrs.checked !== 'true' && next.attrs.checked !== 'false')) return false;
          li.dataset.checked = next.attrs.checked; box.checked = next.attrs.checked === 'true';
          box.setAttribute('aria-label', `Tick ${next.textContent || 'item'}`);
          return true;
        },
      };
    };
  },
  addKeyboardShortcuts() { return { Enter: () => this.editor.commands.splitListItem(this.name), Tab: () => this.editor.commands.sinkListItem(this.name), 'Shift-Tab': () => this.editor.commands.liftListItem(this.name) }; },
});

export const CheckKeys = Extension.create({
  name: 'checkKeys',
  addKeyboardShortcuts() { return { 'Mod-Shift-9': () => toggleChecklist(this.editor as Editor), 'Mod-Shift-Enter': () => tickCurrent(this.editor as Editor) }; },
  addProseMirrorPlugins() {
    return [new Plugin({
      appendTransaction(trs, _old, state) {
        if (!trs.some(tr => tr.docChanged)) return null;
        let tr = state.tr, changed = false;
        state.doc.descendants((node, pos) => {
          if (node.type.name !== 'bulletList') return;
          let ticks = node.attrs.check === CHECK_LIST;
          node.forEach(li => { if (li.attrs.checked === 'true' || li.attrs.checked === 'false') ticks = true; });
          if (!ticks) return;
          if (node.attrs.check !== CHECK_LIST) { tr = tr.setNodeMarkup(pos, undefined, { ...node.attrs, check: CHECK_LIST }); changed = true; }
          node.forEach((li, off) => {
            if (li.type.name === 'listItem' && li.attrs.checked !== 'true' && li.attrs.checked !== 'false') { tr = tr.setNodeMarkup(pos + 1 + off, undefined, { ...li.attrs, checked: 'false' }); changed = true; }
          });
        });
        return changed ? tr : null;
      },
    })];
  },
});

function markList(editor: Editor, check: boolean) {
  const { $from } = editor.state.selection;
  for (let d = $from.depth; d > 0; d--) {
    if ($from.node(d).type.name !== 'bulletList') continue;
    const pos = $from.before(d), list = $from.node(d);
    let tr = editor.state.tr.setNodeMarkup(pos, undefined, { ...list.attrs, check: check ? CHECK_LIST : null });
    list.forEach((li, off) => { tr = tr.setNodeMarkup(pos + 1 + off, undefined, { ...li.attrs, checked: check ? (li.attrs.checked === 'true' ? 'true' : 'false') : null }); });
    editor.view.dispatch(tr);
    return true;
  }
  return false;
}
export function toggleChecklist(editor: Editor) {
  if (!editor.isEditable) return false;
  if (editor.isActive('bulletList') && editor.getAttributes('bulletList').check === CHECK_LIST) return editor.chain().focus().toggleBulletList().run();
  if (editor.isActive('bulletList')) return markList(editor, true);
  if (!editor.chain().focus().toggleBulletList().run()) return false;
  return markList(editor, true);
}
export function toBullets(editor: Editor) {
  if (editor.isActive('bulletList') && editor.getAttributes('bulletList').check === CHECK_LIST) return markList(editor, false);
  return editor.chain().focus().toggleBulletList().run();
}
function yAt(doc: Y.Doc, editor: Editor, pos: number): Y.XmlElement | null {
  const $pos = editor.state.doc.resolve(pos), path: number[] = [];
  for (let d = 0; d <= $pos.depth; d++) path.push($pos.index(d));
  let node: Y.XmlElement | Y.XmlFragment = doc.getXmlFragment('default');
  for (const i of path) {
    const child: unknown = node.get(i);
    if (!(child instanceof Y.XmlElement)) return null;
    node = child;
  }
  return node instanceof Y.XmlElement ? node : null;
}
function tickAt(editor: Editor, pos: number, on: boolean) {
  const node = editor.state.doc.nodeAt(pos); if (!node || node.type.name !== 'listItem') return false;
  const ydoc = (editor.storage as { checkDoc?: Y.Doc }).checkDoc;
  const um = yUndoPluginKey.getState(editor.state)?.undoManager;
  um?.addTrackedOrigin(CHECK_ORIGIN); um?.stopCapturing();
  const item = ydoc ? yAt(ydoc, editor, pos) : null;
  if (ydoc && item?.nodeName === 'listItem') ydoc.transact(() => item.setAttribute('checked', on ? 'true' : 'false'), CHECK_ORIGIN);
  else editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, checked: on ? 'true' : 'false' }));
  um?.stopCapturing();
  return true;
}
export function tickCurrent(editor: Editor) {
  if (!editor.isEditable) return false;
  const { $from } = editor.state.selection;
  for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === 'listItem' && ($from.node(d).attrs.checked === 'true' || $from.node(d).attrs.checked === 'false')) return tickAt(editor, $from.before(d), $from.node(d).attrs.checked !== 'true');
  return false;
}
export function bindCheckDoc(editor: Editor, doc: Y.Doc) { (editor.storage as { checkDoc?: Y.Doc }).checkDoc = doc; }
export const inChecklist = (editor: Editor) => editor.isActive('bulletList') && editor.getAttributes('bulletList').check === CHECK_LIST;

// ---------------------------------------------------------------- comment marks

interface Marked { notes: ViewNote[]; set: DecorationSet }
const noteKey = new PluginKey<Marked>('noteMarks');

/** Where a phrase sits inside one block, as document positions. Leaves that are not text count as one space, as in the selection that made the comment. */
function findPhrase(block: PMNode, pos: number, text: string): { from: number; to: number } | null {
  let hit: { from: number; to: number } | null = null;
  const scan = (node: PMNode, start: number) => {
    let s = '';
    node.forEach(child => { s += child.isText ? child.text ?? '' : ' '.repeat(child.nodeSize); });
    const i = s.indexOf(text);
    if (i >= 0) hit = { from: start + 1 + i, to: start + 1 + i + text.length };
  };
  if (block.isTextblock) scan(block, pos);
  else block.descendants((node, at) => { if (hit) return false; if (node.isTextblock) { scan(node, pos + 1 + at); return false; } return true; });
  return hit;
}
function build(doc: PMNode, notes: ViewNote[]): DecorationSet {
  const show = notes.filter(n => n.open || n.active).sort((x, y) => Number(x.active) - Number(y.active)); // the active one last, so it is drawn on top
  if (!show.length) return DecorationSet.empty;
  const blocks = new Map<string, { node: PMNode; pos: number }>();
  doc.forEach((node, pos) => { if (node.attrs.id) blocks.set(String(node.attrs.id), { node, pos }); });
  const out: Decoration[] = [];
  for (const n of show) {
    const mine = n.blockIds.map(id => blocks.get(id)).filter((b): b is { node: PMNode; pos: number } => !!b);
    const state = `${n.active ? ' on' : ''}${n.open ? '' : ' done'}`;
    const phrase = n.text ? mine.map(b => findPhrase(b.node, b.pos, n.text!)).find(Boolean) : null;
    if (phrase) out.push(Decoration.inline(phrase.from, phrase.to, { class: `cmt${state}`, 'data-note': n.id }));
    else for (const b of mine) out.push(Decoration.node(b.pos, b.pos + b.node.nodeSize, { class: `cmtb${state}`, 'data-note': n.id }));
  }
  return DecorationSet.create(doc, out);
}
/** Draws comments as highlights over the text. They are decorations: nothing is written into the document. */
export const NoteMarks = Extension.create<Record<string, never>, { onNote: ((id: string) => void) | null }>({
  name: 'noteMarks',
  addStorage() { return { onNote: null }; },
  addProseMirrorPlugins() {
    const storage = this.storage;
    return [new Plugin<Marked>({
      key: noteKey,
      state: {
        init: () => ({ notes: [], set: DecorationSet.empty }),
        apply(tr, old) {
          const notes = tr.getMeta(noteKey) as ViewNote[] | undefined;
          if (!notes && !tr.docChanged) return old;
          const list = notes ?? old.notes;
          return { notes: list, set: list.length ? build(tr.doc, list) : DecorationSet.empty };
        },
      },
      props: {
        decorations: state => noteKey.getState(state)?.set,
        handleClick(_view, _pos, event) {
          const id = (event.target as HTMLElement | null)?.closest?.('[data-note]')?.getAttribute('data-note');
          if (id) storage.onNote?.(id);
          return false; // the click still places the cursor
        },
      },
    })];
  },
});
/** Tell the editor which comments to draw. */
export function showNotes(editor: Editor, notes: ViewNote[]) {
  if (editor.isDestroyed) return;
  editor.view.dispatch(editor.state.tr.setMeta(noteKey, notes).setMeta('addToHistory', false));
}

const runCols = (n: { attrs: Record<string, unknown> }) => (n.attrs.cols === '2' || n.attrs.cols === '3' ? String(n.attrs.cols) : null);
/** Group consecutive column blocks so text flows from column to column. View only. Reads the editor state, not leftover DOM attributes. */
export function wrapColRuns(view: EditorView) {
  const root = view.dom as HTMLElement, obs = (view as unknown as { domObserver?: { stop(): void; start(): void } }).domObserver;
  obs?.stop();
  try {
    for (const wrap of [...root.querySelectorAll(':scope > .colset')]) { while (wrap.firstChild) root.insertBefore(wrap.firstChild, wrap); wrap.remove(); }
    let pos = 0;
    for (let i = 0; i < view.state.doc.childCount;) {
      const node = view.state.doc.child(i), cols = runCols(node);
      if (!cols) { pos += node.nodeSize; i++; continue; }
      const line = node.attrs.colLine === 'on', first = view.nodeDOM(pos) as HTMLElement | null;
      if (!first || first.parentNode !== root) { pos += node.nodeSize; i++; continue; }
      const wrap = document.createElement('div'); wrap.className = 'colset'; wrap.dataset.cols = cols; if (line) wrap.dataset.colLine = 'on';
      root.insertBefore(wrap, first);
      while (i < view.state.doc.childCount && runCols(view.state.doc.child(i)) === cols && (view.state.doc.child(i).attrs.colLine === 'on') === line) {
        const n = view.state.doc.child(i), dom = view.nodeDOM(pos) as HTMLElement | null; if (dom) wrap.appendChild(dom); pos += n.nodeSize; i++;
      }
    }
  } finally { obs?.start(); }
}
const colAttr = (name: 'cols' | 'colLine', data: string, ok: (v: string | null) => string | null) => ({ default: null, keepOnSplit: true, parseHTML: (el: HTMLElement) => ok(el.getAttribute(data)), renderHTML: (a: Record<string, string | null>) => (ok(a[name] ?? null) ? { [data]: a[name] } : {}) });
/** Columns stored as cols=2|3 and colLine=on. Paste reads only those data attributes. */
export const ColBox = Extension.create({
  name: 'colBox',
  addGlobalAttributes() {
    return [{ types: ['paragraph', 'heading', 'bulletList', 'orderedList', 'blockquote', 'codeBlock', 'horizontalRule', 'table', 'image'], attributes: {
      cols: colAttr('cols', 'data-cols', v => (v === '2' || v === '3' ? v : null)),
      colLine: colAttr('colLine', 'data-col-line', v => (v === 'on' ? 'on' : null)),
    } }];
  },
  addProseMirrorPlugins() {
    return [new Plugin({ view: view => { const later = (v: EditorView) => { wrapColRuns(v); queueMicrotask(() => wrapColRuns(v)); }; later(view); return { update: later }; } })];
  },
});
