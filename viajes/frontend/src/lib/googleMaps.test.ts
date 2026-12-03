import { describe, expect, it } from 'vitest';
import { googleMapsUrl } from './googleMaps';

describe('googleMapsUrl', () => {
  it('searches by name centred on the coordinates', () => {
    expect(googleMapsUrl({ name: 'Sagrada Familia', lat: 41.4036, lng: 2.1744 })).toBe(
      'https://www.google.com/maps/search/Sagrada%20Familia/@41.4036,2.1744,17z',
    );
  });

  it('encodes accents, ampersands, hashes and slashes', () => {
    const url = googleMapsUrl({ name: 'Café & Bar #1 / Ñoño', lat: 1, lng: 2 })!;
    expect(url).toContain('/search/Caf%C3%A9%20%26%20Bar%20%231%20%2F%20%C3%91o%C3%B1o/@1,2,17z');
  });

  it('falls back to coordinates for empty or whitespace names', () => {
    const expected = 'https://www.google.com/maps/search/?api=1&query=10.5,-20.25';
    expect(googleMapsUrl({ name: '', lat: 10.5, lng: -20.25 })).toBe(expected);
    expect(googleMapsUrl({ name: '  \n\t ', lat: 10.5, lng: -20.25 })).toBe(expected);
    expect(googleMapsUrl({ name: null, lat: 10.5, lng: -20.25 })).toBe(expected);
    expect(googleMapsUrl({ lat: 10.5, lng: -20.25 })).toBe(expected);
  });

  it('returns null for invalid coordinates', () => {
    expect(googleMapsUrl({ name: 'x', lat: NaN, lng: 0 })).toBeNull();
    expect(googleMapsUrl({ name: 'x', lat: 0, lng: Infinity })).toBeNull();
    expect(googleMapsUrl({ name: 'x', lat: 90.1, lng: 0 })).toBeNull();
    expect(googleMapsUrl({ name: 'x', lat: 0, lng: -180.5 })).toBeNull();
    expect(googleMapsUrl({ name: 'x', lat: undefined as unknown as number, lng: 0 })).toBeNull();
    expect(googleMapsUrl({ name: 'x', lat: '1' as unknown as number, lng: 0 })).toBeNull();
  });

  it('accepts boundary coordinates', () => {
    expect(googleMapsUrl({ name: '', lat: -90, lng: 180 })).toBe('https://www.google.com/maps/search/?api=1&query=-90,180');
  });

  it('collapses whitespace and trims the name', () => {
    expect(googleMapsUrl({ name: '  Plaza   Mayor \n ', lat: 0, lng: 0 })).toBe(
      'https://www.google.com/maps/search/Plaza%20Mayor/@0,0,17z',
    );
  });

  it('cuts very long names to 100 characters', () => {
    const url = googleMapsUrl({ name: 'a'.repeat(300), lat: 0, lng: 0 })!;
    expect(url).toContain(`/search/${'a'.repeat(100)}/@`);
    expect(url).not.toContain('a'.repeat(101));
  });

  it('rounds coordinates to 6 decimals without NaN/undefined/negative zero', () => {
    const url = googleMapsUrl({ name: 'x', lat: 41.40361234567, lng: -0.0000001 })!;
    expect(url).toBe('https://www.google.com/maps/search/x/@41.403612,0,17z');
    expect(url).not.toMatch(/NaN|undefined|-0,/);
  });
});
