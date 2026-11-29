import { describe, expect, it } from 'vitest';
import { customFontOptions, ensureFontStylesheet } from './fonts';
import {
  cssFamily,
  fontSizeToPt,
  parseFontSize,
  safeColor,
  safeFontFamily,
  safeFontSize,
  stepFontSize,
} from './textStyle';

describe('parseFontSize', () => {
  it.each([
    ['12', '12pt'],
    ['13.5', '13.5pt'],
    ['10,5', '10.5pt'],
    [' 18 pt ', '18pt'],
    ['16px', '16px'],
    ['72PT', '72pt'],
    [9, '9pt'],
    ['1', '1pt'],
    ['400', '400pt'],
    ['11.256', '11.26pt'],
  ])('%s -> %s', (input, out) => {
    expect(parseFontSize(input)).toBe(out);
  });

  it.each(['', 'abc', '0', '0.5', '401', '-3', '12em', '12pt; color:red', '1e3', null, undefined])('rejects %s', (input) => {
    expect(parseFontSize(input as string)).toBeNull();
  });
});

describe('fontSizeToPt / stepFontSize', () => {
  it('reads stored sizes back as pt', () => {
    expect(fontSizeToPt('18pt')).toBe(18);
    expect(fontSizeToPt('16px')).toBe(12);
    expect(fontSizeToPt(null)).toBeNull();
    expect(fontSizeToPt('large')).toBeNull();
  });
  it('steps through presets like Word', () => {
    expect(stepFontSize(12, 1)).toBe(14);
    expect(stepFontSize(13, 1)).toBe(14);
    expect(stepFontSize(12, -1)).toBe(11);
    expect(stepFontSize(72, 1)).toBe(84);
    expect(stepFontSize(8, -1)).toBe(7);
    expect(stepFontSize(1, -1)).toBe(1);
  });
});

describe('sanitizers (stored content is rendered on the public page)', () => {
  it('only lets through plain values', () => {
    expect(safeFontSize('12pt')).toBe('12pt');
    expect(safeFontSize('12pt; background:url(x)')).toBeNull();
    expect(safeFontFamily('"Mi Fuente", sans-serif')).toBe('"Mi Fuente", sans-serif');
    expect(safeFontFamily('x; background: url(https://evil)')).toBeNull();
    expect(safeFontFamily('expression(alert(1))')).toBeNull();
    expect(safeColor('#ff0000')).toBe('#ff0000');
    expect(safeColor('red;position:fixed')).toBeNull();
    expect(safeColor('rgb(1,2,3)')).toBeNull();
  });
  it('quotes families with spaces', () => {
    expect(cssFamily('Lato')).toBe('Lato');
    expect(cssFamily('Mi Fuente')).toBe('"Mi Fuente"');
  });
  it('quotes families that are not valid CSS identifiers or that are CSS keywords', () => {
    expect(cssFamily('2Peas')).toBe('"2Peas"');
    expect(cssFamily('-2x')).toBe('"-2x"');
    expect(cssFamily('Ñandú')).toBe('"Ñandú"');
    expect(cssFamily('serif')).toBe('"serif"');
    expect(cssFamily('Inherit')).toBe('"Inherit"');
    expect(cssFamily('Open_Sans-2')).toBe('Open_Sans-2');
    // The resulting stack is still accepted by the content sanitizer.
    expect(safeFontFamily(`${cssFamily('2Peas')}, sans-serif`)).toBe('"2Peas", sans-serif');
  });
  it('the font picker value for a digit-leading family parses as a real font-family', () => {
    const [opt] = customFontOptions([{ family: '2Peas' }]);
    expect(opt.value).toBe('"2Peas", sans-serif');
    const el = document.createElement('span');
    el.style.fontFamily = opt.value;
    expect(el.style.fontFamily).not.toBe('');
  });
});

describe('font picker helpers', () => {
  it('lists each uploaded family once, sorted', () => {
    const opts = customFontOptions([{ family: 'Zeta' }, { family: 'Alfa Uno' }, { family: 'Zeta' }]);
    expect(opts.map((o) => o.label)).toEqual(['Alfa Uno', 'Zeta']);
    expect(opts[0].value).toBe('"Alfa Uno", sans-serif');
    expect(opts.every((o) => o.custom)).toBe(true);
  });
  it('adds the fonts.css link once and cache-busts it on reload', () => {
    ensureFontStylesheet();
    ensureFontStylesheet();
    const links = document.querySelectorAll('link#manuales-fonts');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('/manuales/api/fonts.css');
    ensureFontStylesheet(document, true);
    expect(links[0].getAttribute('href')).toMatch(/^\/manuales\/api\/fonts\.css\?v=\d+$/);
  });
});
