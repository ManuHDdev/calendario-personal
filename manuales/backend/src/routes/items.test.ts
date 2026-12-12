import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app';
import { FakeRepo, FakeStore } from '../testing/fakes';
import type { Hook } from './deps';
import type { PublicRateLimits } from './public';

const UI = '/manuales/api/ui';
const PUB = '/manuales/api/public';
const A = 'aaaaaaaa-1111-4111-8111-111111111111';
const B = 'bbbbbbbb-2222-4222-9222-222222222222';
const GONE = 'cccccccc-3333-4333-a333-333333333333';

const roleHook =
  (allowed: string[]): Hook =>
  async (request, reply) => {
    const role = request.headers['x-role'] as string | undefined;
    if (!role) {
      reply.code(401).send({ error: 'Unauthorized' });
      return;
    }
    if (!allowed.includes(role)) reply.code(403).send({ error: 'Forbidden' });
  };
const admin = { 'x-role': 'manuales_admin' };
const invitado = { 'x-role': 'manuales_invitado' };

let app: FastifyInstance;
let repo: FakeRepo;

async function build(publicLimits?: PublicRateLimits) {
  repo = new FakeRepo();
  const READ = ['admin', 'manuales_admin', 'manuales_invitado'];
  const WRITE = ['admin', 'manuales_admin'];
  app = await buildApp(
    { repo, store: new FakeStore(), auth: { read: roleHook(READ), readMedia: roleHook(READ), write: roleHook(WRITE) } },
    { publicLimits },
  );
}
beforeEach(() => build());
afterEach(() => app.close());

const card = (itemId: string, text = 'Algo') => ({
  type: 'itemCard',
  attrs: { itemId },
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});
const listDoc = (...ids: string[]) => ({ type: 'doc', content: ids.map((id) => card(id)) });

async function newManual(kind?: string, ids: string[] = [A, B]) {
  const res = await app.inject({ method: 'POST', url: `${UI}/manuals`, headers: admin, payload: { title: 'Lista', ...(kind && { kind }) } });
  expect(res.statusCode).toBe(201);
  const { id } = res.json() as { id: string };
  const put = await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}`, headers: admin, payload: { content: listDoc(...ids) } });
  expect(put.statusCode).toBe(200);
  return id;
}
async function share(manualId: string, opts: { allowCheck?: boolean } = {}) {
  const res = await app.inject({ method: 'POST', url: `${UI}/manuals/${manualId}/share-links`, headers: admin, payload: opts });
  expect(res.statusCode).toBe(201);
  return res.json() as { id: string; token: string; allowCheck: boolean };
}
const claim = (token: string, itemId: string) => app.inject({ method: 'POST', url: `${PUB}/${token}/items/${itemId}/claim` });
const release = (token: string, itemId: string, secret?: string, via: 'header' | 'body' = 'header') =>
  app.inject({
    method: 'DELETE',
    url: `${PUB}/${token}/items/${itemId}/claim`,
    ...(secret !== undefined && (via === 'header' ? { headers: { 'x-claim-secret': secret } } : { payload: { claimSecret: secret } })),
  });
const pubCheck = (token: string, itemId: string, checked: boolean) =>
  app.inject({ method: 'PUT', url: `${PUB}/${token}/items/${itemId}/check`, payload: { checked } });
const ownerCheck = (manualId: string, itemId: string, checked: boolean, headers = admin) =>
  app.inject({ method: 'PUT', url: `${UI}/manuals/${manualId}/items/${itemId}/check`, headers, payload: { checked } });

describe('manual kind', () => {
  it('defaults to "manual", is validated, and is listed', async () => {
    const plain = await newManual();
    const gifts = await newManual('gift_list');
    const bad = await app.inject({ method: 'POST', url: `${UI}/manuals`, headers: admin, payload: { kind: 'wishlist' } });
    expect(bad.statusCode).toBe(400);
    const list = (await app.inject({ method: 'GET', url: `${UI}/manuals`, headers: admin })).json() as { id: string; kind: string }[];
    expect(Object.fromEntries(list.map((m) => [m.id, m.kind]))).toEqual({ [plain]: 'manual', [gifts]: 'gift_list' });
  });

  it('changes kind (writers only) without bumping updated_at, so content saves keep their base', async () => {
    const id = await newManual();
    const before = (await app.inject({ method: 'GET', url: `${UI}/manuals/${id}`, headers: admin })).json() as { updated_at: string };
    expect((await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}/kind`, headers: invitado, payload: { kind: 'checklist' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}/kind`, headers: admin, payload: { kind: 'nope' } })).statusCode).toBe(400);
    const ok = await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}/kind`, headers: admin, payload: { kind: 'checklist' } });
    expect(ok.json()).toEqual({ id, kind: 'checklist' });
    const after = (await app.inject({ method: 'GET', url: `${UI}/manuals/${id}`, headers: admin })).json() as { updated_at: string; kind: string };
    expect(after).toMatchObject({ kind: 'checklist', updated_at: before.updated_at });
    const save = await app.inject({
      method: 'PUT',
      url: `${UI}/manuals/${id}`,
      headers: admin,
      payload: { content: listDoc(A), baseUpdatedAt: before.updated_at },
    });
    expect(save.statusCode).toBe(200);
    expect((await app.inject({ method: 'PUT', url: `${UI}/manuals/00000000-0000-4000-8000-000000000000/kind`, headers: admin, payload: { kind: 'manual' } })).statusCode).toBe(404);
  });
});

describe('gift list reservations', () => {
  it('claim -> 409 for the next one -> wrong secret rejected -> right secret releases -> claim again', async () => {
    const id = await newManual('gift_list');
    const { token } = await share(id);
    const first = await claim(token, A);
    expect(first.statusCode).toBe(201);
    expect(first.headers['cache-control']).toBe('no-store');
    const { claimSecret } = first.json() as { claimSecret: string };
    expect(claimSecret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // Only the hash is stored.
    expect(JSON.stringify([...repo.claims.values()])).not.toContain(claimSecret);

    const second = await claim(token, A);
    expect(second.statusCode).toBe(409);
    expect(second.json()).toMatchObject({ message: 'Alguien se te ha adelantado' });

    const view = (await app.inject({ method: 'GET', url: `${PUB}/${token}` })).json() as Record<string, unknown>;
    expect(view).toMatchObject({ kind: 'gift_list', claims: { [A]: true } });
    expect(JSON.stringify(view)).not.toContain(claimSecret);
    expect((await app.inject({ method: 'GET', url: `${PUB}/${token}/state` })).json()).toEqual({ kind: 'gift_list', claims: { [A]: true } });

    expect((await release(token, A, 'X'.repeat(43))).statusCode).toBe(403);
    expect((await release(token, A, 'garbage')).statusCode).toBe(403);
    expect((await release(token, A)).statusCode).toBe(403);
    expect((await release(token, B, claimSecret)).statusCode).toBe(404);
    expect((await release(token, A, claimSecret, 'body')).statusCode).toBe(204);
    expect((await app.inject({ method: 'GET', url: `${PUB}/${token}/state` })).json()).toEqual({ kind: 'gift_list', claims: {} });

    const again = await claim(token, A);
    expect(again.statusCode).toBe(201);
    expect((await release(token, A, (again.json() as { claimSecret: string }).claimSecret, 'header')).statusCode).toBe(204);
  });

  it('claims are shared by every link of the manual', async () => {
    const id = await newManual('gift_list');
    const a = await share(id);
    const b = await share(id);
    await claim(a.token, A);
    expect((await claim(b.token, A)).statusCode).toBe(409);
    expect((await app.inject({ method: 'GET', url: `${PUB}/${b.token}/state` })).json()).toMatchObject({ claims: { [A]: true } });
  });

  it('404 for an item not in the content, a non-uuid id, or a manual that is not a gift list', async () => {
    const id = await newManual('gift_list');
    const { token } = await share(id);
    expect((await claim(token, GONE)).statusCode).toBe(404);
    expect((await claim(token, 'nope')).statusCode).toBe(404);
    const plain = await newManual('manual');
    const p = await share(plain);
    expect((await claim(p.token, A)).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `${PUB}/${p.token}` })).json()).not.toHaveProperty('claims');
  });

  it('a claim on an item later removed from the content is ignored', async () => {
    const id = await newManual('gift_list');
    const { token } = await share(id);
    await claim(token, A);
    await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}`, headers: admin, payload: { content: listDoc(B) } });
    expect((await app.inject({ method: 'GET', url: `${PUB}/${token}/state` })).json()).toEqual({ kind: 'gift_list', claims: {} });
  });

  it('revoked and unknown tokens get the same 404 on every item route', async () => {
    const id = await newManual('gift_list');
    const link = await share(id);
    const { claimSecret } = (await claim(link.token, A)).json() as { claimSecret: string };
    await app.inject({ method: 'DELETE', url: `${UI}/share-links/${link.id}`, headers: admin });
    const responses = [
      await claim(link.token, B),
      await release(link.token, A, claimSecret),
      await app.inject({ method: 'GET', url: `${PUB}/${link.token}/state` }),
      await pubCheck(link.token, A, true),
      await claim('Z'.repeat(43), A),
    ];
    for (const r of responses) expect(r.statusCode).toBe(404);
    expect(new Set(responses.map((r) => r.body)).size).toBe(1);
  });

  it('the owner never sees reservations, not even after switching the kind away and back', async () => {
    const id = await newManual('gift_list');
    const { token } = await share(id);
    await claim(token, A);
    const ownerBodies = async () =>
      [
        await app.inject({ method: 'GET', url: `${UI}/manuals`, headers: admin }),
        await app.inject({ method: 'GET', url: `${UI}/manuals/${id}`, headers: admin }),
        await app.inject({ method: 'GET', url: `${UI}/manuals/${id}/checks`, headers: admin }),
        await app.inject({ method: 'GET', url: `${UI}/manuals/${id}/share-links`, headers: admin }),
        await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}`, headers: admin, payload: { title: 'x' } }),
      ].map((r) => r.body);
    for (const kind of ['gift_list', 'checklist', 'manual', 'gift_list']) {
      await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}/kind`, headers: admin, payload: { kind } });
      const bodies = await ownerBodies();
      for (const body of bodies) expect(body).not.toMatch(/claim|reserv/i);
      // The checks endpoint never reports a gift reservation as anything.
      expect(JSON.parse(bodies[2])).toEqual({ checks: {} });
    }
    // Under another kind the stored claim is hidden from link holders too, and comes back unchanged.
    await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}/kind`, headers: admin, payload: { kind: 'checklist' } });
    expect((await app.inject({ method: 'GET', url: `${PUB}/${token}/state` })).json()).toEqual({ kind: 'checklist', checks: {}, canCheck: false });
    await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}/kind`, headers: admin, payload: { kind: 'gift_list' } });
    expect((await app.inject({ method: 'GET', url: `${PUB}/${token}/state` })).json()).toEqual({ kind: 'gift_list', claims: { [A]: true } });
  });

  it('the owner can wipe all reservations without learning which', async () => {
    const id = await newManual('gift_list');
    const { token } = await share(id);
    await claim(token, A);
    expect((await app.inject({ method: 'DELETE', url: `${UI}/manuals/${id}/claims`, headers: invitado })).statusCode).toBe(403);
    const res = await app.inject({ method: 'DELETE', url: `${UI}/manuals/${id}/claims`, headers: admin });
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expect((await claim(token, A)).statusCode).toBe(201);
  });

  it('deleting the manual removes its claims', async () => {
    const id = await newManual('gift_list');
    const { token } = await share(id);
    await claim(token, A);
    await app.inject({ method: 'DELETE', url: `${UI}/manuals/${id}`, headers: admin });
    expect(repo.claims.size).toBe(0);
  });

  it('item writes have their own, tighter per-IP limit', async () => {
    await app.close();
    await build({ max: 1000, windowMs: 60_000, maxFailures: 100, failureWindowMs: 60_000, maxWrites: 3, writeWindowMs: 60_000 });
    const id = await newManual('gift_list');
    const { token } = await share(id);
    const s1 = (await claim(token, A)).json() as { claimSecret: string };
    await release(token, A, s1.claimSecret);
    await claim(token, A);
    expect((await claim(token, B)).statusCode).toBe(429);
    // Reads are not affected.
    expect((await app.inject({ method: 'GET', url: `${PUB}/${token}/state` })).statusCode).toBe(200);
    // Another client still can write.
    expect((await app.inject({ method: 'POST', url: `${PUB}/${token}/items/${B}/claim`, remoteAddress: '203.0.113.9' })).statusCode).toBe(201);
  });

  it('checklist ticks have their own, looser budget, separate from gift writes', async () => {
    await app.close();
    await build({
      max: 1000, windowMs: 60_000, maxFailures: 100, failureWindowMs: 60_000,
      maxWrites: 2, writeWindowMs: 60_000, maxTicks: 6, tickWindowMs: 60_000,
    });
    const gifts = await newManual('gift_list');
    const { token: giftToken } = await share(gifts);
    const list = await newManual('checklist');
    const { token } = await share(list, { allowCheck: true });
    // More ticks than the gift-write budget all pass (one NAT IP, a long checklist).
    for (let i = 0; i < 6; i++) expect((await pubCheck(token, i % 2 ? A : B, i % 4 < 2)).statusCode).toBe(200);
    expect((await pubCheck(token, A, true)).statusCode).toBe(429);
    // Ticking used none of the gift budget.
    expect((await claim(giftToken, A)).statusCode).toBe(201);
    expect((await claim(giftToken, B)).statusCode).toBe(201);
    expect((await claim(giftToken, A)).statusCode).toBe(429);
  });

  it('the default tick budget is at least 10x the gift-write budget', async () => {
    const { DEFAULT_PUBLIC_LIMITS } = await import('./public');
    expect(DEFAULT_PUBLIC_LIMITS.maxWrites).toBe(30);
    expect(DEFAULT_PUBLIC_LIMITS.maxTicks).toBeGreaterThanOrEqual(300);
  });
});

describe('CORS', () => {
  it('a cross-origin release may send X-Claim-Secret (preflight allows it)', async () => {
    await app.close();
    repo = new FakeRepo();
    const deny: Hook = async (_req, reply) => {
      reply.code(401).send({ error: 'Unauthorized' });
    };
    app = await buildApp({ repo, store: new FakeStore(), auth: { read: deny, readMedia: deny, write: deny } }, { corsOrigins: ['https://example.test'] });
    const res = await app.inject({
      method: 'OPTIONS',
      url: `${PUB}/${'T'.repeat(43)}/items/${A}/claim`,
      headers: {
        origin: 'https://example.test',
        'access-control-request-method': 'DELETE',
        'access-control-request-headers': 'x-claim-secret',
      },
    });
    expect(res.statusCode).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('https://example.test');
    expect(String(res.headers['access-control-allow-headers']).toLowerCase().split(/,\s*/)).toContain('x-claim-secret');
  });
});

describe('checklists', () => {
  it('the owner ticks and unticks, sees the state, and invitado can read but not tick', async () => {
    const id = await newManual('checklist');
    expect((await ownerCheck(id, A, true)).json()).toEqual({ checks: { [A]: true } });
    expect((await ownerCheck(id, A, true, invitado)).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: `${UI}/manuals/${id}/checks`, headers: invitado })).json()).toEqual({ checks: { [A]: true } });
    expect((await ownerCheck(id, A, false)).json()).toEqual({ checks: {} });
    expect((await ownerCheck(id, GONE, true)).statusCode).toBe(404);
    const bad = await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}/items/${A}/check`, headers: admin, payload: { checked: 'yes' } });
    expect(bad.statusCode).toBe(400);
  });

  it('ticking does not touch the content or updated_at (no conflict with content saves)', async () => {
    const id = await newManual('checklist');
    const before = (await app.inject({ method: 'GET', url: `${UI}/manuals/${id}`, headers: admin })).json() as { updated_at: string };
    await ownerCheck(id, A, true);
    const after = (await app.inject({ method: 'GET', url: `${UI}/manuals/${id}`, headers: admin })).json() as { updated_at: string; content: unknown };
    expect(after.updated_at).toBe(before.updated_at);
    expect(JSON.stringify(after.content)).not.toMatch(/checked/);
  });

  it('a link without "Permitir tachar" is read-only; with it, holders tick too', async () => {
    const id = await newManual('checklist');
    const ro = await share(id);
    const rw = await share(id, { allowCheck: true });
    expect(ro.allowCheck).toBe(false);
    expect(rw.allowCheck).toBe(true);
    await ownerCheck(id, A, true);

    expect((await app.inject({ method: 'GET', url: `${PUB}/${ro.token}` })).json()).toMatchObject({
      kind: 'checklist',
      checks: { [A]: true },
      canCheck: false,
    });
    expect((await pubCheck(ro.token, B, true)).statusCode).toBe(403);

    expect((await pubCheck(rw.token, B, true)).json()).toEqual({ checks: { [A]: true, [B]: true } });
    expect((await pubCheck(rw.token, A, false)).json()).toEqual({ checks: { [B]: true } });
    expect((await pubCheck(rw.token, GONE, true)).statusCode).toBe(404);
    // The owner sees what link holders ticked.
    expect((await app.inject({ method: 'GET', url: `${UI}/manuals/${id}/checks`, headers: admin })).json()).toEqual({ checks: { [B]: true } });

    // The permission can be toggled later.
    const patched = await app.inject({ method: 'PATCH', url: `${UI}/share-links/${ro.id}`, headers: admin, payload: { allowCheck: true } });
    expect(patched.json()).toMatchObject({ allowCheck: true });
    expect((await pubCheck(ro.token, A, true)).statusCode).toBe(200);
    expect((await app.inject({ method: 'PATCH', url: `${UI}/share-links/${ro.id}`, headers: invitado, payload: { allowCheck: false } })).statusCode).toBe(403);
  });

  it('checks are hidden (but kept) under another kind, and tick routes 404 there', async () => {
    const id = await newManual('checklist');
    const { token } = await share(id, { allowCheck: true });
    await ownerCheck(id, A, true);
    await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}/kind`, headers: admin, payload: { kind: 'manual' } });
    expect((await app.inject({ method: 'GET', url: `${UI}/manuals/${id}/checks`, headers: admin })).json()).toEqual({ checks: {} });
    expect((await pubCheck(token, A, false)).statusCode).toBe(404);
    expect((await ownerCheck(id, A, false)).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `${PUB}/${token}` })).json()).not.toHaveProperty('checks');
    await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}/kind`, headers: admin, payload: { kind: 'checklist' } });
    expect((await app.inject({ method: 'GET', url: `${UI}/manuals/${id}/checks`, headers: admin })).json()).toEqual({ checks: { [A]: true } });
  });
});
