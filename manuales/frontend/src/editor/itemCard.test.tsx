import type { JSONContent } from '@tiptap/core';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Fragment, Slice } from '@tiptap/pm/model';
import { useEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { ManualKind } from '../types';
import { buildExtensions } from './extensions';
import { SYSTEM_FONTS } from './fonts';
import { createItemController, isItemId, splitSegments } from './itemCard';
import Toolbar from './Toolbar';

const A = 'aaaaaaaa-1111-4111-8111-111111111111';
const B = 'bbbbbbbb-2222-4222-9222-222222222222';

const para = (text: string): JSONContent => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const card = (itemId: string, text: string): JSONContent => ({ type: 'itemCard', attrs: { itemId }, content: [para(text)] });

function Harness(props: {
  content: JSONContent;
  kind?: ManualKind;
  controller?: ReturnType<typeof createItemController>;
  onReady: (e: Editor) => void;
}) {
  const editor = useEditor({
    extensions: buildExtensions({ resolveImageSrc: (id) => `/img/${id}`, editable: true, items: props.controller }),
    content: props.content,
  });
  useEffect(() => {
    if (editor) props.onReady(editor);
  }, [editor, props]);
  if (!editor) return null;
  return (
    <>
      <Toolbar editor={editor} fonts={SYSTEM_FONTS} onInsertImage={() => undefined} itemKind={props.kind} />
      <EditorContent editor={editor} />
    </>
  );
}

async function mount(content: JSONContent, kind: ManualKind = 'gift_list', controller = createItemController({ kind })) {
  let editor!: Editor;
  render(<Harness content={content} kind={kind} controller={controller} onReady={(e) => (editor = e)} />);
  await waitFor(() => expect(editor).toBeDefined());
  return editor;
}

// jsdom has no layout: ProseMirror's scroll-into-view after focus() measures ranges.
const rect = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) } as DOMRect;
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => rect;

const top = (e: Editor) => e.getJSON().content ?? [];

describe('item card node', () => {
  it('wraps the current block with a fresh UUID v4 and unwraps it again', async () => {
    const editor = await mount({ type: 'doc', content: [para('Bicicleta roja'), para('Otro párrafo')] });
    act(() => {
      editor.commands.setTextSelection(3);
      editor.commands.toggleItemCard();
    });
    const [first, second] = top(editor);
    expect(first.type).toBe('itemCard');
    expect(isItemId(first.attrs?.itemId)).toBe(true);
    expect(first.content).toMatchObject([para('Bicicleta roja')]);
    expect(second).toMatchObject(para('Otro párrafo'));

    act(() => {
      editor.commands.setTextSelection(4);
      editor.commands.toggleItemCard();
    });
    expect(top(editor)[0]).toMatchObject(para('Bicicleta roja'));
  });

  it('wraps every top-level block the selection touches (a list as a whole, never nested)', async () => {
    const list: JSONContent = { type: 'bulletList', content: [{ type: 'listItem', content: [para('uno')] }] };
    const editor = await mount({ type: 'doc', content: [para('Título'), list, para('fuera')] });
    act(() => {
      editor.commands.setTextSelection({ from: 2, to: 12 });
      editor.commands.toggleItemCard();
    });
    const [c, rest] = top(editor);
    expect(c.type).toBe('itemCard');
    expect(c.content?.map((n) => n.type)).toEqual(['paragraph', 'bulletList']);
    expect(rest).toMatchObject(para('fuera'));
  });

  it('the toolbar button follows the kind and is absent for a plain manual', async () => {
    const editor = await mount({ type: 'doc', content: [para('Pasaporte')] }, 'checklist');
    act(() => {
      editor.commands.setTextSelection(2);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Convertir en tarea' }));
    expect(top(editor)[0].type).toBe('itemCard');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Quitar tarjeta de tarea' })).toHaveAttribute('aria-pressed', 'true'));
  });

  it('a plain manual has no item button', async () => {
    await mount({ type: 'doc', content: [para('x')] }, 'manual');
    expect(screen.queryByRole('button', { name: /Convertir en/ })).toBeNull();
  });

  it('gives a duplicated id a new one (first occurrence keeps it) and fills missing ids', async () => {
    const editor = await mount({ type: 'doc', content: [para('x')] });
    act(() => {
      editor.commands.setContent({ type: 'doc', content: [card(A, 'uno'), card(A, 'dos'), { type: 'itemCard', content: [para('tres')] }] });
    });
    const ids = top(editor)
      .filter((n) => n.type === 'itemCard')
      .map((n) => n.attrs?.itemId);
    expect(ids[0]).toBe(A);
    expect(isItemId(ids[1])).toBe(true);
    expect(isItemId(ids[2])).toBe(true);
    expect(new Set(ids).size).toBe(3);
  });

  it('pasting a copy of a card gives the copy a new id; pasting a card that is not in the doc keeps it', async () => {
    const editor = await mount({ type: 'doc', content: [card(A, 'uno')] });
    // jsdom has no ClipboardEvent: run the plugin's transformPasted hook directly on a parsed slice.
    const { schema } = editor.state;
    const slice = new Slice(Fragment.from([schema.nodeFromJSON(card(A, 'copia')), schema.nodeFromJSON(card(B, 'movida'))]), 0, 0);
    const plugin = editor.state.plugins.find((p) => (p as unknown as { key: string }).key.startsWith('itemCardIds'))!;
    const out = plugin.props.transformPasted!.call(plugin, slice, editor.view, false);
    const ids: unknown[] = [];
    out.content.forEach((n) => ids.push(n.attrs.itemId));
    expect(ids[0]).not.toBe(A);
    expect(isItemId(ids[0])).toBe(true);
    expect(ids[1]).toBe(B);
  });

  it('checklist node view: shows the tick state and reports toggles; the label follows the kind', async () => {
    const toggle = vi.fn();
    const controller = createItemController({ kind: 'checklist', checks: { [A]: true } }, toggle);
    const editor = await mount({ type: 'doc', content: [card(A, 'Pasaporte'), card(B, 'Cargador')] }, 'checklist', controller);
    const boxes = () => Array.from(document.querySelectorAll<HTMLInputElement>('.item-card__check'));
    await waitFor(() => expect(boxes()).toHaveLength(2));
    expect(boxes()[0].checked).toBe(true);
    expect(boxes()[0].closest('.item-card')).toHaveClass('item-card--checked');
    expect(boxes()[1].checked).toBe(false);

    fireEvent.click(boxes()[1]);
    expect(toggle).toHaveBeenCalledWith(B, true);
    act(() => controller.setChecks({ [B]: true }));
    expect(boxes()[0].closest('.item-card')).not.toHaveClass('item-card--checked');
    expect(boxes()[1].closest('.item-card')).toHaveClass('item-card--checked');

    act(() => controller.setKind('gift_list'));
    expect(boxes()[0].hidden).toBe(true);
    expect(document.querySelector('.item-card__label')!.textContent).toBe('Regalo');
    // Ticks are never part of the content.
    expect(JSON.stringify(editor.getJSON())).not.toMatch(/checked/);
  });
});

describe('splitSegments', () => {
  it('groups plain blocks and keeps cards apart, in order', () => {
    const segs = splitSegments({ type: 'doc', content: [para('a'), para('b'), card(A, 'c'), para('d')] });
    expect(segs.map((s) => s.kind)).toEqual(['blocks', 'item', 'blocks']);
    expect(segs[0].content).toHaveLength(2);
  });
});
