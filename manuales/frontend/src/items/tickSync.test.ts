import { describe, expect, it } from 'vitest';
import { TickTracker, withFlag } from './tickSync';

describe('withFlag', () => {
  it('sets and clears one item without mutating the input', () => {
    const base = { a: true as const };
    expect(withFlag(base, 'b', true)).toEqual({ a: true, b: true });
    expect(withFlag(base, 'a', false)).toEqual({});
    expect(base).toEqual({ a: true });
  });
});

describe('TickTracker', () => {
  it('only the latest tick of an item settles it; other items are independent', () => {
    const t = new TickTracker();
    const b1 = t.begin('b', true);
    const c1 = t.begin('c', true);
    const b2 = t.begin('b', false);
    expect(t.finish('b', b1)).toBe(false); // superseded by b2
    expect(t.finish('c', c1)).toBe(true);
    expect(t.finish('b', b2)).toBe(true);
    expect(t.finish('b', b2)).toBe(false); // already settled
  });

  it('overlays in-flight ticks on a full map from the server', () => {
    const t = new TickTracker();
    const s = t.begin('b', true);
    t.begin('a', false);
    expect(t.overlay({ a: true, c: true })).toEqual({ b: true, c: true });
    t.finish('b', s);
    expect(t.overlay({ a: true })).toEqual({});
  });
});
