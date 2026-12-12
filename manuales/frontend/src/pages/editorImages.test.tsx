import type { Editor } from '@tiptap/core';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/keycloak', () => ({ default: { token: 'jwt', updateToken: vi.fn() } }));
vi.mock('../services/api', async (orig) => {
  const real = await orig<typeof import('../services/api')>();
  return {
    ...real,
    getManual: vi.fn(),
    listFonts: vi.fn(),
    getChecks: vi.fn(),
    saveManual: vi.fn(),
    imageSrc: (id: string) => `/img/${id}`,
  };
});

import * as api from '../services/api';
import type { Manual } from '../types';
import EditorPage from './EditorPage';

const OLD = '11111111-1111-4111-8111-111111111111';
const NEW = '22222222-2222-4222-8222-222222222222';
const T1 = '2026-12-01T10:00:00.000Z';
const T2 = '2026-12-01T10:00:05.000Z';
const T3 = '2026-12-01T10:00:09.000Z';

const manual: Manual = {
  id: 'm1',
  title: 'Guía',
  kind: 'manual',
  content: {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Hola' }] },
      { type: 'image', attrs: { imageId: OLD, alt: 'foto', width: 320 } },
    ],
  },
  created_at: T1,
  updated_at: T1,
};

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const rect = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) } as DOMRect;
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => rect;

const editorEl = () => document.querySelector('.ProseMirror') as (HTMLElement & { editor?: Editor }) | null;
const imageIdsIn = (json: unknown) => JSON.stringify(json).match(/[0-9a-f]{8}-[0-9a-f-]{27}/g) ?? [];
const domImageIds = () => [...document.querySelectorAll('.ProseMirror img')].map((i) => i.getAttribute('data-image-id'));

async function open() {
  vi.mocked(api.getManual).mockResolvedValue(manual);
  render(
    <MemoryRouter initialEntries={['/m/m1']}>
      <Routes>
        <Route path="/m/:id" element={<EditorPage canWrite />} />
      </Routes>
    </MemoryRouter>,
  );
  await waitFor(() => expect(editorEl()?.editor).toBeTruthy());
  return editorEl()!.editor!;
}

const type = (editor: Editor, text: string) => act(() => void editor.commands.insertContentAt(1, text));
const saveNow = () => fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.mocked(api.listFonts).mockResolvedValue([]);
});
afterEach(() => vi.useRealTimers());

describe('editor: images copied by the server on save', () => {
  it('points the document at the copies and does not save again', async () => {
    vi.mocked(api.saveManual).mockResolvedValueOnce({ id: 'm1', title: 'Guía', updated_at: T2, imageIdMap: { [OLD]: NEW } });
    const editor = await open();
    await type(editor, 'x');
    saveNow();

    await waitFor(() => expect(domImageIds()).toEqual([NEW]));
    const sent = vi.mocked(api.saveManual).mock.calls[0][1];
    expect(imageIdsIn(sent.content)).toEqual([OLD]);
    expect(sent.baseUpdatedAt).toBe(T1);
    // The other attrs are kept, and undo does not bring the old id back.
    expect(editor.getJSON().content![1].attrs).toMatchObject({ imageId: NEW, alt: 'foto', width: 320 });

    await act(async () => void vi.advanceTimersByTime(5000));
    expect(api.saveManual).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Guardado')).toBeInTheDocument();
    act(() => void editor.commands.undo());
    expect(imageIdsIn(editor.getJSON())).toEqual([NEW]);
  });

  it('with edits made during the save, the next save carries the new ids and the new base', async () => {
    const first = deferred<{ id: string; title: string; updated_at: string; imageIdMap: Record<string, string> }>();
    vi.mocked(api.saveManual)
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ id: 'm1', title: 'Guía', updated_at: T3, imageIdMap: {} });
    const editor = await open();
    await type(editor, 'x');
    saveNow();
    await waitFor(() => expect(api.saveManual).toHaveBeenCalledTimes(1));
    await type(editor, 'y'); // newer edit while the first save is in flight
    await act(async () => first.resolve({ id: 'm1', title: 'Guía', updated_at: T2, imageIdMap: { [OLD]: NEW } }));
    await waitFor(() => expect(domImageIds()).toEqual([NEW]));

    saveNow();
    await waitFor(() => expect(api.saveManual).toHaveBeenCalledTimes(2));
    const second = vi.mocked(api.saveManual).mock.calls[1][1];
    expect(imageIdsIn(second.content)).toEqual([NEW]);
    expect(second.baseUpdatedAt).toBe(T2);
    expect(JSON.stringify(second.content)).toContain('yxHola');

    await act(async () => void vi.advanceTimersByTime(5000));
    expect(api.saveManual).toHaveBeenCalledTimes(2);
  });

  it('a save without a map leaves the document alone', async () => {
    vi.mocked(api.saveManual).mockResolvedValueOnce({ id: 'm1', title: 'Guía', updated_at: T2, imageIdMap: {} });
    const editor = await open();
    await type(editor, 'x');
    saveNow();
    await waitFor(() => expect(screen.getByText('Guardado')).toBeInTheDocument());
    expect(domImageIds()).toEqual([OLD]);
    await act(async () => void vi.advanceTimersByTime(5000));
    expect(api.saveManual).toHaveBeenCalledTimes(1);
  });
});
