import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/keycloak', () => ({ default: { token: 'jwt', updateToken: vi.fn() } }));
vi.mock('../services/api', async (orig) => {
  const real = await orig<typeof import('../services/api')>();
  return {
    ...real,
    getManual: vi.fn(),
    listFonts: vi.fn(),
    getChecks: vi.fn(),
    getRevealedClaims: vi.fn(),
    setItemCheck: vi.fn(),
    setManualKind: vi.fn(),
    saveManual: vi.fn(),
    imageSrc: (id: string) => `/img/${id}`,
  };
});

import * as api from '../services/api';
import type { Manual, ManualKind } from '../types';
import EditorPage from './EditorPage';

const A = 'aaaaaaaa-1111-4111-8111-111111111111';
const B = 'bbbbbbbb-2222-4222-9222-222222222222';
const card = (itemId: string, text: string) => ({
  type: 'itemCard',
  attrs: { itemId },
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});
const manual = (kind: ManualKind): Manual => ({
  id: 'm1',
  title: 'Lista',
  kind,
  content: { type: 'doc', content: [card(A, 'Pasaporte'), card(B, 'Cargador')] },
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
});

/** A promise resolved by hand, to control the order in which overlapping requests answer. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

// jsdom has no layout: ProseMirror's scroll-into-view after focus() measures ranges.
const rect = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) } as DOMRect;
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => rect;

const cardEl = (itemId: string) => document.querySelector<HTMLElement>(`.ProseMirror [data-item-id="${itemId}"]`)!;
const labelOf = (itemId: string) => cardEl(itemId).querySelector('.item-card__label')!.textContent;
const checkOf = (itemId: string) => cardEl(itemId).querySelector<HTMLInputElement>('.item-card__check')!;

async function open(kind: ManualKind) {
  vi.mocked(api.getManual).mockResolvedValue(manual(kind));
  render(
    <MemoryRouter initialEntries={['/m/m1']}>
      <Routes>
        <Route path="/m/:id" element={<EditorPage canWrite />} />
      </Routes>
    </MemoryRouter>,
  );
  await waitFor(() => expect(cardEl(A)).not.toBeNull());
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.listFonts).mockResolvedValue([]);
  vi.mocked(api.getChecks).mockResolvedValue({ checks: {} });
  vi.mocked(api.getRevealedClaims).mockResolvedValue([]);
  vi.mocked(api.setManualKind).mockImplementation(async (id, kind) => ({ id, kind }));
});

describe('editor: kind changes in-session', () => {
  it('card node views follow the kind selector without a reload', async () => {
    vi.mocked(api.getChecks).mockResolvedValue({ checks: { [B]: true } });
    await open('gift_list');
    expect(labelOf(A)).toBe('Regalo');
    expect(checkOf(A).hidden).toBe(true);

    fireEvent.change(screen.getByRole('combobox', { name: 'Tipo' }), { target: { value: 'checklist' } });
    await waitFor(() => expect(labelOf(A)).toBe('Tarea'));
    expect(api.setManualKind).toHaveBeenCalledWith('m1', 'checklist');
    expect(checkOf(A).hidden).toBe(false);
    // Ticks are loaded for the new kind and shown on the cards.
    await waitFor(() => expect(checkOf(B).checked).toBe(true));
    expect(cardEl(B)).toHaveClass('item-card--checked');

    fireEvent.change(screen.getByRole('combobox', { name: 'Tipo' }), { target: { value: 'manual' } });
    await waitFor(() => expect(labelOf(A)).toBe('Elemento'));
    expect(checkOf(B).hidden).toBe(true);
    expect(cardEl(B)).not.toHaveClass('item-card--checked');
  });

  it('a failed kind change rolls the node views back', async () => {
    vi.mocked(api.setManualKind).mockRejectedValue(new api.ApiError(500, 'boom'));
    await open('gift_list');
    fireEvent.change(screen.getByRole('combobox', { name: 'Tipo' }), { target: { value: 'checklist' } });
    expect(await screen.findByText('No se pudo cambiar el tipo.')).toBeInTheDocument();
    expect(labelOf(A)).toBe('Regalo');
    expect(checkOf(A).hidden).toBe(true);
    expect(screen.getByRole('combobox', { name: 'Tipo' })).toHaveValue('gift_list');
  });
});

describe('editor: checklist ticks', () => {
  it('overlapping ticks: an older answer does not undo a newer tick on another item', async () => {
    const first = deferred<{ checks: Record<string, true> }>();
    const second = deferred<{ checks: Record<string, true> }>();
    vi.mocked(api.setItemCheck).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await open('checklist');
    await waitFor(() => expect(api.getChecks).toHaveBeenCalled());
    fireEvent.click(checkOf(A));
    fireEvent.click(checkOf(B));
    expect(api.setItemCheck).toHaveBeenNthCalledWith(1, 'm1', A, true);
    expect(api.setItemCheck).toHaveBeenNthCalledWith(2, 'm1', B, true);
    await act(async () => second.resolve({ checks: { [B]: true } }));
    await act(async () => first.resolve({ checks: { [A]: true } }));
    expect(checkOf(A).checked).toBe(true);
    expect(checkOf(B).checked).toBe(true);
    expect(screen.getByText('2 / 2')).toBeInTheDocument();
  });
});

describe('editor: reservations revealed after 2 weeks', () => {
  const badgeOf = (itemId: string) => cardEl(itemId).querySelector<HTMLElement>('.item-badge--revealed')!;

  it('a gift list shows who reserved (and through which link) only for revealed claims', async () => {
    const reservedAt = new Date(Date.now() - 18 * 86_400_000 - 60_000).toISOString();
    vi.mocked(api.getRevealedClaims).mockResolvedValue([{ itemId: A, name: 'Ana', linkLabel: 'Tía Ana', linkRevoked: false, reservedAt }]);
    await open('gift_list');
    expect(api.getRevealedClaims).toHaveBeenCalledWith('m1');
    await waitFor(() => expect(badgeOf(A).hidden).toBe(false));
    expect(badgeOf(A).textContent).toBe('Reservado por Ana · enlace «Tía Ana» · hace 18 días');
    expect(badgeOf(B).hidden).toBe(true);
    expect(badgeOf(B).textContent).toBe('');
  });

  it('other kinds never ask for reservations', async () => {
    await open('checklist');
    await waitFor(() => expect(api.getChecks).toHaveBeenCalled());
    expect(api.getRevealedClaims).not.toHaveBeenCalled();
    expect(badgeOf(A).hidden).toBe(true);
  });
});
