import type { JSONContent } from '@tiptap/core';
import { Editor as CoreEditor } from '@tiptap/core';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { buildExtensions } from './extensions';
import { SYSTEM_FONTS } from './fonts';
import { applyLink } from './linkCommands';
import { MAX_HREF_LENGTH, isAllowedHref, normalizeUserHref, toSafeHref } from './links';
import Toolbar from './Toolbar';

// jsdom has no layout: ProseMirror's scroll-into-view after focus() measures text ranges.
const emptyRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) }) as DOMRect;
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= emptyRect;

// Same vectors as backend/src/domain/links.test.ts (built from char codes so invisible ones are explicit).
const ch = (code: number) => String.fromCharCode(code);
const TAB = ch(9);
const LF = ch(10);
const NUL = ch(0);
const BACKSLASH = ch(92);
const ZWSP = ch(0x200b);
const NBSP = ch(0xa0);
const RLO = ch(0x202e);
const BOM = ch(0xfeff);

const GOOD = [
  'https://example.com',
  'http://example.com/a/b?c=d&e=f#g',
  'HTTPS://EXAMPLE.COM/Path',
  'mailto:ana@example.com',
  'mailto:ana@example.com?subject=Hola%20mundo',
  'tel:+34600111222',
];
const BAD = [
  'javascript:alert(1)',
  'JaVaScRiPt:alert(1)',
  ' javascript:alert(1)',
  `java${TAB}script:alert(1)`,
  `java${LF}script:alert(1)`,
  `java${NUL}script:alert(1)`,
  `${ZWSP}javascript:alert(1)`,
  `${BOM}https://example.com`,
  `https://exa${NBSP}mple.com`,
  `https://example.com${RLO}moc.live`,
  'data:text/html,<script>alert(1)</script>',
  'vbscript:msgbox(1)',
  'file:///etc/passwd',
  '//evil.com',
  `https:${BACKSLASH}${BACKSLASH}evil.com`,
  `https:/${BACKSLASH}evil.com`,
  'https:evil.com',
  'http://',
  '/relative',
  'tel:javascript:alert(1)',
  `https://e.com/${'a'.repeat(MAX_HREF_LENGTH)}`,
];

describe('link URL validation (frontend copy)', () => {
  it.each(GOOD)('accepts %s', (h) => expect(isAllowedHref(h)).toBe(true));
  it.each(BAD.map((h) => [JSON.stringify(h), h]))('rejects %s', (_l, h) => {
    expect(isAllowedHref(h)).toBe(false);
    expect(toSafeHref(h)).toBeNull();
  });
  it('adds the missing scheme for autolinked text but never rescues a bad scheme', () => {
    expect(toSafeHref('example.com/x')).toBe('https://example.com/x');
    expect(toSafeHref('ana@example.com')).toBe('mailto:ana@example.com');
    expect(toSafeHref('javascript:alert(1)')).toBeNull();
    expect(toSafeHref('/x')).toBeNull();
  });
  it('normalizes what the user types in the link box', () => {
    expect(normalizeUserHref('  www.example.com  ')).toBe('https://www.example.com');
    expect(normalizeUserHref('https://example.com')).toBe('https://example.com');
    expect(normalizeUserHref('ana@example.com')).toBe('mailto:ana@example.com');
    expect(normalizeUserHref('tel:600111222')).toBe('tel:600111222');
    expect(normalizeUserHref('hola')).toBeNull();
    expect(normalizeUserHref('')).toBeNull();
    expect(normalizeUserHref('javascript:alert(1)')).toBeNull();
  });
});

function core(content: JSONContent) {
  return new CoreEditor({ extensions: buildExtensions({ resolveImageSrc: () => '', editable: true }), content });
}
function links(e: CoreEditor) {
  const out: Record<string, unknown>[] = [];
  e.state.doc.descendants((n) => {
    for (const m of n.marks) if (m.type.name === 'link') out.push(m.attrs);
  });
  return out;
}

describe('link extension', () => {
  it('drops links with unsafe hrefs from pasted HTML and pins rel/target on safe ones', () => {
    const e = core({ type: 'doc', content: [{ type: 'paragraph' }] });
    e.commands.setContent(
      '<p><a href="javascript:alert(1)">mal</a> <a href="https://example.com" rel="opener" target="_self" class="x" title="t">bien</a> <a href="data:text/html,x">dato</a></p>',
    );
    expect(links(e)).toEqual([
      { href: 'https://example.com', target: '_blank', rel: 'noopener noreferrer nofollow', class: null, title: null },
    ]);
    expect(e.getText()).toContain('mal');
    e.destroy();
  });

  it('autolinks a typed URL (with https) once the word is finished, but not a javascript: one', () => {
    const e = core({ type: 'doc', content: [{ type: 'paragraph' }] });
    for (const word of ['ver ', 'example.com', ' ', 'javascript:alert(1)', ' ']) {
      e.view.dispatch(e.state.tr.insertText(word));
    }
    expect(links(e).map((l) => l.href)).toEqual(['https://example.com']);
    e.destroy();
  });

  it('setLink refuses a javascript: href', () => {
    const e = core({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hola' }] }] });
    e.commands.selectAll();
    expect(e.commands.setLink({ href: 'javascript:alert(1)' })).toBe(false);
    expect(links(e)).toHaveLength(0);
    e.destroy();
  });

  it('never renders an unsafe stored href into the DOM', () => {
    const e = core({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }] }],
    });
    expect(e.getHTML()).not.toMatch(/javascript/i);
    e.destroy();
  });

  it('applyLink: no selection inserts the URL as link text; an invalid URL changes nothing', () => {
    const e = core({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'manual ' }] }] });
    e.commands.focus('end');
    expect(applyLink(e, 'example.org')).toBe(true);
    const para = e.getJSON().content![0].content!;
    expect(para[1]).toMatchObject({ text: 'example.org', marks: [{ type: 'link', attrs: { href: 'https://example.org' } }] });
    const before = JSON.stringify(e.getJSON());
    e.commands.selectAll();
    expect(applyLink(e, 'nope')).toBe(false);
    expect(JSON.stringify(e.getJSON())).toBe(before);
    e.destroy();
  });
});

function Harness({ content, onReady }: { content: JSONContent; onReady: (e: Editor) => void }) {
  const editor = useEditor({ extensions: buildExtensions({ resolveImageSrc: () => '', editable: true }), content });
  useEffect(() => {
    if (editor) onReady(editor);
  }, [editor, onReady]);
  if (!editor) return null;
  return (
    <>
      <Toolbar editor={editor} fonts={SYSTEM_FONTS} onInsertImage={() => undefined} />
      <EditorContent editor={editor} />
    </>
  );
}

async function mount(content: JSONContent) {
  let editor!: Editor;
  render(<Harness content={content} onReady={(e) => (editor = e)} />);
  await waitFor(() => expect(editor).toBeDefined());
  return editor;
}
const doc = (text: string, marks?: JSONContent['marks']): JSONContent => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text, ...(marks ? { marks } : {}) }] }],
});
const firstText = (e: Editor) => e.getJSON().content![0].content![0];

describe('toolbar link button', () => {
  it('turns the selection into a link, opens it from the bubble and removes it', async () => {
    const editor = await mount(doc('Fabricante'));
    act(() => {
      editor.commands.selectAll();
    });
    fireEvent.click(screen.getByRole('button', { name: /Enlace/ }));
    await userEvent.type(screen.getByLabelText('URL del enlace'), 'https://example.com{Enter}');
    expect(firstText(editor)).toMatchObject({
      text: 'Fabricante',
      marks: [{ type: 'link', attrs: { href: 'https://example.com', target: '_blank' } }],
    });
    expect(screen.queryByLabelText('URL del enlace')).toBeNull();

    // Cursor on the link: the bubble offers Abrir / Editar / Quitar instead of navigating.
    act(() => {
      editor.commands.setTextSelection(3);
    });
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir' }));
    expect(open).toHaveBeenCalledWith('https://example.com', '_blank', 'noopener,noreferrer');
    open.mockRestore();
    fireEvent.click(screen.getByRole('button', { name: 'Quitar' }));
    expect(firstText(editor).marks).toBeUndefined();
  });

  it('shows an error and changes nothing for a javascript: URL', async () => {
    const editor = await mount(doc('Hola'));
    act(() => {
      editor.commands.selectAll();
    });
    fireEvent.click(screen.getByRole('button', { name: /Enlace/ }));
    await userEvent.type(screen.getByLabelText('URL del enlace'), 'javascript:alert(1){Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent(/no válido/);
    expect(firstText(editor).marks).toBeUndefined();
  });

  it('Ctrl+K opens the box prefilled on an existing link, and "Quitar enlace" removes it', async () => {
    const editor = await mount(doc('web', [{ type: 'link', attrs: { href: 'https://example.com/a' } }]));
    act(() => {
      editor.commands.setTextSelection(2);
    });
    fireEvent.keyDown(editor.view.dom, { key: 'k', ctrlKey: true });
    const input = (await screen.findByLabelText('URL del enlace')) as HTMLInputElement;
    expect(input.value).toBe('https://example.com/a');
    fireEvent.click(screen.getByRole('button', { name: 'Quitar enlace' }));
    expect(firstText(editor).marks).toBeUndefined();
  });
});
