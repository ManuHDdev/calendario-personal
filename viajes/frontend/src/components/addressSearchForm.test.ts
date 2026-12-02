import { describe, expect, it } from 'vitest';
import rawSource from './AddressSearch.tsx?raw';

// AddressSearch is rendered inside PlaceForm's <form>. A nested <form> is invalid HTML and
// made the search button reload the page (and Enter reach the outer form), so keep it a div.
describe('AddressSearch markup', () => {
  // Comments may legitimately mention <form>; only the code counts.
  const source = rawSource.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('does not render a <form> (it is nested in PlaceForm)', () => {
    expect(source).not.toMatch(/<form[\s>]/);
  });

  it('keeps the search button from submitting an outer form', () => {
    expect(source).not.toMatch(/type="submit"/);
  });
});
