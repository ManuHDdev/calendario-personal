import type { Pool } from 'pg';
import { describe, expect, it } from 'vitest';
import { HttpError } from '../errors';
import { PgManualRepository } from './repository';

const poolThrowing = (err: unknown) => ({ query: async () => Promise.reject(err) }) as unknown as Pool;
const img = { id: 'i', manualId: 'm', filename: 'i.png', mime: 'image/png', size: 1 };

describe('PgManualRepository.addImage', () => {
  it('maps a foreign key violation (manual deleted mid-upload) to a 404', async () => {
    const err = await new PgManualRepository(poolThrowing({ code: '23503' })).addImage(img).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).statusCode).toBe(404);
  });

  it('rethrows any other database error unchanged', async () => {
    const original = Object.assign(new Error('boom'), { code: '57P01' });
    await expect(new PgManualRepository(poolThrowing(original)).addImage(img)).rejects.toBe(original);
  });
});
