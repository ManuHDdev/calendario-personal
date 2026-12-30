import { describe, it, expect } from 'vitest';
import { sanitizeFontFamily, buildFontCss } from './public';
import type { FontRow } from '../domain/types';

describe('sanitizeFontFamily', () => {
  it('keeps letters, digits, spaces, hyphen and underscore', () => {
    expect(sanitizeFontFamily('Open Sans_2-Bold')).toBe('Open Sans_2-Bold');
  });

  it('strips any character that could break out of the CSS string or rule', () => {
    const out = sanitizeFontFamily('Evil"; } body{display:none} .x{content:"');
    expect(out).not.toMatch(/["{};:.@]/);
    expect(out).toMatch(/^[A-Za-z0-9 _-]*$/);
  });

  it('falls back to a safe name when nothing allowed remains', () => {
    expect(sanitizeFontFamily('"{}:;')).toBe('Font');
  });
});

describe('buildFontCss', () => {
  it('never lets a malicious family inject extra CSS', () => {
    const font: FontRow = {
      id: 'abc',
      family: 'X"; } body { display:none } @import "evil',
      weight: 400,
      style: 'normal',
      format: 'woff2',
      filename: 'f.woff2',
      size: 1,
      created_at: '2026-01-01',
    };

    const css = buildFontCss([font]);

    // Exactly one @font-face block — no injected extra rules.
    expect(css.match(/@font-face/g)?.length).toBe(1);
    expect(css).not.toContain('display:none');
    expect(css).not.toContain('@import');
    // The family stays a single quoted token made only of the allowed charset.
    expect(css).toMatch(/font-family: "[A-Za-z0-9 _-]*";/);
  });
});
