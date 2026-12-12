import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// If any public-page code imported keycloak, this mock would be touched and the "never logs in" test fails.
const kc = vi.hoisted(() => ({ init: vi.fn(), login: vi.fn(), updateToken: vi.fn(), token: 'jwt', tokenParsed: {} }));
vi.mock('../services/keycloak', () => ({ default: kc }));

vi.mock('../services/publicApi', async (orig) => {
  const real = await orig<typeof import('../services/publicApi')>();
  return { ...real, getSharedManual: vi.fn() };
});
vi.mock('../services/api', () => ({
  listShareLinks: vi.fn(),
  createShareLink: vi.fn(),
  revokeShareLink: vi.fn().mockResolvedValue(undefined),
}));

import ShareLinks from '../components/ShareLinks';
import * as api from '../services/api';
import * as pub from '../services/publicApi';
import PublicPage from './PublicPage';

const TOKEN = 'A'.repeat(43);
const IMG = '11111111-1111-4111-8111-111111111111';

beforeEach(() => vi.clearAllMocks());

describe('PublicPage', () => {
  it('renders the shared manual read-only with token-scoped image URLs, without Keycloak', async () => {
    vi.mocked(pub.getSharedManual).mockResolvedValue({
      title: 'Cómo montar la estantería',
      kind: 'manual',
      updatedAt: '2026-11-01T10:00:00Z',
      content: {
        type: 'doc',
        content: [
          { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Paso 1' }] },
          { type: 'paragraph', content: [{ type: 'text', text: 'Atornillar', marks: [{ type: 'bold' }] }] },
          { type: 'image', attrs: { imageId: IMG } },
        ],
      },
    });
    const { container } = render(<PublicPage token={TOKEN} />);
    expect(await screen.findByRole('heading', { name: 'Cómo montar la estantería' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Atornillar').tagName).toBe('STRONG'));
    expect(screen.getByRole('heading', { name: 'Paso 1' })).toBeInTheDocument();
    const img = container.querySelector('img')!;
    expect(img.getAttribute('src')).toBe(`/manuales/api/public/${TOKEN}/images/${IMG}`);
    expect(container.querySelector('[contenteditable="true"]')).toBeNull();
    expect(pub.getSharedManual).toHaveBeenCalledWith(TOKEN);
    expect(kc.init).not.toHaveBeenCalled();
    expect(kc.login).not.toHaveBeenCalled();
    expect(document.querySelector('link#manuales-fonts')).not.toBeNull();
  });

  it('a revoked or unknown link shows a clear message', async () => {
    vi.mocked(pub.getSharedManual).mockRejectedValue(new pub.PublicApiError(404, 'Error 404'));
    render(<PublicPage token={TOKEN} />);
    expect(await screen.findByText(/no existe o ha sido revocado/)).toBeInTheDocument();
  });

  it('parses the token from the path', () => {
    expect(pub.tokenFromPath(`/manuales/p/${TOKEN}`)).toBe(TOKEN);
    expect(pub.tokenFromPath('/manuales/p/../x')).toBeNull();
    expect(pub.isPublicPath('/manuales/p/abc')).toBe(true);
    expect(pub.isPublicPath('/manuales/m/abc')).toBe(false);
  });
});

describe('ShareLinks', () => {
  it('creates a link, shows the full URL once, and revokes', async () => {
    vi.mocked(api.listShareLinks)
      .mockResolvedValueOnce([])
      .mockResolvedValue([{ id: 'l1', label: 'Para Ana', createdAt: '2026-11-01T10:00:00Z', revokedAt: null, lastUsedAt: null, active: true, allowCheck: false }]);
    vi.mocked(api.createShareLink).mockResolvedValue({
      id: 'l1',
      label: 'Para Ana',
      createdAt: '2026-11-01T10:00:00Z',
      revokedAt: null,
      lastUsedAt: null,
      active: true,
      allowCheck: false,
      token: TOKEN,
      url: `/manuales/p/${TOKEN}`,
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    render(<ShareLinks manualId="m1" onClose={() => undefined} />);
    expect(await screen.findByText('No hay enlaces activos.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Nombre del enlace'), 'Para Ana');
    await userEvent.click(screen.getByRole('button', { name: 'Crear enlace' }));

    expect(api.createShareLink).toHaveBeenCalledWith('m1', 'Para Ana', false);
    const created = await screen.findByTestId('created-link');
    expect(created.querySelector('input')!.value).toBe(`${window.location.origin}/manuales/p/${TOKEN}`);
    expect(await screen.findByText('Para Ana')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Revocar' }));
    expect(api.revokeShareLink).toHaveBeenCalledWith('l1');
    await waitFor(() => expect(screen.queryByTestId('created-link')).toBeNull());
  });

  it('does not revoke when the confirmation is cancelled', async () => {
    vi.mocked(api.listShareLinks).mockResolvedValue([
      { id: 'l2', label: '', createdAt: '2026-11-01T10:00:00Z', revokedAt: null, lastUsedAt: null, active: true, allowCheck: false },
    ]);
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<ShareLinks manualId="m1" onClose={() => undefined} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Revocar' }));
    expect(api.revokeShareLink).not.toHaveBeenCalled();
  });
});
