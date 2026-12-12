import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const kc = vi.hoisted(() => ({ init: vi.fn(), login: vi.fn(), updateToken: vi.fn(), token: 'jwt', tokenParsed: {} }));
vi.mock('../services/keycloak', () => ({ default: kc }));
vi.mock('../services/publicApi', async (orig) => {
  const real = await orig<typeof import('../services/publicApi')>();
  return {
    ...real,
    getSharedManual: vi.fn(),
    getSharedState: vi.fn(),
    claimItem: vi.fn(),
    releaseItem: vi.fn(),
    setSharedCheck: vi.fn(),
  };
});

import { forgetSecret, loadSecrets, pruneSecrets, storeSecret } from '../items/claimSecrets';
import * as pub from '../services/publicApi';
import type { SharedManual } from '../types';
import PublicPage, { POLL_MS, TOO_MANY_CHANGES } from './PublicPage';

const TOKEN = 'T'.repeat(43);
const A = 'aaaaaaaa-1111-4111-8111-111111111111';
const B = 'bbbbbbbb-2222-4222-9222-222222222222';
const C = 'cccccccc-3333-4333-a333-333333333333';
const SECRET = 'S'.repeat(43);

const card = (itemId: string, text: string) => ({
  type: 'itemCard',
  attrs: { itemId },
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});
const manual = (extra: Partial<SharedManual>): SharedManual => ({
  title: 'Reyes 2027',
  kind: 'gift_list',
  updatedAt: '2026-12-01T10:00:00Z',
  content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Intro' }] }, card(A, 'Bicicleta'), card(B, 'Libro'), card(C, 'Puzle')] },
  ...extra,
});
const cardOf = (name: string) => screen.getByRole('region', { name });
/** Fills the reserve dialog (optionally replacing the name) and submits it. */
async function confirmReserve(name?: string) {
  const dialog = screen.getByRole('dialog');
  const input = within(dialog).getByLabelText('Tu nombre (opcional)');
  if (name !== undefined) {
    await userEvent.clear(input);
    if (name) await userEvent.type(input, name);
  }
  await userEvent.click(within(dialog).getByRole('button', { name: 'Reservar' }));
}

/** A promise resolved by hand, to control the order in which overlapping requests answer. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  window.localStorage.clear();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

describe('public gift list', () => {
  it('shows available, reserved-by-someone-else (dimmed, collapsed) and reserved-by-me states', async () => {
    storeSecret(TOKEN, C, SECRET);
    vi.mocked(pub.getSharedManual).mockResolvedValue(manual({ claims: { [B]: true, [C]: true } }));
    render(<PublicPage token={TOKEN} />);

    expect(await screen.findByText(/cualquier dispositivo en el que abras este mismo enlace/)).toBeInTheDocument();
    await waitFor(() => expect(within(cardOf('Bicicleta')).getByRole('button', { name: 'Reservar: Bicicleta' })).toBeInTheDocument());

    const other = cardOf('Libro');
    expect(other).toHaveClass('item-card--reserved');
    expect(within(other).getByText('Reservado')).toBeInTheDocument();
    expect(within(other).queryByRole('button', { name: /Reservar/ })).toBeNull();
    expect(other.querySelector('.item-card__body')).toBeNull();
    await userEvent.click(within(other).getByRole('button', { name: 'Ver detalles' }));
    expect(other.querySelector('.item-card__body')).not.toBeNull();

    const mine = cardOf('Puzle');
    expect(mine).toHaveClass('item-card--mine');
    expect(within(mine).getByText('Lo has reservado tú')).toBeInTheDocument();
    expect(within(mine).getByRole('button', { name: 'Anular reserva' })).toBeInTheDocument();
    expect(kc.init).not.toHaveBeenCalled();
  });

  it('reserving stores the secret for this browser; releasing sends it and forgets it', async () => {
    vi.mocked(pub.getSharedManual).mockResolvedValue(manual({ claims: {} }));
    vi.mocked(pub.claimItem).mockResolvedValue(SECRET);
    vi.mocked(pub.getSharedState).mockResolvedValue({ kind: 'gift_list', claims: { [A]: true } });
    render(<PublicPage token={TOKEN} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Reservar: Bicicleta' }));
    await confirmReserve('Ana');
    expect(pub.claimItem).toHaveBeenCalledWith(TOKEN, A, 'Ana');
    expect(loadSecrets(TOKEN)).toEqual({ [A]: SECRET });
    await waitFor(() => expect(within(cardOf('Bicicleta')).getByText('Lo has reservado tú')).toBeInTheDocument());
    expect(screen.getByRole('status')).toHaveTextContent(/desde cualquier dispositivo con este mismo enlace/);

    vi.mocked(pub.releaseItem).mockResolvedValue(undefined);
    vi.mocked(pub.getSharedState).mockResolvedValue({ kind: 'gift_list', claims: {} });
    await userEvent.click(within(cardOf('Bicicleta')).getByRole('button', { name: 'Anular reserva' }));
    expect(pub.releaseItem).toHaveBeenCalledWith(TOKEN, A, SECRET);
    expect(loadSecrets(TOKEN)).toEqual({});
    await waitFor(() => expect(within(cardOf('Bicicleta')).getByRole('button', { name: 'Reservar: Bicicleta' })).toBeInTheDocument());
  });

  it('does nothing when the dialog is cancelled', async () => {
    vi.mocked(pub.getSharedManual).mockResolvedValue(manual({ claims: {} }));
    render(<PublicPage token={TOKEN} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Reservar: Bicicleta' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('¿Reservar «Bicicleta»?');
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(pub.claimItem).not.toHaveBeenCalled();
  });

  it('the reserve dialog: optional name, explained, validated, and remembered for next time', async () => {
    vi.mocked(pub.getSharedManual).mockResolvedValue(manual({ claims: {} }));
    vi.mocked(pub.getSharedState).mockResolvedValue({ kind: 'gift_list', claims: {} });
    vi.mocked(pub.claimItem).mockResolvedValue(SECRET);
    render(<PublicPage token={TOKEN} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Reservar: Bicicleta' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Nadie más lo verá. El dueño de la lista solo verá este enlace y tu nombre cuando pasen 2 semanas desde tu reserva.');
    expect(within(dialog).getByLabelText('Tu nombre (opcional)')).toHaveValue('');

    // Invalid: too long, or with invisible characters. Nothing is sent.
    await confirmReserve('x'.repeat(61));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Como mucho 60 caracteres');
    await confirmReserve('Ana\u202E');
    expect(within(dialog).getByRole('alert')).toHaveTextContent('caracteres no permitidos');
    expect(pub.claimItem).not.toHaveBeenCalled();

    await confirmReserve('  Tía Ana  ');
    expect(pub.claimItem).toHaveBeenCalledWith(TOKEN, A, 'Tía Ana');
    expect(window.localStorage.getItem('manuales.claimerName')).toBe('Tía Ana');

    // Next time it is prefilled; a blank name reserves without one.
    await userEvent.click(await screen.findByRole('button', { name: 'Reservar: Libro' }));
    expect(within(screen.getByRole('dialog')).getByLabelText('Tu nombre (opcional)')).toHaveValue('Tía Ana');
    await confirmReserve('');
    expect(pub.claimItem).toHaveBeenLastCalledWith(TOKEN, B, null);
  });

  it('a reservation made through this link from another device shows as such and can be cancelled without a secret', async () => {
    vi.mocked(pub.getSharedManual).mockResolvedValue(manual({ claims: { [A]: true, [B]: true }, ownLinkClaims: { [A]: true } }));
    vi.mocked(pub.releaseItem).mockResolvedValue(undefined);
    vi.mocked(pub.getSharedState).mockResolvedValue({ kind: 'gift_list', claims: { [B]: true }, ownLinkClaims: {} });
    render(<PublicPage token={TOKEN} />);
    const bici = await screen.findByRole('region', { name: 'Bicicleta' });
    expect(within(bici).getByText('Reservado con este enlace')).toBeInTheDocument();
    expect(bici).toHaveClass('item-card--mine');
    // Through another link: plain "Reservado", nothing to cancel.
    expect(within(cardOf('Libro')).getByText('Reservado')).toBeInTheDocument();
    expect(within(cardOf('Libro')).queryByRole('button', { name: 'Anular reserva' })).toBeNull();

    await userEvent.click(within(bici).getByRole('button', { name: 'Anular reserva' }));
    expect(pub.releaseItem).toHaveBeenCalledWith(TOKEN, A, undefined);
    await waitFor(() => expect(within(cardOf('Bicicleta')).getByRole('button', { name: 'Reservar: Bicicleta' })).toBeInTheDocument());
  });

  it('409: tells the user someone got there first and refreshes the state', async () => {
    vi.mocked(pub.getSharedManual).mockResolvedValue(manual({ claims: {} }));
    vi.mocked(pub.claimItem).mockRejectedValue(new pub.PublicApiError(409, 'Alguien se te ha adelantado'));
    vi.mocked(pub.getSharedState).mockResolvedValue({ kind: 'gift_list', claims: { [A]: true } });
    render(<PublicPage token={TOKEN} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Reservar: Bicicleta' }));
    await confirmReserve();
    expect(await screen.findByText(/se te ha adelantado/)).toBeInTheDocument();
    expect(pub.getSharedState).toHaveBeenCalledWith(TOKEN);
    await waitFor(() => expect(cardOf('Bicicleta')).toHaveClass('item-card--reserved'));
    expect(loadSecrets(TOKEN)).toEqual({});
  });

  it('429 on reserve or release: says to slow down, not the generic error', async () => {
    storeSecret(TOKEN, A, SECRET);
    vi.mocked(pub.getSharedManual).mockResolvedValue(manual({ claims: { [A]: true } }));
    vi.mocked(pub.getSharedState).mockResolvedValue({ kind: 'gift_list', claims: { [A]: true } });
    vi.mocked(pub.claimItem).mockRejectedValue(new pub.PublicApiError(429, 'Too many requests'));
    vi.mocked(pub.releaseItem).mockRejectedValue(new pub.PublicApiError(429, 'Too many requests'));
    render(<PublicPage token={TOKEN} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Reservar: Libro' }));
    await confirmReserve();
    expect(await screen.findByText(TOO_MANY_CHANGES)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Anular reserva' }));
    await waitFor(() => expect(pub.releaseItem).toHaveBeenCalled());
    expect(screen.getByText(TOO_MANY_CHANGES)).toBeInTheDocument();
    expect(screen.queryByText(/No se pudo anular/)).toBeNull();
    // A rate-limited release keeps the secret: the reservation is still ours.
    expect(loadSecrets(TOKEN)).toEqual({ [A]: SECRET });
  });

  it('a release refused with 403 forgets the stale secret', async () => {
    storeSecret(TOKEN, A, SECRET);
    vi.mocked(pub.getSharedManual).mockResolvedValue(manual({ claims: { [A]: true } }));
    vi.mocked(pub.releaseItem).mockRejectedValue(new pub.PublicApiError(403, 'no'));
    vi.mocked(pub.getSharedState).mockResolvedValue({ kind: 'gift_list', claims: { [A]: true } });
    render(<PublicPage token={TOKEN} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Anular reserva' }));
    expect(await screen.findByText('Esta reserva ya no es tuya.')).toBeInTheDocument();
    expect(loadSecrets(TOKEN)).toEqual({});
  });

  it('polls the state every 30 s and on window focus', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(pub.getSharedManual).mockResolvedValue(manual({ claims: {} }));
    vi.mocked(pub.getSharedState).mockResolvedValue({ kind: 'gift_list', claims: { [B]: true } });
    render(<PublicPage token={TOKEN} />);
    await screen.findByRole('button', { name: 'Reservar: Libro' });
    expect(pub.getSharedState).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(POLL_MS);
    });
    expect(pub.getSharedState).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(cardOf('Libro')).toHaveClass('item-card--reserved'));
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(pub.getSharedState).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});

describe('public checklist', () => {
  const list = (extra: Partial<SharedManual>) =>
    manual({ kind: 'checklist', claims: undefined, checks: { [A]: true }, ...extra });

  it('read-only link: shows ticks and progress, checkboxes disabled', async () => {
    vi.mocked(pub.getSharedManual).mockResolvedValue(list({ canCheck: false }));
    render(<PublicPage token={TOKEN} />);
    const box = await screen.findByRole('checkbox', { name: 'Desmarcar: Bicicleta' });
    expect(box).toBeChecked();
    expect(box).toBeDisabled();
    expect(cardOf('Bicicleta')).toHaveClass('item-card--checked');
    expect(screen.getByText('1 / 3')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reservar/ })).toBeNull();
  });

  it('a link with "Permitir tachar" ticks items', async () => {
    vi.mocked(pub.getSharedManual).mockResolvedValue(list({ canCheck: true }));
    vi.mocked(pub.setSharedCheck).mockResolvedValue({ [A]: true, [B]: true });
    render(<PublicPage token={TOKEN} />);
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Marcar como hecha: Libro' }));
    expect(pub.setSharedCheck).toHaveBeenCalledWith(TOKEN, B, true);
    await waitFor(() => expect(screen.getByText('2 / 3')).toBeInTheDocument());
  });

  it('overlapping ticks on different items: an older answer does not undo a newer tick', async () => {
    vi.mocked(pub.getSharedManual).mockResolvedValue(list({ canCheck: true }));
    const libro = deferred<Record<string, true>>();
    const puzle = deferred<Record<string, true>>();
    vi.mocked(pub.setSharedCheck).mockImplementation((_t, itemId) => (itemId === B ? libro.promise : puzle.promise));
    render(<PublicPage token={TOKEN} />);
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Marcar como hecha: Libro' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Marcar como hecha: Puzle' }));
    expect(screen.getByText('3 / 3')).toBeInTheDocument();
    // Puzle's answer arrives first; Libro's snapshot was taken before Puzle was stored and must not drop it.
    await act(async () => puzle.resolve({ [A]: true, [C]: true }));
    await act(async () => libro.resolve({ [A]: true, [B]: true }));
    expect(screen.getByText('3 / 3')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Desmarcar: Puzle' })).toBeChecked();
  });

  it('overlapping ticks on the same item: the last click wins even if its answer comes first', async () => {
    vi.mocked(pub.getSharedManual).mockResolvedValue(list({ canCheck: true }));
    const first = deferred<Record<string, true>>();
    const second = deferred<Record<string, true>>();
    vi.mocked(pub.setSharedCheck).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    render(<PublicPage token={TOKEN} />);
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Marcar como hecha: Libro' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Desmarcar: Libro' }));
    await act(async () => second.resolve({ [A]: true }));
    await act(async () => first.resolve({ [A]: true, [B]: true }));
    expect(screen.getByRole('checkbox', { name: 'Marcar como hecha: Libro' })).not.toBeChecked();
    expect(screen.getByText('1 / 3')).toBeInTheDocument();
  });

  it('a poll landing while a tick is in flight keeps the optimistic tick', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(pub.getSharedManual).mockResolvedValue(list({ canCheck: true }));
    const tick = deferred<Record<string, true>>();
    vi.mocked(pub.setSharedCheck).mockReturnValue(tick.promise);
    vi.mocked(pub.getSharedState).mockResolvedValue({ kind: 'checklist', checks: { [A]: true }, canCheck: true });
    render(<PublicPage token={TOKEN} />);
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Marcar como hecha: Libro' }));
    await act(async () => {
      vi.advanceTimersByTime(POLL_MS);
    });
    await waitFor(() => expect(pub.getSharedState).toHaveBeenCalled());
    expect(screen.getByRole('checkbox', { name: 'Desmarcar: Libro' })).toBeChecked();
    await act(async () => tick.resolve({ [A]: true, [B]: true }));
    expect(screen.getByText('2 / 3')).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('429 on a tick: says to slow down (not the generic error) and resyncs', async () => {
    vi.mocked(pub.getSharedManual).mockResolvedValue(list({ canCheck: true }));
    vi.mocked(pub.setSharedCheck).mockRejectedValue(new pub.PublicApiError(429, 'Too many requests'));
    vi.mocked(pub.getSharedState).mockResolvedValue({ kind: 'checklist', checks: { [A]: true }, canCheck: true });
    render(<PublicPage token={TOKEN} />);
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Marcar como hecha: Libro' }));
    expect(await screen.findByText(TOO_MANY_CHANGES)).toBeInTheDocument();
    expect(screen.queryByText('No se pudo guardar el cambio.')).toBeNull();
    await waitFor(() => expect(screen.getByText('1 / 3')).toBeInTheDocument());
  });
});

describe('claim secret storage', () => {
  it('stores per link, prunes items no longer reserved and survives garbage', () => {
    storeSecret(TOKEN, A, SECRET);
    storeSecret(TOKEN, B, SECRET);
    expect(loadSecrets('other')).toEqual({});
    expect(pruneSecrets(TOKEN, { [A]: true })).toEqual({ [A]: SECRET });
    expect(forgetSecret(TOKEN, A)).toEqual({});
    expect(window.localStorage.getItem(`manuales.claims.${TOKEN}`)).toBeNull();
    window.localStorage.setItem(`manuales.claims.${TOKEN}`, '[1,2');
    expect(loadSecrets(TOKEN)).toEqual({});
  });
});
