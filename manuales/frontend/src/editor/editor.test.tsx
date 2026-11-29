import type { JSONContent } from '@tiptap/core';
import { Editor as CoreEditor } from '@tiptap/core';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { buildExtensions } from './extensions';
import { SYSTEM_FONTS, customFontOptions } from './fonts';
import Toolbar from './Toolbar';

const IMG = '11111111-1111-4111-8111-111111111111';
const resolve = (id: string) => `/img/${id}`;

function Harness({ content, onReady, onImage = () => undefined }: { content: JSONContent; onReady: (e: Editor) => void; onImage?: (f: File) => void }) {
  const editor = useEditor({ extensions: buildExtensions({ resolveImageSrc: resolve, editable: true }), content });
  useEffect(() => {
    if (editor) onReady(editor);
  }, [editor, onReady]);
  if (!editor) return null;
  return (
    <>
      <Toolbar editor={editor} fonts={[...SYSTEM_FONTS, ...customFontOptions([{ family: 'Mi Fuente' }])]} onInsertImage={onImage} />
      <EditorContent editor={editor} />
    </>
  );
}

const hello: JSONContent = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hola mundo' }] }] };

async function mount(content: JSONContent = hello, onImage?: (f: File) => void) {
  let editor!: Editor;
  render(<Harness content={content} onImage={onImage} onReady={(e) => (editor = e)} />);
  await waitFor(() => expect(editor).toBeDefined());
  act(() => {
    editor.commands.selectAll();
  });
  return editor;
}

const firstMarks = (e: Editor) => e.getJSON().content?.[0]?.content?.[0]?.marks ?? [];

describe('Toolbar actions', () => {
  it('bold / italic / underline toggle marks on the selection', async () => {
    const editor = await mount();
    fireEvent.click(screen.getByRole('button', { name: /Negrita/ }));
    fireEvent.click(screen.getByRole('button', { name: /Cursiva/ }));
    fireEvent.click(screen.getByRole('button', { name: /Subrayado/ }));
    expect(firstMarks(editor).map((m) => m.type).sort()).toEqual(['bold', 'italic', 'underline']);
    await waitFor(() => expect(screen.getByRole('button', { name: /Negrita/ })).toHaveAttribute('aria-pressed', 'true'));
  });

  it('applies any typed font size (default unit pt) and rejects nonsense', async () => {
    const editor = await mount();
    const input = screen.getByLabelText('Tamaño de fuente (pt)');
    await userEvent.clear(input);
    await userEvent.type(input, '13,5{Enter}');
    expect(firstMarks(editor)).toEqual([{ type: 'textStyle', attrs: expect.objectContaining({ fontSize: '13.5pt' }) }]);

    act(() => {
      editor.commands.selectAll();
    });
    await userEvent.clear(input);
    await userEvent.type(input, 'grande{Enter}');
    expect(input).toHaveClass('tb-size__input--invalid');
    expect(firstMarks(editor)[0].attrs?.fontSize).toBe('13.5pt');
  });

  it('A+ steps to the next preset', async () => {
    const editor = await mount();
    fireEvent.click(screen.getByRole('button', { name: 'Aumentar tamaño' }));
    expect(firstMarks(editor)[0].attrs?.fontSize).toBe('14pt');
  });

  it('sets a font family per selection, including uploaded fonts', async () => {
    const editor = await mount();
    act(() => {
      editor.commands.setTextSelection({ from: 1, to: 5 });
    });
    fireEvent.change(screen.getByLabelText('Fuente'), { target: { value: '"Mi Fuente", sans-serif' } });
    const para = editor.getJSON().content![0].content!;
    expect(para[0]).toMatchObject({ text: 'Hola', marks: [{ type: 'textStyle', attrs: { fontFamily: '"Mi Fuente", sans-serif' } }] });
    expect(para[1]).toMatchObject({ text: ' mundo' });
    expect(para[1].marks).toBeUndefined();
    expect(editor.getHTML()).toContain('style="font-family: &quot;Mi Fuente&quot;, sans-serif');
  });

  it('headings via the paragraph style select', async () => {
    const editor = await mount();
    fireEvent.change(screen.getByLabelText('Estilo de párrafo'), { target: { value: 'h2' } });
    expect(editor.getJSON().content![0]).toMatchObject({ type: 'heading', attrs: { level: 2 } });
  });

  it('hands the chosen image file to onInsertImage', async () => {
    const onImage = vi.fn();
    await mount(hello, onImage);
    const file = new File([new Uint8Array([1])], 'a.png', { type: 'image/png' });
    await userEvent.upload(screen.getByTestId('image-input'), file);
    expect(onImage).toHaveBeenCalledWith(file);
  });
});

describe('schema safety', () => {
  const headless = (content: JSONContent | string) =>
    new CoreEditor({ extensions: buildExtensions({ resolveImageSrc: resolve, editable: false }), content });

  it('renders image nodes from imageId through the resolver', () => {
    const e = headless({ type: 'doc', content: [{ type: 'image', attrs: { imageId: IMG, alt: 'x' } }] });
    expect(e.getHTML()).toContain(`src="/img/${IMG}"`);
    expect(e.getHTML()).toContain(`data-image-id="${IMG}"`);
    e.destroy();
  });

  it('drops pasted external <img> and scripts, and strips unsafe inline styles', () => {
    const e = headless(
      '<p><img src="https://evil.example/t.png"><script>alert(1)</script>' +
        '<span style="font-size: 12pt; background: url(https://evil.example)">a</span>' +
        '<span style="font-family: x; color: red">b</span></p>',
    );
    const html = e.getHTML();
    expect(html).not.toContain('evil.example');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img');
    expect(html).toContain('font-size: 12pt');
    expect(html).not.toContain('color: red');
    e.destroy();
  });

  it('ignores malicious attribute values coming from stored JSON', () => {
    const e = headless({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'x',
              marks: [{ type: 'textStyle', attrs: { fontSize: '1pt;position:fixed', fontFamily: 'a;b:c', color: 'url(x)' } }],
            },
          ],
        },
        { type: 'image', attrs: { imageId: 'javascript:alert(1)' } },
      ],
    });
    const html = e.getHTML();
    expect(html).not.toContain('position');
    expect(html).not.toContain('javascript');
    expect(html).not.toMatch(/style="/);
    e.destroy();
  });
});
