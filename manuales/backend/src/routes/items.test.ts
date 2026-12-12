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
async function share(manualId: string, opts: { allowCheck?: boolean; label?: string } = {}) {
  const res = await app.inject({ method: 'POST', url: `${UI}/manuals/${manualId}/share-links`, headers: admin, payload: opts });
  expect(res.statusCode).toBe(201);
  return res.json() as { id: string; token: string; allowCheck: boolean };
}
/** Pass as `name` to send no name field at all. */
const NO_NAME = Symbol('no name');
const claim = (token: string, itemId: string, name: unknown = 'Ana', remoteAddress?: string) =>
  app.inject({
    method: 'POST',
    url: `${PUB}/${token}/items/${itemId}/claim`,
    payload: name === NO_NAME ? {} : { name },
    ...(remoteAddress && { remoteAddress }),
  });
const DAY = 86_400_000;
const revealed = (manualId: string, headers = admin) =>
  app.inject({ method: 'GET', url: `${UI}/manuals/${manualId}/revealed-claims`, headers });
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
    expect((await app.inject({ method: 'GET', url: `${PUB}/${token}/state` })).json()).toEqual({ kind: 'gift_list', claims: { [A]: true }, ownLinkClaims: { [A]: true } });

    // Through ANOTHER link of the manual only the secret counts.
    const other = await share(id);
    expect((await release(other.token, A, 'X'.repeat(43))).statusCode).toBe(403);
    expect((await release(other.token, A, 'garbage')).statusCode).toBe(403);
    expect((await release(other.token, A)).statusCode).toBe(403);
    expect((await release(token, B, claimSecret)).statusCode).toBe(404);
    expect((await release(other.token, A, claimSecret, 'body')).statusCode).toBe(204);
    expect((await app.inject({ method: 'GET', url: `${PUB}/${token}/state` })).json()).toEqual({ kind: 'gift_list', claims: {}, ownLinkClaims: {} });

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
    // Another link sees it reserved, but not as its own.
    expect((await app.inject({ method: 'GET', url: `${PUB}/${b.token}/state` })).json()).toEqual({ kind: 'gift_list', claims: { [A]: true }, ownLinkClaims: {} });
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
    expect((await app.inject({ method: 'GET', url: `${PUB}/${token}/state` })).json()).toEqual({ kind: 'gift_list', claims: {}, ownLinkClaims: {} });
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

  it('the owner never sees reservations younger than 14 days, not even after switching the kind away and back', async () => {
    const id = await newManual('gift_list');
    const { token } = await share(id);
    await claim(token, A, 'Ana Secreta');
    repo.backdateClaim(id, A, 14 * DAY - 60 * 60_000);
    const ownerBodies = async () =>
      [
        await app.inject({ method: 'GET', url: `${UI}/manuals`, headers: admin }),
        await app.inject({ method: 'GET', url: `${UI}/manuals/${id}`, headers: admin }),
        await app.inject({ method: 'GET', url: `${UI}/manuals/${id}/checks`, headers: admin }),
        await app.inject({ method: 'GET', url: `${UI}/manuals/${id}/share-links`, headers: admin }),
        await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}`, headers: admin, payload: { title: 'x' } }),
        await revealed(id),
      ].map((r) => r.body);
    for (const kind of ['gift_list', 'checklist', 'manual', 'gift_list']) {
      await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}/kind`, headers: admin, payload: { kind } });
      const bodies = await ownerBodies();
      for (const body of bodies) expect(body).not.toMatch(/claim|reserv|Secreta/i);
      // The reveal endpoint answers exactly as for a list with no reservations at all.
      expect(bodies[5]).toBe('[]');
      // The checks endpoint never reports a gift reservation as anything.
      expect(JSON.parse(bodies[2])).toEqual({ checks: {} });
    }
    // Under another kind the stored claim is hidden from link holders too, and comes back unchanged.
    await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}/kind`, headers: admin, payload: { kind: 'checklist' } });
    expect((await app.inject({ method: 'GET', url: `${PUB}/${token}/state` })).json()).toEqual({ kind: 'checklist', checks: {}, canCheck: false });
    await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}/kind`, headers: admin, payload: { kind: 'gift_list' } });
    expect((await app.inject({ method: 'GET', url: `${PUB}/${token}/state` })).json()).toEqual({ kind: 'gift_list', claims: { [A]: true }, ownLinkClaims: { [A]: true } });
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
    expect((await claim(token, B, 'Luis', '203.0.113.9')).statusCode).toBe(201);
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

describe('reserver names and the 14-day reveal', () => {
  it('the name is optional; when given it is trimmed, up to 60 chars, no control/bidi/invisible characters', async () => {
    const id = await newManual('gift_list');
    const { token } = await share(id);
    const bad: unknown[] = [42, {}, ['Ana'], 'x'.repeat(61), 'Ana\u0000', 'Ana\nLuis', 'Ana\u202Eeman', 'A\u200Bna', '\u2066Ana\u2069', 'A\uFEFFna', '\u3164'];
    for (const name of bad) {
      const res = await claim(token, A, name);
      expect(res.statusCode, JSON.stringify(name)).toBe(400);
    }
    // Unknown body fields are refused too.
    const extra = await app.inject({ method: 'POST', url: `${PUB}/${token}/items/${A}/claim`, payload: { name: 'Ana', claimSecret: 'x' } });
    expect(extra.statusCode).toBe(400);
    expect(repo.claims.size).toBe(0);

    expect((await claim(token, A, `  ${'ñ'.repeat(60)}  `)).statusCode).toBe(201);
    expect([...repo.claims.values()][0].name).toBe('ñ'.repeat(60));
    expect((await claim(token, B, '  Ana María 🎁 ')).statusCode).toBe(201);
    expect(repo.claims.get(`${id}:${B}`)!.name).toBe('Ana María 🎁');

    // No name, null or blank: reserved without a name.
    const third = await newManual('gift_list', [A, B, GONE]);
    const t3 = (await share(third)).token;
    expect((await claim(t3, A, NO_NAME)).statusCode).toBe(201);
    expect((await claim(t3, B, null)).statusCode).toBe(201);
    expect((await claim(t3, GONE, '   ')).statusCode).toBe(201);
    for (const item of [A, B, GONE]) expect(repo.claims.get(`${third}:${item}`)!.name).toBeNull();
  });

  it('a name problem on an unknown token is still the uniform 404 (the token is checked first)', async () => {
    expect((await claim('Z'.repeat(43), A, 42)).statusCode).toBe(404);
  });

  it('the name and the date never leave through any public response', async () => {
    const id = await newManual('gift_list');
    const { token } = await share(id, { label: 'Etiqueta Secreta' });
    const res = await claim(token, A, 'Nombre Muy Raro');
    repo.backdateClaim(id, A, 30 * DAY);
    const publicBodies = [
      res.body,
      (await app.inject({ method: 'GET', url: `${PUB}/${token}` })).body,
      (await app.inject({ method: 'GET', url: `${PUB}/${token}/state` })).body,
      (await claim(token, A, 'Otro')).body,
    ];
    for (const body of publicBodies) {
      expect(body).not.toContain('Nombre Muy Raro');
      expect(body).not.toMatch(/reservedAt|created_at|claimer|linkLabel|Etiqueta/i);
    }
    expect(Object.keys(JSON.parse(publicBodies[0]))).toEqual(['claimSecret']);
    expect(JSON.parse(publicBodies[2])).toEqual({ kind: 'gift_list', claims: { [A]: true }, ownLinkClaims: { [A]: true } });
  });

  it('reveals a claim only once it is 14 days old: nothing at 13d23h, name and date at 14d+', async () => {
    const id = await newManual('gift_list');
    const { token } = await share(id);
    await claim(token, A, 'Ana');
    await claim(token, B, 'Luis');
    repo.backdateClaim(id, A, 14 * DAY - 60 * 60_000); // 13 days 23 hours
    const empty = await revealed(id);
    expect(empty.statusCode).toBe(200);
    expect(empty.headers['cache-control']).toBe('no-store');
    expect(empty.json()).toEqual([]);

    repo.backdateClaim(id, A, 60 * 60_000 + 60_000); // now 14 days and 1 minute
    const one = (await revealed(id)).json() as { itemId: string; name: string | null; reservedAt: string }[];
    expect(one).toEqual([{ itemId: A, name: 'Ana', linkLabel: null, linkRevoked: false, reservedAt: expect.any(String) }]);
    expect(Date.now() - Date.parse(one[0].reservedAt)).toBeGreaterThanOrEqual(14 * DAY);
  });

  it('the reveal carries the link label and whether it was revoked; revoking keeps the claim', async () => {
    const id = await newManual('gift_list');
    const tia = await share(id, { label: 'Tía Ana' });
    const amigos = await share(id, { label: 'Amigos' });
    await claim(tia.token, A, 'Ana');
    await claim(amigos.token, B, NO_NAME);
    repo.backdateClaim(id, A, 18 * DAY);
    repo.backdateClaim(id, B, 15 * DAY);
    expect((await app.inject({ method: 'DELETE', url: `${UI}/share-links/${amigos.id}`, headers: admin })).statusCode).toBe(204);
    expect((await revealed(id)).json()).toEqual([
      { itemId: A, name: 'Ana', linkLabel: 'Tía Ana', linkRevoked: false, reservedAt: expect.any(String) },
      { itemId: B, name: null, linkLabel: 'Amigos', linkRevoked: true, reservedAt: expect.any(String) },
    ]);
    // Still reserved for everyone else.
    expect((await app.inject({ method: 'GET', url: `${PUB}/${tia.token}/state` })).json()).toEqual({
      kind: 'gift_list',
      claims: { [A]: true, [B]: true },
      ownLinkClaims: { [A]: true },
    });
  });

  it('a legacy claim without a name is revealed with name null', async () => {
    const id = await newManual('gift_list');
    const { token } = await share(id);
    await claim(token, A, 'Ana');
    Object.assign(repo.claims.get(`${id}:${A}`)!, { name: null, shareLinkId: null });
    repo.backdateClaim(id, A, 20 * DAY);
    expect((await revealed(id)).json()).toEqual([{ itemId: A, name: null, linkLabel: null, linkRevoked: false, reservedAt: expect.any(String) }]);
  });

  it('cancelling removes a revealed claim; re-reserving restarts the 14 days', async () => {
    const id = await newManual('gift_list');
    const { token } = await share(id);
    const { claimSecret } = (await claim(token, A, 'Ana')).json() as { claimSecret: string };
    repo.backdateClaim(id, A, 15 * DAY);
    expect((await revealed(id)).json()).toHaveLength(1);
    expect((await release(token, A, claimSecret)).statusCode).toBe(204);
    expect((await revealed(id)).json()).toEqual([]);
    expect((await claim(token, A, 'Luis')).statusCode).toBe(201);
    expect((await revealed(id)).json()).toEqual([]);
  });

  it('only items in the current content, only gift lists, and "Borrar todas las reservas" clears them', async () => {
    const id = await newManual('gift_list');
    const { token } = await share(id);
    await claim(token, A, 'Ana');
    await claim(token, B, 'Luis');
    repo.backdateClaim(id, A, 15 * DAY);
    repo.backdateClaim(id, B, 15 * DAY);
    await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}`, headers: admin, payload: { content: listDoc(B) } });
    expect((await revealed(id)).json()).toEqual([{ itemId: B, name: 'Luis', linkLabel: null, linkRevoked: false, reservedAt: expect.any(String) }]);
    await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}/kind`, headers: admin, payload: { kind: 'checklist' } });
    expect((await revealed(id)).json()).toEqual([]);
    await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}/kind`, headers: admin, payload: { kind: 'gift_list' } });
    await app.inject({ method: 'DELETE', url: `${UI}/manuals/${id}/claims`, headers: admin });
    expect((await revealed(id)).json()).toEqual([]);
  });

  it('write roles only: manuales_invitado gets 403, no role 401, unknown manual 404', async () => {
    const id = await newManual('gift_list');
    expect((await revealed(id, invitado)).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: `${UI}/manuals/${id}/revealed-claims` })).statusCode).toBe(401);
    expect((await revealed('00000000-0000-4000-8000-000000000000')).statusCode).toBe(404);
    expect((await revealed('nope')).statusCode).toBe(404);
  });
});

describe('cancelling through the share link', () => {
  it('the same link cancels without the secret (another device); a different link cannot', async () => {
    const id = await newManual('gift_list');
    const mine = await share(id, { label: 'Tía Ana' });
    const other = await share(id, { label: 'Amigos' });
    await claim(mine.token, A, 'Ana');
    expect((await release(other.token, A)).statusCode).toBe(403);
    expect((await release(other.token, A, 'X'.repeat(43))).statusCode).toBe(403);
    expect((await release(mine.token, A)).statusCode).toBe(204);
    expect(repo.claims.size).toBe(0);
    // A wrong (stale) secret through the same link: the link still counts.
    await claim(mine.token, B);
    expect((await release(mine.token, B, 'Y'.repeat(43))).statusCode).toBe(204);
  });

  it('a claim made through a revoked link can only be cancelled with its secret', async () => {
    const id = await newManual('gift_list');
    const gone = await share(id);
    const other = await share(id);
    const { claimSecret } = (await claim(gone.token, A)).json() as { claimSecret: string };
    await app.inject({ method: 'DELETE', url: `${UI}/share-links/${gone.id}`, headers: admin });
    expect((await release(gone.token, A)).statusCode).toBe(404); // the revoked link itself no longer resolves
    expect((await release(other.token, A)).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: `${PUB}/${other.token}/state` })).json()).toEqual({
      kind: 'gift_list',
      claims: { [A]: true },
      ownLinkClaims: {},
    });
    expect((await release(other.token, A, claimSecret)).statusCode).toBe(204);
  });

  it('a legacy claim with no recorded link can only be cancelled with its secret', async () => {
    const id = await newManual('gift_list');
    const { token } = await share(id);
    const { claimSecret } = (await claim(token, A)).json() as { claimSecret: string };
    repo.claims.get(`${id}:${A}`)!.shareLinkId = null;
    expect((await app.inject({ method: 'GET', url: `${PUB}/${token}/state` })).json()).toMatchObject({ ownLinkClaims: {} });
    expect((await release(token, A)).statusCode).toBe(403);
    expect((await release(token, A, claimSecret)).statusCode).toBe(204);
  });

  it('the viewer learns which claims are through its own link, never names or labels', async () => {
    const id = await newManual('gift_list');
    const tia = await share(id, { label: 'Tía Ana' });
    const amigos = await share(id, { label: 'Amigos' });
    await claim(tia.token, A, 'Ana');
    await claim(amigos.token, B, 'Luis');
    for (const [link, own] of [[tia, A], [amigos, B]] as const) {
      const full = await app.inject({ method: 'GET', url: `${PUB}/${link.token}` });
      const state = await app.inject({ method: 'GET', url: `${PUB}/${link.token}/state` });
      expect(state.json()).toEqual({ kind: 'gift_list', claims: { [A]: true, [B]: true }, ownLinkClaims: { [own]: true } });
      expect(full.json()).toMatchObject({ claims: { [A]: true, [B]: true }, ownLinkClaims: { [own]: true } });
      for (const body of [full.body, state.body]) expect(body).not.toMatch(/Ana|Luis|Amigos|Tía|share_link|linkId/);
    }
  });
});
