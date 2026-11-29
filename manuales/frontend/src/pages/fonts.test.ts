import { describe, expect, it, vi } from 'vitest';

vi.mock('../services/keycloak', () => ({ default: { token: 'jwt', tokenParsed: {}, updateToken: vi.fn() } }));

import { guessFontMeta } from './FontsPage';

describe('guessFontMeta', () => {
  it.each([
    ['Lato-Regular.ttf', { family: 'Lato', weight: 400, style: 'normal' }],
    ['Lato-BoldItalic.woff2', { family: 'Lato', weight: 700, style: 'italic' }],
    ['OpenSans-SemiBold.otf', { family: 'OpenSans', weight: 600, style: 'normal' }],
    ['Roboto_Light.woff', { family: 'Roboto', weight: 300, style: 'normal' }],
    ['Mi Fuente.ttf', { family: 'Mi Fuente', weight: 400, style: 'normal' }],
    ['Inter-Black.woff2', { family: 'Inter', weight: 900, style: 'normal' }],
  ])('%s', (name, expected) => {
    expect(guessFontMeta(name)).toEqual(expected);
  });
});
