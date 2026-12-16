// Typing in a text box of a slide. The box stores light Markdown; while a person types, a small rich-text editor shows
// the same text with its bold, italic and lists as they look, and writes the Markdown back.
import { useEffect, useImperativeHandle, useRef, type CSSProperties, type Ref } from 'react';
import { EditorContent, useEditor, type JSONContent } from '@tiptap/react';
import { fromDoc, toDoc } from './markdown.ts';
import StarterKit from '@tiptap/starter-kit';

export interface TextEditHandle { toggle(mark: 'bold' | 'italic'): void; list(kind: 'bullet' | 'number'): void; is(name: 'bold' | 'italic' | 'bullet' | 'number'): boolean }

export function TextEdit({ text, style, onChange, onDone, handle, onState }: { text: string; style: CSSProperties; onChange(text: string): void; onDone(): void; handle: Ref<TextEditHandle>; onState(): void }) {
  const timer = useRef(0), last = useRef(text), typed = useRef(text), change = useRef(onChange), done = useRef(onDone);
  change.current = onChange; done.current = onDone;
  const flush = (now: string) => { clearTimeout(timer.current); if (now !== last.current) { last.current = now; change.current(now); } };
  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: false, blockquote: false, codeBlock: false, horizontalRule: false, strike: false, underline: false, hardBreak: false, dropcursor: false, gapcursor: false, trailingNode: false, link: { openOnClick: false, autolink: true } })],
    content: toDoc(text),
    autofocus: 'end',
    editorProps: { attributes: { 'aria-label': 'Text of this part', spellcheck: 'true' }, handleKeyDown: (view, e) => { if (e.key === 'Escape') { e.preventDefault(); flush(fromDoc(view.state.doc.toJSON() as JSONContent)); done.current(); return true; } return false; } },
    // What the person types is written a moment later, so that other people see it and a slip of the connection loses little.
    onUpdate: ({ editor: ed }) => { typed.current = fromDoc(ed.getJSON()); clearTimeout(timer.current); timer.current = window.setTimeout(() => flush(typed.current), 350); onState(); },
    onSelectionUpdate: () => onState(),
    onBlur: () => { flush(typed.current); done.current(); },
  });
  // The cursor is in the box as soon as it shows, so that the first letters a person types are not lost.
  useEffect(() => { editor?.commands.focus('end'); }, [editor]);
  // When the box goes away with words not yet written (the person opened another slide), they are written now.
  useEffect(() => () => flush(typed.current), []); // eslint-disable-line react-hooks/exhaustive-deps
  useImperativeHandle(handle, () => ({
    toggle: mark => { if (mark === 'bold') editor?.chain().focus().toggleBold().run(); else editor?.chain().focus().toggleItalic().run(); },
    list: kind => { if (kind === 'bullet') editor?.chain().focus().toggleBulletList().run(); else editor?.chain().focus().toggleOrderedList().run(); },
    is: name => !!editor?.isActive(name === 'bullet' ? 'bulletList' : name === 'number' ? 'orderedList' : name),
  }), [editor]);
  return <div className="sl-edit sl-text" style={style} onPointerDown={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}><EditorContent editor={editor} style={{ width: '100%' }} /></div>;
}
