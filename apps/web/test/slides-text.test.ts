// The text of a slide part goes into the editor and comes back as the same light Markdown.
import { describe, expect, it } from 'vitest';
import { fromDoc, toDoc } from '../src/slides/markdown.ts';

describe('the text of a part in the editor', () => {
  it('comes back as it went in', () => {
    for (const text of [
      'One line',
      'First paragraph\nSecond paragraph',
      '- one\n- two\n- three',
      '- one\n  - inside one\n  - inside two\n- two',
      '1. first\n2. second\n3. third',
      'Intro\n- a point\n- a second point\nAfter the list',
      'Plain **bold** and *italic* and ***both*** with `code` and [a link](https://example.com/a?b=1).',
      '- **Bold** item\n- An item with a [link](mailto:ada@example.com)',
      '1. first\n  - a bullet inside a numbered item\n2. second',
    ]) expect(fromDoc(toDoc(text)), text).toBe(text);
  });
  it('becomes a document with lists inside lists', () => {
    expect(toDoc('- one\n  - inside\n- two')).toEqual({ type: 'doc', content: [{ type: 'bulletList', content: [
      { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one', marks: [] }] }, { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'inside', marks: [] }] }] }] }] },
      { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'two', marks: [] }] }] }] }] });
    expect(toDoc('')).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] });
    expect(toDoc('  - starts one level in').content![0]!.type).toBe('bulletList');
  });
  it('writes what a person typed as light Markdown', () => {
    const t = (text: string, ...marks: string[]) => ({ type: 'text', text, marks: marks.map(type => (type.startsWith('http') ? { type: 'link', attrs: { href: type } } : { type })) });
    expect(fromDoc({ type: 'doc', content: [
      { type: 'paragraph', content: [t('A '), t('bold ', 'bold'), t('word'), t(' and a '), t('site', 'https://example.com'), t('.')] },
      { type: 'paragraph' },
      { type: 'orderedList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [t('first')] }, { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [t('deep')] }, { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [t('deeper')] }] }] }] }] }] }, { type: 'listItem', content: [{ type: 'paragraph', content: [t('second', 'italic')] }] }] },
    ] })).toBe('A **bold** word and a [site](https://example.com).\n1. first\n  - deep\n  - deeper\n2. *second*');
    // A link that is not a web or mail address stays as plain words.
    expect(fromDoc({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }] }] })).toBe('x');
  });
});
