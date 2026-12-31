// The smallest pieces every doc block is made of: stored elements, runs of text and their ids.
import * as Y from 'yjs';
import { newId } from '@telloffice/kernel';
import { parseInline, deltaToMarkdown, deltaToPlain, type DeltaOp } from './inline.ts';
import { acceptedDelta } from './suggest.ts';

export const blockId = () => newId('b', 8);

export function textNode(src: string, plain = false): Y.XmlText {
  const t = new Y.XmlText();
  let at = 0;
  for (const seg of plain ? [{ text: src, marks: {} }] : parseInline(src)) { t.insert(at, seg.text, seg.marks); at += seg.text.length; }
  return t;
}
export function el(name: string, attrs: Record<string, unknown>, children: (Y.XmlElement | Y.XmlText)[]): Y.XmlElement {
  const e = new Y.XmlElement(name);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, v as string);
  if (children.length) e.insert(0, children);
  return e;
}
export const para = (text: string) => el('paragraph', { id: blockId() }, text ? [textNode(text)] : []);

/** The element children of a node, in order. */
export const kids = (node: Y.XmlElement | Y.XmlFragment): Y.XmlElement[] => node.toArray().filter((c): c is Y.XmlElement => c instanceof Y.XmlElement);
/** Every run of text under a node, in reading order. */
export function texts(node: Y.XmlElement | Y.XmlFragment, out: Y.XmlText[] = []): Y.XmlText[] {
  for (const c of node.toArray()) { if (c instanceof Y.XmlText) out.push(c); else if (c instanceof Y.XmlElement) texts(c, out); }
  return out;
}
export const md = (t: Y.XmlText) => deltaToMarkdown(t.toDelta() as DeltaOp[]);
export const plain = (t: Y.XmlText) => deltaToPlain(t.toDelta() as DeltaOp[]);
export const acceptedMd = (t: Y.XmlText) => deltaToMarkdown(acceptedDelta(t.toDelta() as DeltaOp[]));
export const acceptedPlain = (t: Y.XmlText) => deltaToPlain(acceptedDelta(t.toDelta() as DeltaOp[]));
/** A copy of an element under another node name, as Yjs cannot rename one in place. */
export function retyped(node: Y.XmlElement, name: string): Y.XmlElement {
  const copy = new Y.XmlElement(name);
  for (const [k, v] of Object.entries(node.getAttributes())) if (v !== undefined && v !== null) copy.setAttribute(k, v as string);
  const inner = node.toArray().map(c => (c as Y.XmlElement | Y.XmlText).clone());
  if (inner.length) copy.insert(0, inner as (Y.XmlElement | Y.XmlText)[]);
  return copy;
}
