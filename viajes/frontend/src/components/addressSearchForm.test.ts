import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// AddressSearch is rendered inside PlaceForm's <form>. A nested <form> is invalid HTML and
// made the search button reload the page (and Enter reach the outer form), so keep it a div.
describe('AddressSearch markup', () => {
  // Comments may legitimately mention <form>; only the code counts.
  const source = readFileSync(new URL('./AddressSearch.tsx', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

  it('does not render a <form> (it is nested in PlaceForm)', () => {
    expect(source).not.toMatch(/<form[\s>]/);
  });

  it('keeps the search button from submitting an outer form', () => {
    expect(source).not.toMatch(/type="submit"/);
  });
});
