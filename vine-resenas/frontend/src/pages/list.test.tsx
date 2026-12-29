import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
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

import ArchiveRedirect from '../components/ArchiveRedirect';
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
  const navigate = useNavigate();
  return (
    <>
      <p data-testid="where">{`${l.pathname}${l.search}`}</p>
      <button type="button" onClick={() => navigate(-1)}>atrás</button>
    </>
  );
}

const renderAt = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Where />
      <Routes>
        <Route path="/" element={<ListPage />} />
        <Route path="/publicados" element={<ArchiveRedirect />} />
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
    chips: {
      estado: { activos: 12, pendiente: 7, listo: 0, resena_generada: 1, en_espera: 3, publicado: 9 },
      contenido: { cualquiera: 12, sin_multimedia: 2, sin_feedback: 4, completo: 5 },
    },
  });
});

const row = (name: 'Estado' | 'Contenido') => within(screen.getByRole('group', { name }));
const chip = (name: 'Estado' | 'Contenido', label: RegExp) => row(name).getByRole('button', { name: label });
const where = () => screen.getByTestId('where').textContent;

describe('combined filters live in the URL', () => {
  it('defaults to Activos / Cualquiera', async () => {
    renderAt('/');
    await waitFor(() => expect(api.getProducts).toHaveBeenCalledWith(''));
    expect(chip('Estado', /^Activos/)).toHaveAttribute('aria-pressed', 'true');
    expect(chip('Contenido', /^Cualquiera/)).toHaveAttribute('aria-pressed', 'true');
  });

  it('restores a combination from the URL and asks the list and the counts for it', async () => {
    renderAt('/?estado=publicado&contenido=sin_multimedia&q=cable');
    const query = '?estado=publicado&contenido=sin_multimedia&q=cable';
    await waitFor(() => expect(api.getProducts).toHaveBeenCalledWith(query));
    expect(api.getCounts).toHaveBeenCalledWith(query);
    expect(chip('Estado', /^Publicado/)).toHaveAttribute('aria-pressed', 'true');
    expect(chip('Contenido', /^Sin multimedia/)).toHaveAttribute('aria-pressed', 'true');
  });

  it('crosses both rows, keeping the search, and Back returns to the previous combination', async () => {
    renderAt('/?q=cable');
    await userEvent.click(chip('Estado', /^Pendiente/));
    await userEvent.click(chip('Contenido', /^Completo/));
    expect(where()).toBe('/?q=cable&estado=pendiente&contenido=completo');
    await waitFor(() => expect(api.getProducts).toHaveBeenLastCalledWith('?estado=pendiente&contenido=completo&q=cable'));

    await userEvent.click(screen.getByRole('button', { name: 'atrás' }));
    expect(where()).toBe('/?q=cable&estado=pendiente');
    expect(chip('Contenido', /^Cualquiera/)).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(chip('Estado', /^Activos/));
    expect(where()).toBe('/?q=cable');
  });

  it('every chip shows its own count', async () => {
    renderAt('/');
    expect(await row('Estado').findByRole('button', { name: 'Activos (12)' })).toBeInTheDocument();
    for (const name of ['Pendiente (7)', 'Listo (0)', 'Reseña generada (1)', 'En espera (3)', 'Publicado (9)']) {
      expect(row('Estado').getByRole('button', { name })).toBeInTheDocument();
    }
    for (const name of ['Cualquiera (12)', 'Sin multimedia (2)', 'Sin feedback o estrellas (4)', 'Completo (5)']) {
      expect(row('Contenido').getByRole('button', { name })).toBeInTheDocument();
    }
  });

  it('shows an empty state for the combination', async () => {
    vi.mocked(api.getProducts).mockResolvedValue([]);
    renderAt('/?estado=listo&contenido=sin_feedback');
    expect(await screen.findByText('No hay productos listos sin feedback o sin estrellas.')).toBeInTheDocument();
  });
});

describe('old URLs', () => {
  it('rewrites a ?filtro= bookmark in place', async () => {
    renderAt('/?filtro=casi_listos&q=cable');
    await waitFor(() => expect(where()).toBe('/?q=cable&estado=pendiente&contenido=completo'));
    expect(api.getProducts).toHaveBeenCalledWith('?estado=pendiente&contenido=completo&q=cable');
    expect(api.getProducts).not.toHaveBeenCalledWith('?q=cable');
  });

  it('sends /publicados to the Publicado state', async () => {
    renderAt('/publicados');
    await waitFor(() => expect(api.getProducts).toHaveBeenCalledWith('?estado=publicado'));
    expect(where()).toBe('/?estado=publicado');
    expect(chip('Estado', /^Publicado/)).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('ASIN link in the list', () => {
  it('opens amazon.es in a new tab and does not navigate to the detail', async () => {
    renderAt('/?estado=listo');
    const link = await screen.findByRole('link', { name: 'B0FQBYHJ17' });
    expect(link).toHaveAttribute('href', 'https://www.amazon.es/dp/B0FQBYHJ17');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    // jsdom does not follow links; the point is that the click must not bubble to the card.
    link.addEventListener('click', (e) => e.preventDefault());
    await userEvent.click(link);
    expect(screen.queryByText('detalle')).toBeNull();
    expect(screen.getByTestId('where')).toHaveTextContent('/?estado=listo');
  });

  it('clicking the card still opens the detail', async () => {
    renderAt('/?estado=listo');
    await userEvent.click(await screen.findByRole('link', { name: 'Cable' }));
    expect(await screen.findByText('detalle')).toBeInTheDocument();
  });
});
