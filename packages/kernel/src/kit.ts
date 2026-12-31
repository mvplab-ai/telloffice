// The contract every format plugs into. A format supplies its data shape, its agent tools, a text listing
// for the model, a small picture of itself, and its templates. The server treats every format the same way.
import * as Y from 'yjs';
import type { z } from 'zod';
import type { Format } from './index.ts';

export interface ToolResult { ok: boolean; message: string; changed: string[] }
/** One small thing the agent can do. It names parts by stable id and reports exactly what it changed. */
export interface FormatTool<I = any> { name: string; label: string; description: string; schema: z.ZodType<I>; run(doc: Y.Doc, input: I): ToolResult }
/** What a person had selected when they gave an instruction. `blockIds` are part ids in the format's own terms. */
export interface Scope { label: string; blockIds: string[]; text?: string | null }
/** A ready-made starting point, written as the same tool calls the agent would make. */
export interface Template { id: string; format: Format; name: string; description: string; category: string; steps: { tool: string; input: unknown }[] }
/** A top-level shared type of the live document. Listed so undo and restore know what a format owns. */
export interface Root { name: string; kind: 'xml' | 'map' | 'array' }

/** What a converter may ask of the server: pictures are kept in the data folder, not inside the document. */
export interface FileContext {
  /** The bytes of a stored picture, by the url the document holds for it (`/api/assets/<id>`). Null when it is gone. */
  asset(url: string): Promise<{ bytes: Uint8Array; mime: string } | null>;
  /** Store a picture and get back the url to put in the document. */
  saveAsset(bytes: Uint8Array, mime: string): Promise<string>;
}
/** One way to download a tab as a file for another program, such as .docx or .xlsx. */
/** `part` names the piece to make the file from, when a file type holds only one: a sheet of a workbook for CSV. */
export interface FileExport { ext: string; label: string; mime: string; make(doc: Y.Doc, ctx: FileContext, part?: string): Promise<Uint8Array> | Uint8Array }
/** One kind of file that can be opened as a new tab of this format. `read` fills an empty document. */
export interface FileImport { ext: string; label: string; read(bytes: Uint8Array, doc: Y.Doc, ctx: FileContext): Promise<void | { skipped?: number }> | void | { skipped?: number } }

export interface FormatKit {
  format: Format;
  roots: Root[];
  tools: FormatTool[];
  /** The system prompt for the agent when it works in this format. */
  system: string;
  /** The tab as the model reads it: compact text with the ids the tools take. */
  outline(doc: Y.Doc): string;
  /** Starting content for a new, blank tab. */
  init?(doc: Y.Doc): void;
  /** Runs before each agent run, inside a transaction: repair anything the tools rely on, such as missing ids. */
  prepare?(doc: Y.Doc): void;
  /** Prompt lines that hold the agent to a selection. */
  scopeNote?(scope: Scope): string;
  /** Short plain text, for file cards and search. */
  preview(doc: Y.Doc): string;
  /** Small JSON for a miniature picture of the tab. The browser's thumbnail for this format draws it. */
  thumb(doc: Y.Doc): unknown;
  templates: Template[];
  /** Files this format can be downloaded as. Served at /api/tabs/<tab>/export/<ext>. */
  exports?: FileExport[];
  /** Files this format can be opened from. Taken at POST /api/import. */
  imports?: FileImport[];
}

export const fail = (message: string): ToolResult => ({ ok: false, message, changed: [] });

/** Check a tool's input, run it as one transaction tagged with `origin`, and turn any failure into a message the model can act on. */
export function applyTool(tools: FormatTool[], doc: Y.Doc, name: string, input: unknown, origin: unknown): ToolResult {
  const tool = tools.find(t => t.name === name);
  if (!tool) return fail(`There is no tool called "${name}".`);
  const parsed = tool.schema.safeParse(input);
  if (!parsed.success) return fail(`The input for ${name} is not valid: ${parsed.error.issues.map(i => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ')}`);
  let result: ToolResult = fail('The tool did not run.');
  try { doc.transact(() => { result = tool.run(doc, parsed.data); }, origin); }
  catch (e) { return fail(`${name} failed: ${e instanceof Error ? e.message : String(e)}`); }
  return result;
}

/** A new document holding a template. Throws if any step fails, so a broken template is caught by its test. */
export function fromTemplate(kit: FormatKit, template: Template): Y.Doc {
  const doc = new Y.Doc();
  for (const [i, step] of template.steps.entries()) {
    const r = applyTool(kit.tools, doc, step.tool, step.input, 'telloffice-template');
    if (!r.ok) throw new Error(`Template "${template.name}", step ${i + 1} (${step.tool}): ${r.message}`);
  }
  return doc;
}
/** A new blank document for a format. */
export function blank(kit: FormatKit): Y.Doc {
  const doc = new Y.Doc();
  if (kit.init) doc.transact(() => kit.init!(doc), 'telloffice-system');
  return doc;
}

export function rootTypes(doc: Y.Doc, roots: Root[]): Y.AbstractType<any>[] {
  return roots.map(r => (r.kind === 'xml' ? doc.getXmlFragment(r.name) : r.kind === 'map' ? doc.getMap(r.name) : doc.getArray(r.name)));
}
const copy = (v: unknown) => (v instanceof Y.AbstractType ? v.clone() : v);
/** Make `live` hold what `old` holds, for the roots a format owns. Call inside a transaction. */
export function restoreRoots(live: Y.Doc, old: Y.Doc, roots: Root[]) {
  for (const r of roots) {
    if (r.kind === 'xml') { const to = live.getXmlFragment(r.name); to.delete(0, to.length); to.insert(0, old.getXmlFragment(r.name).toArray().map(n => n.clone() as Y.XmlElement | Y.XmlText)); }
    else if (r.kind === 'array') { const to = live.getArray(r.name); to.delete(0, to.length); to.insert(0, old.getArray(r.name).toArray().map(copy)); }
    else { const to = live.getMap(r.name), from = old.getMap(r.name); for (const k of [...to.keys()]) to.delete(k); for (const [k, v] of from.entries()) to.set(k, copy(v)); }
  }
}
