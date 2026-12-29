import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProductSummary } from '../types';

vi.mock('../services/keycloak', () => ({ default: { token: 'tok', tokenParsed: {}, updateToken: vi.fn() } }));
// The header pulls in theme/launcher code that needs matchMedia; irrelevant here.
vi.mock('../components/AppHeader', () => ({ default: () => null }));
vi.mock('../services/api', () => ({
  withToken: (u: string | null) => u ?? '',
  getProducts: vi.fn(),
  getCounts: vi.fn(),
}));

import ListPage from './ListPage';
import * as api from '../services/api';

const summary = (over: Partial<ProductSummary> = {}): ProductSummary => ({
  asin: 'B0FQBYHJ17',
  titulo: 'Cable',
  estado: 'pendiente',
  estrellas: null,
  has_feedback: false,
  photo_count: 0,
  has_video: false,
  thumbnail_url: null,
  updated_at: '',
  ...over,
});

function Where() {
  const l = useLocation();
  return <p data-testid="where">{`${l.pathname}${l.search}`}</p>;
}

const renderAt = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Where />
      <Routes>
        <Route path="/" element={<ListPage />} />
        <Route path="/p/:asin" element={<p>detalle</p>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  vi.mocked(api.getProducts).mockResolvedValue([summary()]);
  vi.mocked(api.getCounts).mockResolvedValue({
    pendiente: 1, listo: 0, en_espera: 3, resena_generada: 0, publicado: 0, pendientes: 1, total: 4,
    filters: { todos: 12, pendientes: 7, falta_multimedia: 2, falta_feedback: 4, casi_listos: 5, listos: 0, resena_generada: 1, en_espera: 3 },
  });
});

describe('list tabs live in the URL', () => {
  it('reads the active tab from ?filtro= and queries the backend with it', async () => {
    renderAt('/?filtro=en_espera');
    await waitFor(() => expect(api.getProducts).toHaveBeenCalledWith('?filter=en_espera'));
    expect(screen.getByRole('tab', { name: /En espera/ })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('tab', { name: 'En espera (3)' })).toBeInTheDocument();
  });

  it('an unknown value falls back to Todos', async () => {
    renderAt('/?filtro=basura');
    await waitFor(() => expect(api.getProducts).toHaveBeenCalledWith(''));
    expect(screen.getByRole('tab', { name: /^Todos/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('clicking a tab updates the URL, keeping the search; Todos clears it', async () => {
    renderAt('/?q=cable');
    await userEvent.click(screen.getByRole('tab', { name: /^Listos/ }));
    expect(screen.getByTestId('where')).toHaveTextContent('/?q=cable&filtro=listos');
    await userEvent.click(screen.getByRole('tab', { name: /^Todos/ }));
    expect(screen.getByTestId('where')).toHaveTextContent('/?q=cable');
  });
});

describe('tab counts and the multimedia tabs', () => {
  it('every tab shows its own count and the old "pendientes" summary is gone', async () => {
    renderAt('/');
    expect(await screen.findByRole('tab', { name: 'Todos (12)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Pendientes (7)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Falta multimedia (2)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Falta feedback (4)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Con feedback y multimedia (5)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Listos (0)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Reseña generada (1)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'En espera (3)' })).toBeInTheDocument();
    expect(screen.queryByText(/\d+ pendientes?/)).not.toBeInTheDocument();
  });

  it('counts follow the search text', async () => {
    renderAt('/?q=cable');
    await waitFor(() => expect(api.getCounts).toHaveBeenCalledWith('cable'));
  });

  it('the new tab queries the backend with casi_listos', async () => {
    renderAt('/?filtro=casi_listos');
    await waitFor(() => expect(api.getProducts).toHaveBeenCalledWith('?filter=casi_listos'));
    expect(screen.getByRole('tab', { name: /Con feedback y multimedia/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('the Pendientes tab updates the URL, queries the backend and has its own empty state', async () => {
    vi.mocked(api.getProducts).mockResolvedValue([]);
    renderAt('/');
    await userEvent.click(screen.getByRole('tab', { name: /^Pendientes/ }));
    expect(screen.getByTestId('where')).toHaveTextContent('/?filtro=pendientes');
    await waitFor(() => expect(api.getProducts).toHaveBeenCalledWith('?filter=pendientes'));
    expect(await screen.findByText('No hay productos pendientes.')).toBeInTheDocument();
  });

  it('the legacy ?filtro=faltan_fotos bookmark selects Falta multimedia', async () => {
    renderAt('/?filtro=faltan_fotos');
    await waitFor(() => expect(api.getProducts).toHaveBeenCalledWith('?filter=falta_multimedia'));
    expect(screen.getByRole('tab', { name: /Falta multimedia/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('shows a tab-specific empty state', async () => {
    vi.mocked(api.getProducts).mockResolvedValue([]);
    renderAt('/?filtro=casi_listos');
    expect(await screen.findByText(/No hay productos con feedback y multimedia/)).toBeInTheDocument();
  });
});

describe('ASIN link in the list', () => {
  it('opens amazon.es in a new tab and does not navigate to the detail', async () => {
    renderAt('/?filtro=listos');
    const link = await screen.findByRole('link', { name: 'B0FQBYHJ17' });
    expect(link).toHaveAttribute('href', 'https://www.amazon.es/dp/B0FQBYHJ17');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    // jsdom does not follow links; the point is that the click must not bubble to the card.
    link.addEventListener('click', (e) => e.preventDefault());
    await userEvent.click(link);
    expect(screen.queryByText('detalle')).toBeNull();
    expect(screen.getByTestId('where')).toHaveTextContent('/?filtro=listos');
  });

  it('clicking the card still opens the detail', async () => {
    renderAt('/?filtro=listos');
    await userEvent.click(await screen.findByRole('link', { name: 'Cable' }));
    expect(await screen.findByText('detalle')).toBeInTheDocument();
  });
});
