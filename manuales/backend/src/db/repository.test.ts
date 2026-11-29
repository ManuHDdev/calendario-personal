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

describe('PgManualRepository image originals', () => {
  it('stores originalImageId as the 6th parameter and maps original_image_id back', async () => {
    const calls: unknown[][] = [];
    const pool = {
      query: async (_sql: string, params: unknown[]) => {
        calls.push(params);
        return { rows: [{ id: 'c', manual_id: 'm', filename: 'c.png', mime: 'image/png', size: '1', created_at: new Date(0), original_image_id: 'o' }] };
      },
    } as unknown as Pool;
    const row = await new PgManualRepository(pool).addImage({ ...img, id: 'c', originalImageId: 'o' });
    expect(calls[0][5]).toBe('o');
    expect(row.original_image_id).toBe('o');
  });

  it('an upload without an original stores NULL', async () => {
    const calls: unknown[][] = [];
    const pool = {
      query: async (_sql: string, params: unknown[]) => {
        calls.push(params);
        return { rows: [{ id: 'i', manual_id: 'm', filename: 'i.png', mime: 'image/png', size: 1, created_at: new Date(0), original_image_id: null }] };
      },
    } as unknown as Pool;
    const row = await new PgManualRepository(pool).addImage(img);
    expect(calls[0][5]).toBeNull();
    expect(row.original_image_id).toBeNull();
  });
});
