import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/keycloak', () => ({ default: { token: 'jwt', updateToken: vi.fn() } }));
vi.mock('../services/api', () => ({
  listManuals: vi.fn(),
  createManual: vi.fn(),
  deleteManual: vi.fn(),
  getManual: vi.fn(),
  getChecks: vi.fn(),
  getRevealedClaims: vi.fn(),
  setItemCheck: vi.fn(),
  imageSrc: (id: string) => `/img/${id}`,
  listShareLinks: vi.fn(),
  createShareLink: vi.fn(),
  revokeShareLink: vi.fn(),
  setShareLinkAllowCheck: vi.fn(),
  clearClaims: vi.fn(),
}));

import ShareLinks from '../components/ShareLinks';
import * as api from '../services/api';
import type { Manual } from '../types';
import ListPage from './ListPage';
import ViewPage from './ViewPage';

const A = 'aaaaaaaa-1111-4111-8111-111111111111';
const B = 'bbbbbbbb-2222-4222-9222-222222222222';
const card = (itemId: string, text: string) => ({
  type: 'itemCard',
  attrs: { itemId },
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});
const summary = (id: string, title: string, kind: Manual['kind']) => ({ id, title, kind, created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z' });
/** A promise resolved by hand, to control the order in which overlapping requests answer. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}
const link = { id: 'l1', label: 'Familia', createdAt: '2026-12-01T10:00:00Z', revokedAt: null, lastUsedAt: null, active: true, allowCheck: false };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

describe('ListPage kinds', () => {
  it('badges list kinds and filters by kind', async () => {
    vi.mocked(api.listManuals).mockResolvedValue([
      summary('1', 'Montar estantería', 'manual'),
      summary('2', 'Reyes', 'gift_list'),
      summary('3', 'Maleta', 'checklist'),
    ]);
    render(<MemoryRouter><ListPage canWrite /></MemoryRouter>);
    expect(await screen.findByText('Reyes')).toBeInTheDocument();
    expect(screen.getByText(/Lista de regalos/, { selector: '.kind-badge' })).toBeInTheDocument();
    expect(screen.getByText(/Lista de tareas/, { selector: '.kind-badge' })).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Filtrar por tipo'), 'checklist');
    expect(screen.getByText('Maleta')).toBeInTheDocument();
    expect(screen.queryByText('Reyes')).toBeNull();
    expect(screen.queryByText('Montar estantería')).toBeNull();
  });

  it('the new-manual dialog creates with the chosen kind', async () => {
    vi.mocked(api.listManuals).mockResolvedValue([]);
    vi.mocked(api.createManual).mockResolvedValue({ ...summary('9', 'Navidad', 'gift_list'), content: { type: 'doc' } });
    render(
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<ListPage canWrite />} />
          <Route path="/m/:id" element={<p>editor abierto</p>} />
        </Routes>
      </MemoryRouter>,
    );
    await userEvent.click(await screen.findByRole('button', { name: '+ Nuevo' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Título'), 'Navidad');
    await userEvent.click(within(dialog).getByRole('radio', { name: /Lista de regalos/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(api.createManual).toHaveBeenCalledWith('Navidad', 'gift_list');
    expect(await screen.findByText('editor abierto')).toBeInTheDocument();
  });
});

describe('owner read view', () => {
  const view = (manual: Manual, canWrite = true) => {
    vi.mocked(api.getManual).mockResolvedValue(manual);
    return render(
      <MemoryRouter initialEntries={[`/m/${manual.id}/ver`]}>
        <Routes>
          <Route path="/m/:id/ver" element={<ViewPage canWrite={canWrite} />} />
        </Routes>
      </MemoryRouter>,
    );
  };
  const doc = { type: 'doc', content: [card(A, 'Pasaporte'), card(B, 'Cargador')] };

  it('the owner ticks checklist items and sees the progress', async () => {
    vi.mocked(api.getChecks).mockResolvedValue({ checks: { [A]: true } });
    vi.mocked(api.setItemCheck).mockResolvedValue({ checks: { [A]: true, [B]: true } });
    view({ ...summary('m1', 'Maleta', 'checklist'), content: doc });
    expect(await screen.findByText('1 / 2')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Marcar como hecha: Cargador' }));
    expect(api.setItemCheck).toHaveBeenCalledWith('m1', B, true);
    expect(await screen.findByText('2 / 2')).toBeInTheDocument();
  });

  it('overlapping ticks: an older answer does not undo a newer tick on another item', async () => {
    vi.mocked(api.getChecks).mockResolvedValue({ checks: {} });
    const first = deferred<{ checks: Record<string, true> }>();
    const second = deferred<{ checks: Record<string, true> }>();
    vi.mocked(api.setItemCheck).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    view({ ...summary('m1', 'Maleta', 'checklist'), content: doc });
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Marcar como hecha: Pasaporte' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Marcar como hecha: Cargador' }));
    await act(async () => second.resolve({ checks: { [B]: true } }));
    await act(async () => first.resolve({ checks: { [A]: true } }));
    expect(screen.getByText('2 / 2')).toBeInTheDocument();
  });

  it('a read-only user sees ticks but cannot change them', async () => {
    vi.mocked(api.getChecks).mockResolvedValue({ checks: { [A]: true } });
    view({ ...summary('m1', 'Maleta', 'checklist'), content: doc }, false);
    expect(await screen.findByRole('checkbox', { name: 'Desmarcar: Pasaporte' })).toBeDisabled();
  });

  it('a gift list shows a badge only on reservations the server revealed (2+ weeks old)', async () => {
    const reservedAt = new Date(Date.now() - 15 * 86_400_000 - 60_000).toISOString();
    vi.mocked(api.getRevealedClaims).mockResolvedValue([{ itemId: B, name: null, linkLabel: 'Amigos', linkRevoked: true, reservedAt }]);
    view({ ...summary('m2', 'Reyes', 'gift_list'), content: doc });
    const cargador = await screen.findByRole('region', { name: 'Cargador' });
    expect(await within(cargador).findByText('Reservado · enlace «Amigos» (revocado) · hace 15 días')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Pasaporte' })).queryByText(/Reservado/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Reservar|Anular/ })).toBeNull();
    expect(api.getRevealedClaims).toHaveBeenCalledWith('m2');
    expect(api.getChecks).not.toHaveBeenCalled();
  });

  it('a read-only user sees a gift list with no reservation state and never asks for any', async () => {
    view({ ...summary('m2', 'Reyes', 'gift_list'), content: doc }, false);
    await waitFor(() => expect(screen.getByRole('region', { name: 'Pasaporte' })).toBeInTheDocument());
    expect(screen.queryByText(/Reservado/)).toBeNull();
    expect(api.getRevealedClaims).not.toHaveBeenCalled();
  });
});

describe('ShareLinks per kind', () => {
  it('checklist: "Permitir tachar" on creation and per link', async () => {
    vi.mocked(api.listShareLinks).mockResolvedValue([link]);
    vi.mocked(api.createShareLink).mockResolvedValue({ ...link, id: 'l2', allowCheck: true, token: 'T'.repeat(43), url: '/manuales/p/x' });
    vi.mocked(api.setShareLinkAllowCheck).mockResolvedValue({ ...link, allowCheck: true });
    render(<ShareLinks manualId="m1" kind="checklist" onClose={() => undefined} />);
    await screen.findByText('Familia');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Permitir tachar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Crear enlace' }));
    expect(api.createShareLink).toHaveBeenCalledWith('m1', '', true);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Permitir tachar: Familia' }));
    expect(api.setShareLinkAllowCheck).toHaveBeenCalledWith('l1', true);
    expect(screen.queryByRole('button', { name: 'Borrar todas las reservas' })).toBeNull();
  });

  it('gift list: explains the 2-week reveal, suggests one labelled link per person, wipes after confirming', async () => {
    vi.mocked(api.listShareLinks).mockResolvedValue([link]);
    vi.mocked(api.clearClaims).mockResolvedValue(undefined);
    render(<ShareLinks manualId="m1" kind="gift_list" onClose={() => undefined} />);
    expect(await screen.findByTestId('gift-help')).toHaveTextContent('las reservas se te muestran cuando pasan 2 semanas');
    expect(screen.getByTestId('gift-link-tip')).toHaveTextContent('crea un enlace por persona o grupo');
    expect(screen.queryByRole('checkbox', { name: /Permitir tachar/ })).toBeNull();
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    await userEvent.click(screen.getByRole('button', { name: 'Borrar todas las reservas' }));
    expect(api.clearClaims).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Borrar todas las reservas' }));
    expect(api.clearClaims).toHaveBeenCalledWith('m1');
    expect(await screen.findByText('Reservas borradas.')).toBeInTheDocument();
  });
});
