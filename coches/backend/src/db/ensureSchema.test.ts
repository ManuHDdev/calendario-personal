import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { ensureSchema, SCHEMA_SQL } from './ensureSchema';

const normalize = (sql: string) => sql.replace(/\r\n/g, '\n').replace(/^--.*$/gm, '').replace(/\s+/g, ' ').trim();

describe('schema', () => {
  it('is the same in infra/init.sql and ensureSchema', () => {
    const init = readFileSync(path.join(__dirname, '..', '..', '..', 'infra', 'init.sql'), 'utf8');
    expect(normalize(SCHEMA_SQL)).toBe(normalize(init));
  });

  it('only has idempotent CREATE statements', async () => {
    const creates = SCHEMA_SQL.match(/^CREATE .*/gm) ?? [];
    expect(creates.length).toBeGreaterThan(0);
    for (const c of creates) expect(c).toContain('IF NOT EXISTS');
    const query = vi.fn().mockResolvedValue({});
    await ensureSchema({ query } as never);
    expect(query).toHaveBeenCalledWith(SCHEMA_SQL);
  });
});
