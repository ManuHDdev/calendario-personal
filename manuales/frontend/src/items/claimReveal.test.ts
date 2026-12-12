import { describe, expect, it } from 'vitest';
import { checkClaimerName, daysAgo, revealBadgeText, type RevealedClaim } from './claimReveal';

const NOW = Date.parse('2026-12-20T12:00:00Z');
const claim = (over: Partial<RevealedClaim>): RevealedClaim => ({
  itemId: 'x',
  name: null,
  linkLabel: null,
  linkRevoked: false,
  reservedAt: '2026-12-02T11:00:00Z', // 18 days and 1 hour before NOW
  ...over,
});

describe('revealBadgeText', () => {
  it('leaves out the parts it does not have', () => {
    expect(revealBadgeText(claim({ name: 'Ana', linkLabel: 'Tía Ana' }), NOW)).toBe('Reservado por Ana · enlace «Tía Ana» · hace 18 días');
    expect(revealBadgeText(claim({ linkLabel: 'Amigos' }), NOW)).toBe('Reservado · enlace «Amigos» · hace 18 días');
    expect(revealBadgeText(claim({ name: 'Luis' }), NOW)).toBe('Reservado por Luis · hace 18 días');
    expect(revealBadgeText(claim({}), NOW)).toBe('Reservado (sin datos) · hace 18 días');
    expect(revealBadgeText(claim({ linkLabel: 'Amigos', linkRevoked: true }), NOW)).toBe('Reservado · enlace «Amigos» (revocado) · hace 18 días');
  });

  it('counts whole days', () => {
    expect(daysAgo('2026-12-19T11:00:00Z', NOW)).toBe('hace 1 día');
    expect(daysAgo('2026-12-06T12:00:00Z', NOW)).toBe('hace 14 días');
  });
});

describe('checkClaimerName (same rules as the backend)', () => {
  it('blank is no name; otherwise trimmed', () => {
    expect(checkClaimerName('   ')).toEqual({ ok: true, name: null });
    expect(checkClaimerName('  Ana María 🎁 ')).toEqual({ ok: true, name: 'Ana María 🎁' });
    expect(checkClaimerName('ñ'.repeat(60))).toEqual({ ok: true, name: 'ñ'.repeat(60) });
  });

  it('refuses long names and control, bidi or invisible characters', () => {
    for (const bad of ['x'.repeat(61), 'Ana\u0000', 'Ana\nLuis', 'Ana‮eman', 'A​na', '⁦Ana⁩', 'A﻿na', 'ㅤ']) {
      expect(checkClaimerName(bad).ok, JSON.stringify(bad)).toBe(false);
    }
  });
});
