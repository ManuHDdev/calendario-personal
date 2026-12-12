import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../services/keycloak', () => ({ default: { init: vi.fn(), login: vi.fn(), token: 'jwt', tokenParsed: {} } }));
vi.mock('../services/publicApi', async (orig) => {
  const real = await orig<typeof import('../services/publicApi')>();
  return { ...real, getSharedManual: vi.fn() };
});

import * as pub from '../services/publicApi';
import PublicPage from './PublicPage';

const TOKEN = 'A'.repeat(43);
const link = (href: string, extra: Record<string, unknown> = {}) => ({ type: 'link', attrs: { href, ...extra } });

describe('PublicPage links', () => {
  it('renders safe links as new-tab noopener links and never a javascript: href', async () => {
    vi.mocked(pub.getSharedManual).mockResolvedValue({
      kind: 'manual',
      title: 'Con enlaces',
      updatedAt: '2026-11-01T10:00:00Z',
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Web del fabricante', marks: [link('https://example.com/manual', { target: '_self', rel: 'opener' })] }],
          },
          { type: 'paragraph', content: [{ type: 'text', text: 'Escríbenos', marks: [link('mailto:soporte@example.com')] }] },
          // Never stored by the backend; the viewer must still neutralise it.
          { type: 'paragraph', content: [{ type: 'text', text: 'Trampa', marks: [link('javascript:alert(1)')] }] },
        ],
      },
    });
    const { container } = render(<PublicPage token={TOKEN} />);
    await waitFor(() => expect(screen.getByText('Web del fabricante').closest('a')).not.toBeNull());
    const web = screen.getByText('Web del fabricante').closest('a')!;
    expect(web.getAttribute('href')).toBe('https://example.com/manual');
    expect(web.getAttribute('target')).toBe('_blank');
    expect(web.getAttribute('rel')).toBe('noopener noreferrer nofollow');
    expect(screen.getByText('Escríbenos').closest('a')!.getAttribute('href')).toBe('mailto:soporte@example.com');
    expect(screen.getByText('Trampa')).toBeInTheDocument();
    for (const a of container.querySelectorAll('a')) expect(a.getAttribute('href') ?? '').not.toMatch(/javascript/i);
  });
});
