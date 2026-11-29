import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const kc = vi.hoisted(() => ({ token: 'jwt', updateToken: vi.fn().mockResolvedValue(true) }));
vi.mock('./keycloak', () => ({ default: kc }));

import { ApiError, KEEPALIVE_MAX_BYTES, saveManual } from './api';

const ok = () => new Response(JSON.stringify({ id: 'm', title: 't', updated_at: 'v2' }), { status: 200 });
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn().mockImplementation(async () => ok());
  vi.stubGlobal('fetch', fetchMock);
  kc.updateToken.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe('saveManual', () => {
  it('sends baseUpdatedAt and surfaces a 409 as ApiError(409)', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Conflict', updated_at: 'v3' }), { status: 409 }));
    const err = await saveManual('m', { title: 't', baseUpdatedAt: 'v1' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(409);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ title: 't', baseUpdatedAt: 'v1' });
  });

  it('a normal save is not keepalive', async () => {
    await saveManual('m', { title: 't' });
    expect(fetchMock.mock.calls[0][1].keepalive).toBeUndefined();
  });

  it('on unload, calls fetch synchronously with keepalive and the current token', () => {
    void saveManual('m', { title: 't' }, { keepalive: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0][1];
    expect(init.keepalive).toBe(true);
    expect(init.headers.Authorization).toBe('Bearer jwt');
    expect(kc.updateToken).not.toHaveBeenCalled();
  });

  it('falls back to a plain fetch when the body exceeds the keepalive limit', async () => {
    const content = { type: 'doc', text: 'x'.repeat(KEEPALIVE_MAX_BYTES) };
    await saveManual('m', { content }, { keepalive: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].keepalive).toBeUndefined();
  });

  it('retries without keepalive when the browser rejects the keepalive request', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('keepalive quota exceeded'));
    const r = await saveManual('m', { title: 't' }, { keepalive: true });
    expect(r.updated_at).toBe('v2');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1].keepalive).toBeUndefined();
  });
});
