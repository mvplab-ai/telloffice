// The Doc editor: a Tiptap editor bound to the tab's live document, laid out the way word processors are:
// a menu bar, a toolbar docked across the top, an outline at the side and a real page on a canvas.
import { useEffect, useReducer, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as Y from 'yjs';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Collaboration, { isChangeOrigin } from '@tiptap/extension-collaboration';
import UniqueID from '@tiptap/extension-unique-id';
import Placeholder from '@tiptap/extension-placeholder';
import { Extension } from '@tiptap/core';
import { TextStyleKit } from '@tiptap/extension-text-style';
import TextAlign from '@tiptap/extension-text-align';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import type { FileSummary } from '@telloffice/kernel';
import { ID_NODES, blockId, toMarkdown } from '@telloffice/format-doc/model';
import { cleanParaBox, COL_HTML_CSS, COL_ORIGIN, contentWidth, findBlock, htmlStylesCss, MARGIN_MAX, MARGIN_MIN, PAGE_DEFAULT, PAGE_ROOT, PARA_BOX, paraBoxProblem, paraBoxStyle, pageCss, pageHtmlCss, pageIsDefault, pageProblem, paperInches, putCols, putPage, putStyle, readCols, readPage, readPageValue, readParaBox, readStyles, STYLE_DEFAULT, STYLE_TITLE, STYLES_ROOT, styleFromLook, stylesCss, wrapColHtml, type ColCount, type PageSetup, type ParaBox, type StyleName } from '@telloffice/format-doc';
import { yUndoPluginKey } from '@tiptap/y-tiptap';
import { api, download, go } from './lib.ts';
import { B, ColourPick, FontPick, Menu, Pop, SOFT_COLOURS, SizePick, ask, key, type MenuItem } from './ui.tsx';
import type { ViewProps } from './views.tsx';
import { CheckKeys, ColBox, DocBulletList, DocImage, DocListItem, DocRule, NoteMarks, TableParts, TablePicker, bindCheckDoc, inChecklist, insertImages, insertPageBreak, insertTable, notices, pickImage, plainDownload, showNotes, tickCurrent, toBullets, toggleChecklist, wrapColRuns } from './doc/parts.tsx';
import { FindBar, FindMarks } from './doc/find.tsx';
import './doc/doc.css';

const ZOOMS = [50, 75, 90, 100, 125, 150, 200];
const SPACINGS = ['1', '1.15', '1.5', '2'];
const sep: MenuItem = { sep: true };

export function DocView(props: ViewProps) {
  const { tabId, doc, tinted, dock, menus, onScope, onEmpty, notes, onNote } = props;
  const [editor, setEditor] = useState<Editor | null>(null);
  // Comments are drawn over the text they are about. The comments themselves live in the file page, which passes them in.
  const notesKey = JSON.stringify(notes ?? []), activeNote = notes?.find(n => n.active)?.id;
  useEffect(() => { if (editor) showNotes(editor, notes ?? []); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [editor, notesKey]);
  useEffect(() => { if (editor) (editor.storage as unknown as { noteMarks: { onNote: ((id: string) => void) | null } }).noteMarks.onNote = onNote ?? null; }, [editor, onNote]);
  useEffect(() => {
    if (!editor || !activeNote) return;
    const t = requestAnimationFrame(() => editor.view.dom.querySelector(`[data-note="${CSS.escape(activeNote)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    return () => cancelAnimationFrame(t);
  }, [editor, activeNote]);
  const onComment = () => (props as { onComment?: () => void }).onComment?.();
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let t = 0;
    const on = (e: Event) => { setNotice((e as CustomEvent<string>).detail); clearTimeout(t); t = window.setTimeout(() => setNotice(''), 7000); };
    notices.addEventListener('note', on);
    return () => { notices.removeEventListener('note', on); clearTimeout(t); };
  }, []);
  // The toolbar and the selection read the cursor, so redraw whenever it moves, not only when the text changes.
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!editor) return;
    editor.on('transaction', redraw); editor.on('update', redraw); doc.on('update', redraw);
    return () => { editor.off('transaction', redraw); editor.off('update', redraw); doc.off('update', redraw); };
  }, [editor, doc]);
  const [zoom, setZoomState] = useState(() => Number(localStorage.getItem('telloffice.zoom')) || 100);
  const [rail, setRail] = useState(() => localStorage.getItem('telloffice.outline') !== 'off');
  const [findOpen, setFindOpen] = useState(false);
  const [pageOpen, setPageOpen] = useState(false);
  const [paraOpen, setParaOpen] = useState(false);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); setFindOpen(true); }
      if (e.key === 'Escape') setFindOpen(false);
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, []);
  const setZoom = (z: number) => { const v = Math.min(200, Math.max(50, z)); setZoomState(v); localStorage.setItem('telloffice.zoom', String(v)); };
  const selected = editor ? selectedBlocks(editor) : [];
  const phrase = editor && selected.length ? selectedPhrase(editor) : '';
  const scopeKey = `${selected.join(' ')}|${phrase}`;
  useEffect(() => {
    const short = (n: number) => (phrase.length > n ? phrase.slice(0, n).trimEnd() + '…' : phrase);
    onScope(selected.length ? { chip: phrase ? `“${short(28)}”` : selected.length === 1 ? '1 block' : `${selected.length} blocks`, label: phrase ? `“${short(40)}”` : selected.length === 1 ? 'One selected block' : `${selected.length} selected blocks`, blockIds: selected, text: phrase || null } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, onScope]);
  const empty = editor ? editor.isEmpty : true;
  useEffect(() => { onEmpty(empty); }, [empty, onEmpty]);
  const outline = editor ? headings(editor) : [];
  const words = editor ? (editor.getText().match(/\S+/g) ?? []).length : 0;
  const view = { zoom, setZoom, rail, setRail: (on: boolean) => { setRail(on); localStorage.setItem('telloffice.outline', on ? 'on' : 'off'); } };
  return (
    <div className="work">
      {editor && menus && createPortal(<Menus editor={editor} doc={doc} view={view} tabId={tabId} onComment={onComment} onFind={() => setFindOpen(true)} onPage={() => setPageOpen(true)} onPara={() => setParaOpen(true)} />, menus)}
      {editor && pageOpen && <PageDialog editor={editor} doc={doc} onClose={() => setPageOpen(false)} />}
      {editor && paraOpen && <ParaDialog editor={editor} doc={doc} onClose={() => setParaOpen(false)} />}
      {editor && <div className="toolrow"><Toolbar editor={editor} doc={doc} view={view} onComment={onComment} onFind={() => setFindOpen(true)} /></div>}
      {editor && findOpen && <FindBar editor={editor} onClose={() => setFindOpen(false)} />}
      <div className="cols">
        {rail && <nav className="rail" aria-label="Outline">
          <h3>Outline</h3>
          {outline.length === 0 && <p className="muted" style={{ padding: '0 10px', fontSize: 12.5 }}>Headings will appear here.</p>}
          {outline.map(h => <button key={h.id} className={`nav l${h.level}`} onClick={() => document.querySelector(`[data-id="${CSS.escape(h.id)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{h.text}{tinted.includes(h.id) && <span className="dot end" title="Changed by the agent" />}</button>)}
        </nav>}
        <main className="main canvas">
          <div className="scroll pages"><article className="paper doc" style={{ zoom: zoom / 100 }}><Inner doc={doc} tinted={tinted} onEditor={setEditor} /></article></div>
          {notice && <div className="docnote" role="alert">{notice}</div>}
          {editor && <span className="wc" role="status">{words === 1 ? '1 word' : `${words.toLocaleString()} words`}</span>}
          {dock}
        </main>
      </div>
    </div>
  );
}

interface ViewState { zoom: number; setZoom(z: number): void; rail: boolean; setRail(on: boolean): void }
const fileName = () => document.title.replace(/ · TellOffice$/, '').replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Untitled';
const MARKS = ['bold', 'italic', 'underline', 'strike', 'code', 'subscript', 'superscript', 'textStyle'];
const clearLook = (editor: Editor) => { let ch = editor.chain().focus(); for (const m of MARKS) ch = ch.unsetMark(m); ch.run(); };
const STYLE_ORIGIN = 'telloffice-style';
const PAGE_ORIGIN = 'telloffice-page';
const LookOff = Extension.create({
  name: 'lookOff',
  addGlobalAttributes() {
    return [{ types: ['textStyle'], attributes: {
      fontWeight: { default: null, parseHTML: (el: HTMLElement) => (el.getAttribute('data-font-weight') === 'off' || el.style.fontWeight === 'off' ? 'off' : null), renderHTML: (a: { fontWeight?: string | null }) => (a.fontWeight === 'off' ? { 'data-font-weight': 'off', style: 'font-weight:400' } : {}) },
      fontStyle: { default: null, parseHTML: (el: HTMLElement) => (el.getAttribute('data-font-style') === 'off' || el.style.fontStyle === 'off' ? 'off' : null), renderHTML: (a: { fontStyle?: string | null }) => (a.fontStyle === 'off' ? { 'data-font-style': 'off', style: 'font-style:normal' } : {}) },
    } }];
  },
});
type Ts = { fontFamily?: string | null; fontSize?: string | null; color?: string | null; backgroundColor?: string | null; fontWeight?: string | null; fontStyle?: string | null };
const styleAtPos = ($pos: Editor['state']['selection']['$from']): StyleName | null => {
  for (let d = $pos.depth; d > 0; d--) {
    const n = $pos.node(d);
    if (n.type.name === 'blockquote') return 'quote';
    if (n.type.name === 'codeBlock') return null;
    if (n.type.name === 'heading') return n.attrs.level === 1 ? 'title' : n.attrs.level === 3 ? 'subheading' : 'heading';
  }
  return $pos.parent.isTextblock ? 'normal' : null;
};
const styleAt = (editor: Editor): StyleName | null => styleAtPos(editor.state.selection.$from);
const mixedStyles = (editor: Editor) => {
  const { from, to, empty } = editor.state.selection; if (empty) return false;
  const names = new Set<string>();
  editor.state.doc.nodesBetween(from, to, (node, pos) => { if (node.isTextblock) names.add(styleAtPos(editor.state.doc.resolve(Math.min(pos + 1, editor.state.doc.content.size))) ?? ''); });
  return names.size > 1;
};
function lookAt(editor: Editor, doc: Y.Doc) {
  const name = styleAt(editor); if (!name) return null;
  const ts = editor.getAttributes('textStyle') as Ts, def = readStyles(doc)[name] ?? {}, base = STYLE_DEFAULT[name];
  const size = Number(/^([\d.]+)pt$/.exec(ts.fontSize ?? '')?.[1] ?? def.size ?? base.size);
  const bold = ts.fontWeight === 'off' ? false : editor.isActive('bold') ? true : def.bold ?? base.bold;
  const italic = ts.fontStyle === 'off' ? false : editor.isActive('italic') ? true : def.italic ?? base.italic;
  return { name, ts, def, base, font: ts.fontFamily || def.font || base.font, size, color: ts.color || def.color || base.color, bold, italic };
}
function trackStyles(editor: Editor, doc: Y.Doc) {
  const um = yUndoPluginKey.getState(editor.state)?.undoManager;
  um?.addTrackedOrigin(STYLE_ORIGIN); um?.addToScope(doc.getMap(STYLES_ROOT));
  return um;
}
function trackPage(editor: Editor, doc: Y.Doc) {
  const um = yUndoPluginKey.getState(editor.state)?.undoManager;
  um?.addTrackedOrigin(PAGE_ORIGIN); um?.addToScope(doc.getMap(PAGE_ROOT));
  return um;
}
function applyPage(editor: Editor, doc: Y.Doc, setup: PageSetup) {
  if (!editor.isEditable) return;
  const problem = pageProblem(setup);
  if (problem) { notices.dispatchEvent(new CustomEvent('note', { detail: problem })); return; }
  const um = trackPage(editor, doc); um?.stopCapturing();
  putPage(doc, setup, PAGE_ORIGIN); um?.stopCapturing();
}
function paraTargets(editor: Editor): string[] {
  const { from, to } = editor.state.selection, ids: string[] = [];
  editor.state.doc.forEach((node, offset) => { if (offset < to && offset + node.nodeSize > from && (node.type.name === 'paragraph' || node.type.name === 'heading') && node.attrs.id) ids.push(node.attrs.id as string); });
  if (!ids.length) { const n = editor.state.selection.$from.node(1); if (n && (n.type.name === 'paragraph' || n.type.name === 'heading') && n.attrs.id) ids.push(n.attrs.id as string); }
  return ids;
}
function colTargets(editor: Editor): string[] {
  const ids = selectedBlocks(editor);
  if (ids.length) return ids;
  const n = editor.state.selection.$from.node(1);
  return n?.attrs.id ? [n.attrs.id as string] : [];
}
function trackCols(editor: Editor) {
  const um = yUndoPluginKey.getState(editor.state)?.undoManager;
  um?.addTrackedOrigin(COL_ORIGIN);
  return um;
}
function applyCols(editor: Editor, doc: Y.Doc, count: ColCount, line = false) {
  if (!editor.isEditable) return;
  const ids = colTargets(editor); if (!ids.length) { notices.dispatchEvent(new CustomEvent('note', { detail: 'Click in a block, or select the blocks to put in columns.' })); return; }
  const um = trackCols(editor); um?.stopCapturing();
  putCols(doc, ids, count, line && count > 1, COL_ORIGIN); um?.stopCapturing();
}
function applyPara(editor: Editor, doc: Y.Doc, box: ParaBox) {
  if (!editor.isEditable) return;
  const ids = paraTargets(editor); if (!ids.length) { notices.dispatchEvent(new CustomEvent('note', { detail: 'Select a paragraph or a heading.' })); return; }
  const width = contentWidth(doc), problem = paraBoxProblem(box, width);
  if (problem) { notices.dispatchEvent(new CustomEvent('note', { detail: problem })); return; }
  const attrs = { indentLeft: box.left ? String(box.left) : null, indentRight: box.right ? String(box.right) : null, indentFirst: box.first ? String(box.first) : null, indentHang: box.hang ? String(box.hang) : null, spaceBefore: box.before !== undefined ? String(box.before) : null, spaceAfter: box.after !== undefined ? String(box.after) : null };
  editor.chain().focus().updateAttributes('paragraph', attrs).updateAttributes('heading', attrs).run();
}
function stripAbsorbed(editor: Editor, look: NonNullable<ReturnType<typeof lookAt>>) {
  const { state } = editor, mark = state.schema.marks.textStyle, tr = state.tr;
  const start = state.selection.$from.start(), end = state.selection.$from.end();
  state.doc.nodesBetween(start, end, (node, pos) => {
    if (!node.isText || !mark) return;
    const from = Math.max(pos, start), to = Math.min(pos + node.nodeSize, end);
    const attrs = { ...(node.marks.find(m => m.type === mark)?.attrs ?? {}) } as Ts;
    let changed = false;
    if (attrs.fontFamily && attrs.fontFamily === look.font) { attrs.fontFamily = null; changed = true; }
    if (attrs.fontSize && Number(/^([\d.]+)pt$/.exec(attrs.fontSize)?.[1]) === look.size) { attrs.fontSize = null; changed = true; }
    if (attrs.color && attrs.color.toUpperCase() === look.color.toUpperCase()) { attrs.color = null; changed = true; }
    if (look.bold && node.marks.some(m => m.type.name === 'bold')) tr.removeMark(from, to, state.schema.marks.bold!);
    if (!look.bold && attrs.fontWeight === 'off') { attrs.fontWeight = null; changed = true; }
    if (look.italic && node.marks.some(m => m.type.name === 'italic')) tr.removeMark(from, to, state.schema.marks.italic!);
    if (!look.italic && attrs.fontStyle === 'off') { attrs.fontStyle = null; changed = true; }
    if (!changed) return;
    tr.removeMark(from, to, mark);
    if (attrs.fontFamily || attrs.fontSize || attrs.color || attrs.backgroundColor || attrs.fontWeight || attrs.fontStyle) tr.addMark(from, to, mark.create(attrs));
  });
  if (tr.docChanged) editor.view.dispatch(tr);
}
function updateStyleToMatch(editor: Editor, doc: Y.Doc) {
  if (!editor.isEditable) return;
  const look = lookAt(editor, doc); if (!look) return;
  const um = trackStyles(editor, doc); um?.stopCapturing();
  stripAbsorbed(editor, look);
  putStyle(doc, look.name, styleFromLook({ font: look.font, size: look.size, color: look.color, bold: look.bold, italic: look.italic }, look.def, look.base), STYLE_ORIGIN);
  um?.stopCapturing();
}
function resetCurrentStyle(editor: Editor, doc: Y.Doc) {
  if (!editor.isEditable) return;
  const name = styleAt(editor); if (!name || !readStyles(doc)[name]) return;
  const um = trackStyles(editor, doc); um?.stopCapturing();
  putStyle(doc, name, null, STYLE_ORIGIN); um?.stopCapturing();
}
function toggleBoldLook(editor: Editor, doc: Y.Doc) {
  const look = mixedStyles(editor) ? null : lookAt(editor, doc);
  if (!look) { editor.chain().focus().toggleBold().run(); return; }
  if (look.bold) editor.chain().focus().unsetBold().setMark('textStyle', (look.def.bold ?? look.base.bold) ? { fontWeight: 'off' } : { fontWeight: null }).run();
  else editor.chain().focus().setMark('textStyle', { fontWeight: null }).unsetBold().setBold().run();
}
function toggleItalicLook(editor: Editor, doc: Y.Doc) {
  const look = mixedStyles(editor) ? null : lookAt(editor, doc);
  if (!look) { editor.chain().focus().toggleItalic().run(); return; }
  if (look.italic) editor.chain().focus().unsetItalic().setMark('textStyle', (look.def.italic ?? look.base.italic) ? { fontStyle: 'off' } : { fontStyle: null }).run();
  else editor.chain().focus().setMark('textStyle', { fontStyle: null }).unsetItalic().setItalic().run();
}
const LookKeys = (doc: Y.Doc) => Extension.create({
  name: 'lookKeys', priority: 1000,
  addKeyboardShortcuts() { return { 'Mod-b': () => { toggleBoldLook(this.editor as Editor, doc); return true; }, 'Mod-i': () => { toggleItalicLook(this.editor as Editor, doc); return true; } }; },
});
const setSpacing = (editor: Editor, v: string) => editor.chain().focus().updateAttributes('paragraph', { lineHeight: v || null }).updateAttributes('heading', { lineHeight: v || null }).run();
/** Removes the link under the cursor, or asks for an address and links the selected text (or inserts the address as a link). */
async function setLink(editor: Editor) {
  if (editor.isActive('link')) { editor.chain().focus().extendMarkRange('link').unsetLink().run(); return; }
  const { from, to, empty } = editor.state.selection;
  const sel = editor.state.doc.textBetween(from, to).trim();
  const typed = /^https?:\/\/\S+$/.test(sel) ? sel : await ask({ title: empty ? 'Insert a link' : 'Link the selected text', ok: 'Add link', field: { label: 'Web address', type: 'url', placeholder: 'https://example.com' } });
  if (!typed) { editor.commands.focus(); return; }
  const href = /^[a-z][\w+.-]*:/i.test(typed) ? typed : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(typed) ? `mailto:${typed}` : `https://${typed}`;
  if (!/^(https?:|mailto:)/i.test(href)) { notices.dispatchEvent(new CustomEvent('note', { detail: 'Only web and email addresses can be links.' })); editor.commands.focus(); return; }
  const c = editor.chain().focus().setTextSelection({ from, to });
  if (empty) c.insertContent({ type: 'text', text: typed, marks: [{ type: 'link', attrs: { href } }] }).run();
  else c.setLink({ href }).run();
}
/** The link shortcut. The file page keeps Ctrl/⌘+K without Shift for the instruction box. */
const LinkKey = Extension.create({ name: 'linkKey', addKeyboardShortcuts() { return { 'Mod-Shift-k': () => { void setLink(this.editor as Editor); return true; } }; } });

/** File, Edit, View, Insert, Format. Every command here also has a toolbar button, a shortcut, or can be asked of the agent. */
function Menus({ editor, doc, view, tabId, onComment, onFind, onPage, onPara }: { editor: Editor; doc: Y.Doc; view: ViewState; tabId: string; onComment(): void; onFind(): void; onPage(): void; onPara(): void }) {
  const c = () => editor.chain().focus();
  const align = (['center', 'right', 'justify'] as const).find(a => editor.isActive({ textAlign: a })) ?? 'left';
  const spacing = String(editor.getAttributes('paragraph').lineHeight ?? editor.getAttributes('heading').lineHeight ?? '');
  const say = (message: string) => notices.dispatchEvent(new CustomEvent('note', { detail: message }));
  // The web page download carries its pictures inside it, so the one file can be sent to anyone.
  const html = async () => {
    const page = new DOMParser().parseFromString(editor.getHTML(), 'text/html');
    await Promise.all([...page.querySelectorAll('img')].map(async img => {
      const src = img.getAttribute('src') ?? '';
      if (!src.startsWith('/api/assets/')) return;
      try {
        const blob = await (await fetch(src)).blob();
        img.setAttribute('src', await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(blob); }));
      } catch { img.setAttribute('src', location.origin + src); }
    }));
    const setup = readPage(doc);
    const sheet = pageHtmlCss(setup) || 'body{max-width:6.5in;margin:1in auto;padding:0 24px;font:12pt/1.5 Georgia,serif;color:#222}';
    const checks = 'ul[data-check=list]{list-style:none;padding-left:0}ul[data-check=list] li{display:flex;gap:.5em;align-items:flex-start}ul[data-check=list] input{margin-top:.35em}';
    let face = '';
    if (!pageIsDefault(setup)) {
      for (const sheetRules of document.styleSheets) {
        let rules: CSSRuleList | undefined;
        try { rules = sheetRules.cssRules; } catch { continue; }
        for (const rule of rules) {
          if (!(rule instanceof CSSFontFaceRule) || !rule.cssText.includes('newsreader-latin-wght-normal')) continue;
          const src = /url\(["']?([^"')]+)["']?\)/.exec(rule.cssText)?.[1];
          if (!src) continue;
          const bytes = new Uint8Array(await (await fetch(src)).arrayBuffer());
          let bin = '';
          for (const b of bytes) bin += String.fromCharCode(b);
          face = `@font-face{font-family:'Newsreader Variable';font-style:normal;font-weight:200 800;src:url(data:font/woff2;base64,${btoa(bin)}) format('woff2')}`;
        }
      }
    }
    wrapColHtml(page.body);
    return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>${fileName().replace(/[<&]/g, '')}</title><style>${face}${sheet}${checks}${COL_HTML_CSS}h1{font-size:26pt;line-height:1.2}h2{font-size:17pt}h3{font-size:13.5pt}blockquote{margin-left:0;padding-left:14px;border-left:2px solid #ccc;color:#555}table{border-collapse:collapse;width:100%;margin:1em 0}td,th{border:1px solid #aaa;padding:6px 9px;text-align:left;vertical-align:top}th{background:#f3f2ec}td p,th p{margin:0}figure{margin:1em 0}img{max-width:100%;height:auto}figcaption{font-size:.85em;color:#666;margin-top:.4em}[data-break=page]{break-after:page;page-break-after:always}${htmlStylesCss(readStyles(doc))}</style></head><body>\n${page.body.innerHTML}\n</body></html>\n`;
  };
  const word = async () => {
    try {
      const res = await fetch(`/api/tabs/${tabId}/export/docx`);
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `The Word file could not be made (the server answered ${res.status}).`);
      const url = URL.createObjectURL(await res.blob()), a = document.createElement('a');
      a.href = url; a.download = `${fileName()}.docx`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { say(e instanceof Error ? e.message : 'The Word file could not be made.'); }
  };
  const hasSelection = !editor.state.selection.empty;
  const inTable = editor.isActive('table'), can = editor.can();
  const file: MenuItem[] = [
    { label: 'New doc', icon: 'plus', run: () => { void api<FileSummary>('/files', { json: { name: 'Untitled doc', format: 'doc' } }).then(f => go(`/f/${f.id}`)); } },
    sep,
    { label: 'Download as Word (.docx)', run: () => { void word(); } },
    { label: 'Download as Markdown (.md)', run: () => download(`${fileName()}.md`, toMarkdown(doc).replaceAll('](/api/assets/', `](${location.origin}/api/assets/`), 'text/markdown') },
    { label: 'Download as web page (.html)', run: () => { void html().then(page => download(`${fileName()}.html`, page, 'text/html')); } },
    { label: 'Download as plain text (.txt)', run: () => download(`${fileName()}.txt`, plainDownload(editor), 'text/plain') },
    sep,
    { label: 'Page setup', disabled: !editor.isEditable, run: () => { if (editor.isEditable) onPage(); } },
    { label: 'Print or save as PDF', icon: 'print', hint: key('P'), run: () => print() },
  ];
  const edit: MenuItem[] = [
    { label: 'Undo', icon: 'undo', hint: key('Z'), disabled: !editor.can().undo(), run: () => c().undo().run() },
    { label: 'Redo', icon: 'redo', hint: key('Z', true), disabled: !editor.can().redo(), run: () => c().redo().run() },
    sep,
    { label: 'Select all', hint: key('A'), run: () => c().selectAll().run() },
    { label: 'Find and replace', icon: 'search', hint: key('F'), run: onFind },
  ];
  const see: MenuItem[] = [
    { label: 'Show outline', on: view.rail, run: () => view.setRail(!view.rail) },
    sep,
    { label: 'Zoom in', run: () => view.setZoom(ZOOMS.find(z => z > view.zoom) ?? 200) },
    { label: 'Zoom out', run: () => view.setZoom([...ZOOMS].reverse().find(z => z < view.zoom) ?? 50) },
    { label: 'Actual size (100%)', on: view.zoom === 100, run: () => view.setZoom(100) },
  ];
  const insert: MenuItem[] = [
    { label: 'Table', icon: 'table', run: () => insertTable(editor, 3, 3, doc) },
    { label: 'Picture from this computer', icon: 'image', run: () => pickImage(f => { void insertImages(editor, [f]); }) },
    { label: 'Comment', icon: 'comment', disabled: !hasSelection, run: onComment },
    sep,
    { label: editor.isActive('link') ? 'Remove link' : 'Link', icon: 'link', hint: key('K', true), run: () => void setLink(editor) },
    { label: 'Divider', icon: 'rule', run: () => c().setHorizontalRule().run() },
    { label: 'Page break', hint: key('Enter'), run: () => insertPageBreak(editor) },
    sep,
    { label: 'Bulleted list', icon: 'ul', on: editor.isActive('bulletList') && !inChecklist(editor), run: () => toBullets(editor) },
    { label: 'Numbered list', icon: 'ol', on: editor.isActive('orderedList'), run: () => c().toggleOrderedList().run() },
    { label: 'Checklist', icon: 'check', on: inChecklist(editor), hint: key('9', true), run: () => toggleChecklist(editor) },
    { label: 'Quote', icon: 'quote', on: editor.isActive('blockquote'), run: () => c().toggleBlockquote().run() },
    { label: 'Code block', icon: 'code', on: editor.isActive('codeBlock'), run: () => c().toggleCodeBlock().run() },
  ];
  const format: MenuItem[] = [
    { label: 'Bold', on: lookAt(editor, doc)?.bold ?? editor.isActive('bold'), hint: key('B'), run: () => toggleBoldLook(editor, doc) },
    { label: 'Italic', on: lookAt(editor, doc)?.italic ?? editor.isActive('italic'), hint: key('I'), run: () => toggleItalicLook(editor, doc) },
    { label: 'Underline', on: editor.isActive('underline'), hint: key('U'), run: () => c().toggleUnderline().run() },
    { label: 'Strikethrough', on: editor.isActive('strike'), run: () => c().toggleStrike().run() },
    { label: 'Superscript', on: editor.isActive('superscript'), run: () => c().unsetSubscript().toggleSuperscript().run() },
    { label: 'Subscript', on: editor.isActive('subscript'), run: () => c().unsetSuperscript().toggleSubscript().run() },
    sep,
    { label: 'Align left', on: align === 'left', run: () => c().unsetTextAlign().run() },
    { label: 'Centre', on: align === 'center', run: () => c().setTextAlign('center').run() },
    { label: 'Align right', on: align === 'right', run: () => c().setTextAlign('right').run() },
    { label: 'Justify', on: align === 'justify', run: () => c().setTextAlign('justify').run() },
    sep,
    ...['', ...SPACINGS].map(v => ({ label: v ? `Line spacing ${v}` : 'Line spacing normal', on: spacing === v, run: () => setSpacing(editor, v) })),
    { label: 'Paragraph', disabled: !editor.isEditable, run: () => { if (editor.isEditable) onPara(); } },
    sep,
    ...([[1, false, 'One column'], [2, false, 'Two columns'], [2, true, 'Two columns with a line'], [3, false, 'Three columns'], [3, true, 'Three columns with a line']] as const).map(([count, line, label]) => ({ label, disabled: !editor.isEditable, on: colTargets(editor).some(id => { const n = findBlock(doc, id)?.node, c = n ? readCols(n) : null; return !!c && c.count === count && c.line === line; }), run: () => applyCols(editor, doc, count, line) })),
    sep,
    { label: 'Checklist', icon: 'check', on: inChecklist(editor), hint: key('9', true), run: () => toggleChecklist(editor) },
    { label: 'Tick item', disabled: !inChecklist(editor), hint: key('Enter', true), run: () => tickCurrent(editor) },
    { label: 'Clear formatting', icon: 'clear', run: () => clearLook(editor) },
    sep,
    { label: `Update ${STYLE_TITLE[styleAt(editor) ?? 'normal']} to match`, disabled: !editor.isEditable || !styleAt(editor), run: () => updateStyleToMatch(editor, doc) },
    { label: `Reset ${STYLE_TITLE[styleAt(editor) ?? 'normal']}`, disabled: !editor.isEditable || !styleAt(editor), run: () => resetCurrentStyle(editor, doc) },
  ];
  const cell = (label: string, run: () => void, disabled = !inTable, more: Partial<MenuItem> = {}): MenuItem => ({ label, disabled, run, ...more });
  const table: MenuItem[] = [
    { label: 'Insert table', icon: 'table', run: () => insertTable(editor, 3, 3, doc) },
    sep,
    cell('Insert row above', () => c().addRowBefore().run()),
    cell('Insert row below', () => c().addRowAfter().run()),
    cell('Insert column left', () => c().addColumnBefore().run()),
    cell('Insert column right', () => c().addColumnAfter().run()),
    sep,
    cell('Delete row', () => c().deleteRow().run()),
    cell('Delete column', () => c().deleteColumn().run()),
    cell('Delete table', () => c().deleteTable().run(), !inTable, { icon: 'trash' }),
    sep,
    cell('Merge cells', () => c().mergeCells().run(), !inTable || !can.mergeCells()),
    cell('Split cell', () => c().splitCell().run(), !inTable || !can.splitCell()),
    sep,
    cell('Header row', () => c().toggleHeaderRow().run(), !inTable, { on: inTable && headerRow(editor) }),
    cell('Header column', () => c().toggleHeaderColumn().run(), !inTable, { on: inTable && headerColumn(editor) }),
  ];
  return <><Menu label="File" items={file} width={268} /><Menu label="Edit" items={edit} /><Menu label="View" items={see} /><Menu label="Insert" items={insert} width={252} /><Menu label="Format" items={format} width={260} /><Menu label="Table" items={table} /></>;
}

function ParaDialog({ editor, doc, onClose }: { editor: Editor; doc: Y.Doc; onClose(): void }) {
  const ids = paraTargets(editor), start = ids[0] ? readParaBox((() => { let hit: Y.XmlElement | null = null; doc.getXmlFragment('default').forEach(n => { if (n instanceof Y.XmlElement && n.getAttribute('id') === ids[0]) hit = n; }); return hit ?? new Y.XmlElement('paragraph'); })(), contentWidth(doc)) : {};
  const box = useRef<HTMLDialogElement>(null);
  const [left, setLeft] = useState(start.left !== undefined ? String(start.left) : ''), [right, setRight] = useState(start.right !== undefined ? String(start.right) : ''), [first, setFirst] = useState(start.first !== undefined ? String(start.first) : ''), [hang, setHang] = useState(start.hang !== undefined ? String(start.hang) : ''), [before, setBefore] = useState(start.before !== undefined ? String(start.before) : ''), [after, setAfter] = useState(start.after !== undefined ? String(start.after) : '');
  useEffect(() => { if (box.current && !box.current.open) box.current.showModal(); }, []);
  const n = (v: string) => (v.trim() === '' ? null : Math.round(Number(v) * 100) / 100);
  const next = (): ParaBox => ({ ...(n(left) ? { left: n(left)! } : {}), ...(n(right) ? { right: n(right)! } : {}), ...(n(first) ? { first: n(first)! } : {}), ...(n(hang) ? { hang: n(hang)! } : {}), ...(before.trim() === '' ? {} : { before: n(before)! }), ...(after.trim() === '' ? {} : { after: n(after)! }) });
  const apply = () => { const got = next(); applyPara(editor, doc, got); if (!paraBoxProblem(got, contentWidth(doc)) && paraTargets(editor).length) { box.current?.close(); onClose(); } };
  const shut = () => { box.current?.close(); onClose(); };
  const field = (id: string, label: string, value: string, set: (v: string) => void, min: number, max: number) => (
    <div className="fld"><label htmlFor={id}>{label} (inches)</label><input className="inp" id={id} type="number" min={min} max={max} step={0.05} value={value} onChange={e => set(e.target.value)} /></div>
  );
  return (
    <dialog ref={box} className="ask" aria-labelledby="para-t" onCancel={e => { e.preventDefault(); shut(); }}>
      <form noValidate onSubmit={e => { e.preventDefault(); apply(); }}>
        <h2 id="para-t">Paragraph</h2>
        {field('para-left', 'Left indent', left, setLeft, 0, 10)}{field('para-right', 'Right indent', right, setRight, 0, 10)}
        {field('para-first', 'First-line indent', first, v => { setFirst(v); if (v.trim()) setHang(''); }, 0, 10)}{field('para-hang', 'Hanging indent', hang, v => { setHang(v); if (v.trim()) setFirst(''); }, 0, 10)}
        {field('para-before', 'Space before', before, setBefore, 0, 2)}{field('para-after', 'Space after', after, setAfter, 0, 2)}
        <div className="row ask-b"><button type="button" className="btn" onClick={() => { setLeft(''); setRight(''); setFirst(''); setHang(''); setBefore(''); setAfter(''); }}>Clear</button><button type="button" className="btn" onClick={shut}>Cancel</button><button type="submit" className="btn pri">Apply</button></div>
      </form>
    </dialog>
  );
}

function PageDialog({ editor, doc, onClose }: { editor: Editor; doc: Y.Doc; onClose(): void }) {
  const start = readPage(doc);
  const box = useRef<HTMLDialogElement>(null);
  const [size, setSize] = useState(start.size), [orientation, setOrientation] = useState(start.orientation);
  const [top, setTop] = useState(String(start.top)), [right, setRight] = useState(String(start.right)), [bottom, setBottom] = useState(String(start.bottom)), [left, setLeft] = useState(String(start.left));
  useEffect(() => { if (box.current && !box.current.open) box.current.showModal(); }, []);
  const n = (v: string) => Math.round(Number(v) * 100) / 100;
  const next = (): PageSetup => ({ size, orientation, top: n(top), right: n(right), bottom: n(bottom), left: n(left) });
  const apply = () => { const setup = next(); applyPage(editor, doc, setup); if (!pageProblem(setup)) { box.current?.close(); onClose(); } };
  const shut = () => { box.current?.close(); onClose(); };
  const field = (id: string, label: string, value: string, set: (v: string) => void) => (
    <div className="fld"><label htmlFor={id}>{label} (inches)</label><input className="inp" id={id} type="number" min={MARGIN_MIN} max={MARGIN_MAX} step={0.05} value={value} onChange={e => set(e.target.value)} /></div>
  );
  return (
    <dialog ref={box} className="ask" aria-labelledby="page-t" onCancel={e => { e.preventDefault(); shut(); }}>
      <form noValidate onSubmit={e => { e.preventDefault(); apply(); }}>
        <h2 id="page-t">Page setup</h2>
        <div className="fld"><label htmlFor="page-size">Size</label><select className="inp" id="page-size" value={size} onChange={e => setSize(e.target.value as PageSetup['size'])}><option value="letter">Letter</option><option value="a4">A4</option></select></div>
        <div className="fld"><label htmlFor="page-orient">Orientation</label><select className="inp" id="page-orient" value={orientation} onChange={e => setOrientation(e.target.value as PageSetup['orientation'])}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></div>
        {field('page-top', 'Top margin', top, setTop)}{field('page-bottom', 'Bottom margin', bottom, setBottom)}
        {field('page-left', 'Left margin', left, setLeft)}{field('page-right', 'Right margin', right, setRight)}
        <div className="row ask-b"><button type="button" className="btn" onClick={shut}>Cancel</button><button type="submit" className="btn pri">Apply</button></div>
      </form>
    </dialog>
  );
}

/** The table the cursor is in, if any. */
function tableAt(editor: Editor) {
  const { $from } = editor.state.selection;
  for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === 'table') return $from.node(d);
  return null;
}
function headerRow(editor: Editor): boolean {
  const first = tableAt(editor)?.firstChild;
  let all = !!first?.childCount;
  first?.forEach(cellNode => { if (cellNode.type.name !== 'tableHeader') all = false; });
  return all;
}
function headerColumn(editor: Editor): boolean {
  const t = tableAt(editor);
  let all = !!t?.childCount;
  t?.forEach(row => { if (row.firstChild?.type.name !== 'tableHeader') all = false; });
  return all;
}

function thumbStyle(setup: PageSetup): { left: string; right: string; top: string; bottom: string; width: string; height: string; padding: string } | undefined {
  if (pageIsDefault(setup)) return undefined;
  const paper = paperInches(setup), box = 16 / 10;
  const tall = paper.w / paper.h < box;
  const height = tall ? 84 : 84 * box * paper.h / paper.w, width = tall ? 84 * paper.w / paper.h / box : 84;
  return { left: `${(100 - width) / 2}%`, right: 'auto', top: `${(100 - height) / 2}%`, bottom: 'auto', width: `${width}%`, height: `${height}%`, padding: `${setup.top / paper.w * width}% ${setup.right / paper.w * width}% ${setup.bottom / paper.w * width}% ${setup.left / paper.w * width}%` };
}

/** A doc's miniature: the first lines of the page, in their own fonts and colours. */
export function DocThumb({ data, page }: { data: { t: string; level?: number; text: string; align?: string; font?: string; color?: string; size?: number; bold?: boolean; italic?: boolean; rows?: string[][] }[] | null; page?: unknown }) {
  const setup = readPageValue(page);
  return (
    <div className="pm" aria-hidden="true" style={thumbStyle(setup)}>
      {(Array.isArray(data) ? data : []).map((l, i) => {
        const style = { textAlign: l.align as 'left' | undefined, fontFamily: l.font, color: l.color, ...(l.size ? { fontSize: `${(l.size / 12) * 4.1}cqw` } : {}), ...(l.bold === undefined ? {} : { fontWeight: l.bold ? 700 : 400 }), ...(l.italic === undefined ? {} : { fontStyle: l.italic ? 'italic' as const : 'normal' as const }) };
        if (l.t === 'divider') return <hr key={i} />;
        if (l.t === 'table') return <table key={i} style={{ fontFamily: l.font }}><tbody>{(l.rows ?? []).map((r, y) => <tr key={y}>{r.map((cellText, x) => <td key={x}>{cellText}</td>)}</tr>)}</tbody></table>;
        if (l.t === 'image') return <div key={i} className="img" />;
        if (l.t === 'heading') return <div key={i} className={`h${l.level ?? 1}`} style={style}>{l.text}</div>;
        if (l.t === 'bullet_list' || l.t === 'numbered_list' || l.t === 'checklist') return <div key={i} className="li" style={style}>{l.text.split('\n').map((x, n) => `${l.t === 'numbered_list' ? `${n + 1}.` : l.t === 'checklist' ? '' : '•'} ${x}`).join('\n')}</div>;
        return <p key={i} className={l.t === 'quote' ? 'q' : undefined} style={style}>{l.text}</p>;
      })}
    </div>
  );
}

function Inner({ doc, tinted, onEditor }: { doc: Y.Doc; tinted: string[]; onEditor(e: Editor | null): void }) {
  const [named, setNamed] = useState(() => stylesCss(readStyles(doc)));
  const [sheet, setSheet] = useState(() => pageCss(readPage(doc)));
  useEffect(() => {
    const sync = () => { setNamed(stylesCss(readStyles(doc))); setSheet(pageCss(readPage(doc))); };
    doc.on('update', sync); sync();
    return () => { doc.off('update', sync); };
  }, [doc]);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ undoRedo: false, trailingNode: false, horizontalRule: false, bulletList: false, listItem: false, link: { openOnClick: false, autolink: true } }),
      DocBulletList, DocListItem, CheckKeys, DocRule,
      Collaboration.configure({ document: doc, field: 'default' }),
      UniqueID.configure({ types: ID_NODES, attributeName: 'id', generateID: () => blockId(), filterTransaction: tr => !isChangeOrigin(tr) }),
      TextStyleKit.configure({ lineHeight: false }), // line spacing belongs to the paragraph, as in Word; see LineSpacing
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      LineSpacing, ColBox, LookOff, LookKeys(doc), LinkKey, Subscript, Superscript,
      ...TableParts, DocImage, NoteMarks, FindMarks,
      Placeholder.configure({ placeholder: 'Write here, or tell the agent what to make in the box below' }),
    ],
    editorProps: { attributes: { 'aria-label': 'Document', spellcheck: 'true' } },
    shouldRerenderOnTransaction: true,
  }, [doc]);
  useEffect(() => { onEditor(editor); return () => onEditor(null); }, [editor, onEditor]);
  useEffect(() => { if (editor) bindCheckDoc(editor, doc); }, [editor, doc]);
  useEffect(() => { if (editor && doc.share.has(PAGE_ROOT)) trackPage(editor, doc); }, [editor, doc]);
  useEffect(() => { if (editor) trackCols(editor); }, [editor, doc]);
  useEffect(() => {
    if (!editor) return;
    const sync = () => { wrapColRuns(editor.view); queueMicrotask(() => wrapColRuns(editor.view)); };
    doc.on('update', sync); sync();
    return () => { doc.off('update', sync); };
  }, [editor, doc]);
  return (
    <>
      {named && <style>{named}</style>}
      {sheet && <style>{sheet}</style>}
      {tinted.length > 0 && <style>{`${tinted.map(id => `.ProseMirror>[data-id="${CSS.escape(id)}"],.ProseMirror>.colset>[data-id="${CSS.escape(id)}"]`).join(',')}{background:var(--acc-tint);box-shadow:-10px 0 0 var(--acc-tint),10px 0 0 var(--acc-tint)}`}</style>}
      <EditorContent editor={editor} />
    </>
  );
}

/** Line spacing, indents and paragraph spacing. Stored as the same attributes the agent's format tool writes. Paste reads only these data attributes, not ordinary CSS. */
const LineSpacing = Extension.create({
  name: 'lineSpacing',
  addGlobalAttributes() {
    const boxAttr = (attr: string, key: keyof ParaBox) => ({ default: null, parseHTML: (el: HTMLElement) => { const n = Number(el.getAttribute(`data-${attr}`)), max = key === 'before' || key === 'after' ? 2 : 12, min = key === 'before' || key === 'after' ? 0 : 0.01; return Number.isFinite(n) && n >= min && n <= max ? String(Math.round(n * 100) / 100) : null; }, renderHTML: () => ({}) });
    return [{ types: ['paragraph', 'heading'], attributes: {
      lineHeight: { default: null, parseHTML: (el: HTMLElement) => el.style.lineHeight || null, renderHTML: (a: Record<string, string | null>) => {
        const box = cleanParaBox({ left: a.indentLeft ?? undefined, right: a.indentRight ?? undefined, first: a.indentFirst ?? undefined, hang: a.indentHang ?? undefined, before: a.spaceBefore ?? undefined, after: a.spaceAfter ?? undefined } as ParaBox);
        const data = Object.fromEntries(PARA_BOX.flatMap(([attr, key]) => (box[key] !== undefined ? [[`data-${attr.replace(/[A-Z]/g, m => `-${m.toLowerCase()}`)}`, String(box[key])]] : [])));
        const style = [a.lineHeight ? `line-height:${a.lineHeight}` : '', paraBoxStyle(box)].filter(Boolean).join(';');
        return { ...data, ...(style ? { style } : {}) };
      } },
      indentLeft: boxAttr('indent-left', 'left'), indentRight: boxAttr('indent-right', 'right'), indentFirst: boxAttr('indent-first', 'first'), indentHang: boxAttr('indent-hang', 'hang'), spaceBefore: boxAttr('space-before', 'before'), spaceAfter: boxAttr('space-after', 'after'),
    } }];
  },
});

/** Hand controls for text, in the order word processors use. Everything here can also be asked of the agent, which stores the same formatting. */
export function Toolbar({ editor, doc, view, onComment, onFind }: { editor: Editor; doc: Y.Doc; view: ViewState; onComment?(): void; onFind?(): void }) {
  const style = editor.isActive('heading', { level: 1 }) ? '1' : editor.isActive('heading', { level: 2 }) ? '2' : editor.isActive('heading', { level: 3 }) ? '3' : 'p';
  const look = lookAt(editor, doc);
  const ts = editor.getAttributes('textStyle') as Ts;
  const font = ts.fontFamily || look?.def.font || '', size = /^([\d.]+)pt$/.exec(ts.fontSize ?? '')?.[1] || (look?.def.size ? String(look.def.size) : '');
  const normal = look?.size ?? (style === '1' ? 26 : style === '2' ? 17 : style === '3' ? 13.5 : 12); // the size text has when none is set
  const align = (['center', 'right', 'justify'] as const).find(a => editor.isActive({ textAlign: a })) ?? 'left';
  const spacing = String(editor.getAttributes('paragraph').lineHeight ?? editor.getAttributes('heading').lineHeight ?? '');
  const c = () => editor.chain().focus();
  const setSize = (v: number | null) => { if (v) c().setFontSize(`${v}pt`).run(); else c().unsetFontSize().run(); };
  const step = (by: number) => setSize(Math.min(200, Math.max(1, Math.round((size ? Number(size) : normal) + by))));
  const rest = (
    <>
      <B n="quote" label="Quote" on={editor.isActive('blockquote')} run={() => c().toggleBlockquote().run()} />
      <B n="rule" label="Divider" run={() => c().setHorizontalRule().run()} />
      <B n="code" label="Code" on={editor.isActive('code')} run={() => c().toggleCode().run()} />
      <B text="x²" label="Superscript" on={editor.isActive('superscript')} run={() => c().unsetSubscript().toggleSuperscript().run()} />
      <B text="x₂" label="Subscript" on={editor.isActive('subscript')} run={() => c().unsetSuperscript().toggleSubscript().run()} />
      <B n="clear" label="Clear formatting" run={() => clearLook(editor)} />
    </>
  );
  return (
    <div className="tools" role="toolbar" aria-label="Formatting">
      <B n="undo" label={`Undo your last edit (${key('Z')})`} run={() => c().undo().run()} disabled={!editor.can().undo()} />
      <B n="redo" label={`Redo (${key('Z', true)})`} run={() => c().redo().run()} disabled={!editor.can().redo()} />
      <B n="print" label={`Print or save as PDF (${key('P')})`} run={() => print()} />
      <B n="search" label={`Find and replace (${key('F')})`} run={() => onFind?.()} />
      <label className="vh" htmlFor="tzoom">Zoom</label>
      <select id="tzoom" style={{ width: 68 }} value={view.zoom} title="Zoom" onChange={e => view.setZoom(Number(e.target.value))}>
        {!ZOOMS.includes(view.zoom) && <option value={view.zoom}>{view.zoom}%</option>}
        {ZOOMS.map(z => <option key={z} value={z}>{z}%</option>)}
      </select>
      <span className="sep" />
      <label className="vh" htmlFor="tstyle">Text style</label>
      <select id="tstyle" style={{ width: 112 }} value={style} title="Text style" onChange={e => { const v = e.target.value; if (v === 'p') c().setParagraph().run(); else c().setHeading({ level: Number(v) as 1 | 2 | 3 }).run(); }}>
        <option value="p">Normal text</option><option value="1">Title</option><option value="2">Heading</option><option value="3">Subheading</option>
      </select>
      <span className="sep" />
      <FontPick value={font} onPick={v => { if (v) c().setFontFamily(v).run(); else c().unsetFontFamily().run(); }} />
      <span className="sep" />
      <B text="−" label="Smaller text" run={() => step(-1)} />
      <SizePick value={size} onPick={setSize} auto={String(normal)} />
      <B text="+" label="Larger text" run={() => step(1)} />
      <span className="sep" />
      <B n="bold" label={`Bold (${key('B')})`} on={look?.bold ?? editor.isActive('bold')} run={() => toggleBoldLook(editor, doc)} />
      <B n="italic" label={`Italic (${key('I')})`} on={look?.italic ?? editor.isActive('italic')} run={() => toggleItalicLook(editor, doc)} />
      <B n="underline" label={`Underline (${key('U')})`} on={editor.isActive('underline')} run={() => c().toggleUnderline().run()} />
      <B n="strike" label="Strikethrough" on={editor.isActive('strike')} run={() => c().toggleStrike().run()} />
      <ColourPick icon="color" label="Text colour" value={ts.color ?? null} onPick={v => { if (v) c().setColor(v).run(); else c().unsetColor().run(); }} />
      <ColourPick icon="marker" label="Highlight" value={ts.backgroundColor ?? null} colours={SOFT_COLOURS} none="No highlight" onPick={v => { if (v) c().setBackgroundColor(v).run(); else c().unsetBackgroundColor().run(); }} />
      <span className="sep" />
      <B n="link" label={editor.isActive('link') ? 'Remove link' : 'Link'} on={editor.isActive('link')} run={() => void setLink(editor)} />
      <span className="sep" />
      <B n="alignl" label="Align left" on={align === 'left'} run={() => c().unsetTextAlign().run()} />
      <B n="alignc" label="Centre" on={align === 'center'} run={() => c().setTextAlign('center').run()} />
      <B n="alignr" label="Align right" on={align === 'right'} run={() => c().setTextAlign('right').run()} />
      <B n="alignj" label="Justify" on={align === 'justify'} run={() => c().setTextAlign('justify').run()} />
      <Pop icon="spacing" label="Line spacing">{close => <div className="col">{[['', 'Normal'], ...SPACINGS.map(v => [v, v])].map(([v, name]) => <button key={v} type="button" className={`mi${spacing === v ? ' on' : ''}`} onMouseDown={e => e.preventDefault()} onClick={() => { setSpacing(editor, v!); close(); }}>{name}</button>)}</div>}</Pop>
      <span className="sep" />
      <B n="ul" label="Bulleted list" on={editor.isActive('bulletList') && !inChecklist(editor)} run={() => toBullets(editor)} />
      <B n="ol" label="Numbered list" on={editor.isActive('orderedList')} run={() => c().toggleOrderedList().run()} />
      <B n="check" label={`Checklist (${key('9', true)})`} on={inChecklist(editor)} run={() => toggleChecklist(editor)} />
      <span className="sep" />
      <Pop icon="table" label="Insert a table" width={196}>{close => <TablePicker onPick={(rows, cols) => { insertTable(editor, rows, cols, doc); close(); }} />}</Pop>
      <B n="image" label="Insert a picture from this computer" run={() => pickImage(f => { void insertImages(editor, [f]); })} />
      <B n="comment" label="Comment on the selection" disabled={editor.state.selection.empty} run={() => onComment?.()} />
      {editor.isActive('table') && <ColourPick icon="fill" label="Cell background" value={(editor.getAttributes('tableCell').backgroundColor ?? editor.getAttributes('tableHeader').backgroundColor ?? null) as string | null} colours={SOFT_COLOURS} none="No fill" onPick={v => { c().setCellAttribute('backgroundColor', v).run(); }} />}
      {/* The last group folds into a "More" button when the toolbar is too narrow to show it. */}
      <span className="xtra">{rest}</span>
      <span className="xmore"><Pop icon="more" label="More formatting" width={212}>{() => <div className="row" style={{ gap: 2, flexWrap: 'wrap' }}>{rest}</div>}</Pop></span>
    </div>
  );
}

/** Ids of the top-level blocks touched by the current selection. Empty when nothing is selected. */
export function selectedBlocks(editor: Editor): string[] {
  const { from, to, empty } = editor.state.selection;
  if (empty) return [];
  const ids: string[] = [];
  editor.state.doc.forEach((node, offset) => { if (offset < to && offset + node.nodeSize > from && node.attrs.id) ids.push(node.attrs.id as string); });
  return ids;
}

/** The selected words, when the selection sits inside one block and is only part of it. Empty otherwise. */
export function selectedPhrase(editor: Editor): string {
  const { from, to, empty, $from, $to } = editor.state.selection;
  if (empty || !$from.sameParent($to)) return '';
  const text = editor.state.doc.textBetween(from, to, ' ');
  return text.trim() && text.length < $from.parent.textContent.length ? text : '';
}

export function headings(editor: Editor): { id: string; level: number; text: string }[] {
  const out: { id: string; level: number; text: string }[] = [];
  editor.state.doc.forEach(node => { if (node.type.name === 'heading' && node.textContent.trim()) out.push({ id: node.attrs.id as string, level: node.attrs.level as number, text: node.textContent }); });
  return out;
}
