import { mkdtempSync, rmSync } from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { FsFileStore } from './fileStore';

const M = '11111111-1111-4111-8111-111111111111';
const F = '22222222-2222-4222-8222-222222222222';
let dir: string;
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('FsFileStore', () => {
  it('writes, sizes and removes files, never overwriting', async () => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'manuales-'));
    const store = new FsFileStore(dir);
    await store.write(`images/${M}/${F}.png`, Buffer.from('abc'));
    expect(await store.size(`images/${M}/${F}.png`)).toBe(3);
    await expect(store.write(`images/${M}/${F}.png`, Buffer.from('x'))).rejects.toThrow();
    await store.removeDir(`images/${M}`);
    expect(await store.size(`images/${M}/${F}.png`)).toBeNull();
  });

  it('copies a file to another manual dir, never overwriting', async () => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'manuales-'));
    const store = new FsFileStore(dir);
    const M2 = '33333333-3333-4333-8333-333333333333';
    await store.write(`images/${M}/${F}.png`, Buffer.from('abc'));
    await store.copy(`images/${M}/${F}.png`, `images/${M2}/${F}.png`);
    expect(await store.size(`images/${M2}/${F}.png`)).toBe(3);
    await expect(store.copy(`images/${M}/${F}.png`, `images/${M2}/${F}.png`)).rejects.toThrow();
    await store.removeDir(`images/${M}`);
    expect(await store.size(`images/${M2}/${F}.png`)).toBe(3);
  });

  it('refuses paths that are not server-generated', () => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'manuales-'));
    const store = new FsFileStore(dir);
    for (const p of ['../etc/passwd', `images/${M}/../../x`, 'fonts/evil.ttf', `images/${M}/a.png`, '/abs']) {
      expect(() => store.resolve(p)).toThrow();
    }
  });
});
