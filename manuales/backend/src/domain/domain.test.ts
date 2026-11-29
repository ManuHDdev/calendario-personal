import { readFileSync } from 'fs';
import path from 'path';
import { describe, expect, it, vi } from 'vitest';
import { SCHEMA_SQL, ensureSchema } from '../db/ensureSchema';
import { redactUrl } from '../logRedaction';
import { buildFontCss } from '../routes/public';
import { referencedImageIds, validateContent } from './content';
import { assertFont, detectFont, detectImage, parseFamily, parseWeight } from './fileTypes';

vi.mock('../db/pool', () => ({ pool: { query: vi.fn() } }));

const strip = (sql: string) =>
  sql
    .split('\n')
    .filter((l) => !l.trim().startsWith('--'))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

describe('schema', () => {
  it('ensureSchema and infra/init.sql define exactly the same statements', () => {
    const init = readFileSync(path.resolve(__dirname, '../../../infra/init.sql'), 'utf8');
    expect(strip(init)).toBe(strip(SCHEMA_SQL));
  });
  it('is idempotent (IF NOT EXISTS everywhere)', () => {
    for (const stmt of SCHEMA_SQL.split(';').map((s) => s.trim()).filter(Boolean)) {
      expect(stmt).toMatch(/IF NOT EXISTS/);
    }
  });
  it('adds original_image_id to existing databases idempotently, without an inline constraint', () => {
    const sql = strip(SCHEMA_SQL);
    expect(sql).toContain('ALTER TABLE manual_image ADD COLUMN IF NOT EXISTS original_image_id UUID;');
    // The ALTER comes after the CREATE TABLE, so a fresh DB and an old one end up with the same column.
    expect(sql.indexOf('ADD COLUMN IF NOT EXISTS original_image_id')).toBeGreaterThan(
      sql.indexOf('CREATE TABLE IF NOT EXISTS manual_image'),
    );
    // ADD COLUMN IF NOT EXISTS ... REFERENCES can re-add the FK on every start on some Postgres versions.
    for (const stmt of SCHEMA_SQL.split(';').filter((s) => /ALTER TABLE/.test(s))) expect(stmt).not.toMatch(/REFERENCES/);
  });
  it('ensureSchema can run on every start (twice in a row) with the same statements', async () => {
    const { pool } = await import('../db/pool');
    const query = pool.query as unknown as ReturnType<typeof vi.fn>;
    query.mockReset().mockResolvedValue({ rows: [] });
    await ensureSchema();
    await ensureSchema();
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0][0]).toBe(query.mock.calls[1][0]);
    expect(query.mock.calls[0][0]).toContain('original_image_id');
  });
});

describe('content validation', () => {
  it('accepts a normal document and finds its images', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const doc = validateContent({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'T', marks: [{ type: 'bold' }] }] },
        { type: 'image', attrs: { imageId: id } },
      ],
    });
    expect([...referencedImageIds(doc)]).toEqual([id]);
  });
  it('rejects overly deep nesting', () => {
    let node: Record<string, unknown> = { type: 'paragraph' };
    for (let i = 0; i < 80; i++) node = { type: 'blockquote', content: [node] };
    expect(() => validateContent({ type: 'doc', content: [node] })).toThrow(/deeply/);
  });
  it('rejects content over 2 MB', () => {
    const text = 'x'.repeat(2 * 1024 * 1024);
    expect(() => validateContent({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })).toThrow(
      /2 MB/,
    );
  });
});

describe('magic bytes', () => {
  it('detects images', () => {
    expect(detectImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))?.mime).toBe('image/jpeg');
    expect(detectImage(Buffer.from('GIF89a......'))?.mime).toBe('image/gif');
    expect(detectImage(Buffer.from('RIFF\0\0\0\0WEBPVP8 '))?.mime).toBe('image/webp');
    expect(detectImage(Buffer.from('<svg'))).toBeNull();
  });
  it('detects fonts', () => {
    expect(detectFont(Buffer.from([0, 1, 0, 0]))).toBe('truetype');
    expect(detectFont(Buffer.from('OTTO'))).toBe('opentype');
    expect(detectFont(Buffer.from('wOFF'))).toBe('woff');
    expect(detectFont(Buffer.from('wOF2'))).toBe('woff2');
    expect(detectFont(Buffer.from('PK\x03\x04'))).toBeNull();
  });
  it('accepts a TrueType-flavoured .otf but not an OpenType .ttf', () => {
    expect(assertFont(Buffer.from([0, 1, 0, 0, 9]), 'a.otf')).toBe('truetype');
    expect(() => assertFont(Buffer.from('OTTO1234'), 'a.ttf')).toThrow();
  });
  it('validates names and weights', () => {
    expect(parseFamily('  Open   Sans ', 'x.ttf')).toBe('Open Sans');
    expect(parseFamily('', 'Lato-Regular.woff2')).toBe('Lato-Regular');
    expect(() => parseFamily('</style>', 'x.ttf')).toThrow();
    expect(parseWeight('700')).toBe(700);
    expect(() => parseWeight('750')).toThrow();
  });
});

describe('font css', () => {
  it('emits one @font-face per face', () => {
    const css = buildFontCss([
      { id: 'a', family: 'X', weight: 400, style: 'normal', format: 'woff', filename: 'a.woff', size: 1, created_at: '' },
      { id: 'b', family: 'X', weight: 700, style: 'italic', format: 'opentype', filename: 'b.otf', size: 1, created_at: '' },
    ]);
    expect(css.match(/@font-face/g)).toHaveLength(2);
    expect(css).toContain('format("opentype")');
    expect(css).toContain('font-style: italic');
  });
});

describe('log redaction', () => {
  it('hides query tokens and share secrets', () => {
    expect(redactUrl('/manuales/api/ui/images/abc?token=eyJ')).toBe('/manuales/api/ui/images/abc');
    expect(redactUrl('/manuales/api/public/SECRETSECRET/images/x')).toBe('/manuales/api/public/[redacted]/images/x');
  });
});
