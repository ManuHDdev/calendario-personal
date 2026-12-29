import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Estado, Product } from '../types';

vi.mock('../services/keycloak', () => ({ default: { token: 'tok', tokenParsed: {}, updateToken: vi.fn() } }));
vi.mock('../services/api', () => ({
  withToken: (u: string | null) => u ?? '',
  saveContent: vi.fn().mockResolvedValue({}),
  markPublicado: vi.fn(),
  listGuestLinks: vi.fn().mockResolvedValue([]),
}));

import * as api from '../services/api';
import { DetailBody } from './DetailPage';

const product = (estado: Estado, over: Partial<Product> = {}): Product => ({
  asin: 'B0FQBYHJ17',
  titulo: 'Ancla de suelo',
  descripcion: '',
  feedback: 'Va bien',
  estrellas: 4,
  estado,
  resena_producto: '',
  resena_resumida: '',
  resena_extendida: '',
  created_at: '',
  updated_at: '',
  media: [],
  ...over,
});

const renderBody = (p: Product, canWrite = true) =>
  render(
    <MemoryRouter>
      <DetailBody product={p} canWrite={canWrite} reload={vi.fn().mockResolvedValue(undefined)} />
    </MemoryRouter>,
  );

const trigger = () => screen.getByRole('button', { name: 'Marcar como publicado' });
const confirmButton = () => screen.getByRole('button', { name: 'Sí, publicado' });
const armed = () => waitFor(() => expect(confirmButton()).toBeEnabled(), { timeout: 2000 });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.markPublicado).mockResolvedValue(undefined);
});

describe.each(['listo', 'resena_generada'] as const)('publish confirmation from %s', (estado) => {
  it('opens a modal dialog with the title, focus on Cancelar, without calling the API', async () => {
    renderBody(product(estado));
    await userEvent.click(trigger());
    const dialog = screen.getByRole('dialog', { name: '¿Marcar como publicado?' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveTextContent('Ancla de suelo');
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    expect(api.markPublicado).not.toHaveBeenCalled();
  });

  it('a double click on the trigger does not call the API', async () => {
    renderBody(product(estado));
    await userEvent.dblClick(trigger());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(api.markPublicado).not.toHaveBeenCalled();
  });

  it('confirm is disabled at first and ignores the second click of a double click', async () => {
    renderBody(product(estado));
    await userEvent.click(trigger());
    expect(confirmButton()).toBeDisabled();
    fireEvent.click(confirmButton(), { detail: 1 });
    await armed();
    fireEvent.click(confirmButton(), { detail: 2 });
    expect(api.markPublicado).not.toHaveBeenCalled();
  });

  it('confirms exactly once and cannot be sent again while in flight', async () => {
    let finish: () => void = () => undefined;
    vi.mocked(api.markPublicado).mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    renderBody(product(estado));
    await userEvent.click(trigger());
    await armed();
    const confirm = confirmButton();
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(api.markPublicado).toHaveBeenCalledTimes(1));
    expect(api.markPublicado).toHaveBeenCalledWith('B0FQBYHJ17');
    expect(screen.getByRole('button', { name: 'Publicando…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await act(async () => finish());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.markPublicado).toHaveBeenCalledTimes(1);
  });
});

describe('publish confirmation dismissal', () => {
  it.each([
    ['Cancelar', () => userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))],
    ['Escape', () => userEvent.keyboard('{Escape}')],
  ])('%s closes it, returns focus to the trigger and publishes nothing', async (_, dismiss) => {
    renderBody(product('listo'));
    await userEvent.click(trigger());
    await dismiss();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger()).toHaveFocus();
    expect(api.markPublicado).not.toHaveBeenCalled();
  });

  it('a click on the overlay cancels, but not as part of the opening double click', async () => {
    renderBody(product('listo'));
    await userEvent.click(trigger());
    fireEvent.click(screen.getByTestId('dialog-overlay'), { detail: 1 });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await armed();
    fireEvent.click(screen.getByTestId('dialog-overlay'), { detail: 1 });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.markPublicado).not.toHaveBeenCalled();
  });

  it('shows the backend error and closes the dialog when publishing fails', async () => {
    vi.mocked(api.markPublicado).mockRejectedValueOnce(new Error('No se pudo publicar'));
    renderBody(product('listo'));
    await userEvent.click(trigger());
    await armed();
    await userEvent.click(confirmButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo publicar');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('readers get neither button nor dialog', () => {
    renderBody(product('listo'), false);
    expect(screen.queryByRole('button', { name: 'Marcar como publicado' })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('a reopened product', () => {
  it.each(['pendiente', 'listo'] as const)('still shows its stored review in %s', (estado) => {
    renderBody(product(estado, { resena_producto: 'Texto guardado' }));
    expect(screen.getByText('Reseña generada')).toBeInTheDocument();
    expect(screen.getByText('Texto guardado')).toBeInTheDocument();
  });
});
