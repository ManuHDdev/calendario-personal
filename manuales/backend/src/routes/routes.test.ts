import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app';
import { hashToken } from '../services/shareLinks';
import { FakeRepo, FakeStore } from '../testing/fakes';
import type { Hook } from './deps';
import type { PublicRateLimits } from './public';

const UI = '/manuales/api/ui';
const PUB = '/manuales/api/public';

// Models Keycloak: x-role picks the caller's role; none -> 401; a role outside the list -> 403.
const roleHook =
  (allowed: string[]): Hook =>
  async (request, reply) => {
    const role = (request.headers['x-role'] as string | undefined) ?? (request.query as { token?: string }).token;
    if (!role) {
      reply.code(401).send({ error: 'Unauthorized' });
      return;
    }
    if (!allowed.includes(role)) reply.code(403).send({ error: 'Forbidden' });
  };
const READ = ['admin', 'manuales_admin', 'manuales_invitado'];
const WRITE = ['admin', 'manuales_admin'];
const admin = { 'x-role': 'manuales_admin' };
const invitado = { 'x-role': 'manuales_invitado' };
const familia = { 'x-role': 'familia' };

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const WOFF2 = Buffer.concat([Buffer.from('wOF2'), Buffer.alloc(32, 1)]);
const TTF = Buffer.concat([Buffer.from([0, 1, 0, 0]), Buffer.alloc(32, 1)]);

let app: FastifyInstance;
let repo: FakeRepo;
let store: FakeStore;

async function build(publicLimits?: PublicRateLimits) {
  repo = new FakeRepo();
  store = new FakeStore();
  app = await buildApp(
    { repo, store, auth: { read: roleHook(READ), readMedia: roleHook(READ), write: roleHook(WRITE) } },
    { publicLimits },
  );
}

beforeEach(() => build());
afterEach(() => app.close());

function multipart(file: { name: string; type: string; data: Buffer }, fields: Record<string, string> = {}) {
  const boundary = '----manualestest';
  const chunks: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) {
    chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  }
  chunks.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`,
    ),
    file.data,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  );
  return { payload: Buffer.concat(chunks), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

async function newManual(title = 'Guía') {
  const res = await app.inject({ method: 'POST', url: `${UI}/manuals`, headers: admin, payload: { title } });
  expect(res.statusCode).toBe(201);
  return res.json() as { id: string };
}

async function uploadImage(manualId: string, data = PNG, name = 'foto.png') {
  const mp = multipart({ name, type: 'image/png', data });
  return app.inject({ method: 'POST', url: `${UI}/manuals/${manualId}/images`, headers: { ...admin, ...mp.headers }, payload: mp.payload });
}

const docWithImage = (imageId: string) => ({
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Hola', marks: [{ type: 'textStyle', attrs: { fontSize: '18pt' } }] }] },
    { type: 'image', attrs: { imageId } },
  ],
});

async function share(manualId: string, label = 'Para Ana') {
  const res = await app.inject({ method: 'POST', url: `${UI}/manuals/${manualId}/share-links`, headers: admin, payload: { label } });
  expect(res.statusCode).toBe(201);
  return res.json() as { id: string; token: string; url: string; active: boolean };
}

describe('auth gating', () => {
  it('rejects anonymous callers on every UI route', async () => {
    for (const [method, url] of [
      ['GET', `${UI}/manuals`],
      ['POST', `${UI}/manuals`],
      ['GET', `${UI}/fonts`],
      ['POST', `${UI}/fonts`],
    ] as const) {
      const res = await app.inject({ method, url });
      expect(res.statusCode, `${method} ${url}`).toBe(401);
    }
  });

  it('lets manuales_invitado read but not write', async () => {
    const { id } = await newManual();
    expect((await app.inject({ method: 'GET', url: `${UI}/manuals`, headers: invitado })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `${UI}/manuals/${id}`, headers: invitado })).statusCode).toBe(200);
    const writes = [
      app.inject({ method: 'POST', url: `${UI}/manuals`, headers: invitado, payload: {} }),
      app.inject({ method: 'PUT', url: `${UI}/manuals/${id}`, headers: invitado, payload: { title: 'x' } }),
      app.inject({ method: 'DELETE', url: `${UI}/manuals/${id}`, headers: invitado }),
      app.inject({ method: 'POST', url: `${UI}/manuals/${id}/share-links`, headers: invitado, payload: {} }),
      app.inject({ method: 'GET', url: `${UI}/manuals/${id}/share-links`, headers: invitado }),
      app.inject({ method: 'DELETE', url: `${UI}/fonts/00000000-0000-4000-8000-000000000000`, headers: invitado }),
    ];
    for (const res of await Promise.all(writes)) expect(res.statusCode).toBe(403);
    expect(repo.manuals.get(id)?.title).toBe('Guía');
  });

  it('keeps familia out entirely (manuals are private)', async () => {
    expect((await app.inject({ method: 'GET', url: `${UI}/manuals`, headers: familia })).statusCode).toBe(403);
  });
});

describe('manual CRUD', () => {
  it('creates, saves content and lists by last update', async () => {
    const a = await newManual('A');
    const b = await newManual('B');
    const put = await app.inject({
      method: 'PUT',
      url: `${UI}/manuals/${a.id}`,
      headers: admin,
      payload: { content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }] } },
    });
    expect(put.statusCode).toBe(200);
    const list = (await app.inject({ method: 'GET', url: `${UI}/manuals`, headers: admin })).json() as { id: string }[];
    expect(list.map((m) => m.id)).toEqual([a.id, b.id]);
  });

  it('rejects a save based on a stale updated_at with 409 and the current updated_at', async () => {
    const res = await app.inject({ method: 'POST', url: `${UI}/manuals`, headers: admin, payload: { title: 'A' } });
    const created = res.json() as { id: string; updated_at: string };
    const url = `${UI}/manuals/${created.id}`;
    // Tab 1 saves from the loaded version and gets the new updated_at back.
    const first = await app.inject({ method: 'PUT', url, headers: admin, payload: { title: 'Tab 1', baseUpdatedAt: created.updated_at } });
    expect(first.statusCode).toBe(200);
    const after = (first.json() as { updated_at: string }).updated_at;
    expect(after).not.toBe(created.updated_at);
    // Tab 2 still holds the original version: rejected, nothing overwritten.
    const stale = await app.inject({ method: 'PUT', url, headers: admin, payload: { title: 'Tab 2', baseUpdatedAt: created.updated_at } });
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ error: 'Conflict', updated_at: after });
    expect(repo.manuals.get(created.id)?.title).toBe('Tab 1');
    // Tab 1 keeps saving with the value it got back.
    const next = await app.inject({ method: 'PUT', url, headers: admin, payload: { title: 'Tab 1 bis', baseUpdatedAt: after } });
    expect(next.statusCode).toBe(200);
  });

  it('validates baseUpdatedAt and still 404s an unknown manual', async () => {
    const { id } = await newManual();
    const bad = await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}`, headers: admin, payload: { title: 'x', baseUpdatedAt: 'ayer' } });
    expect(bad.statusCode).toBe(400);
    const missing = await app.inject({
      method: 'PUT',
      url: `${UI}/manuals/00000000-0000-4000-8000-000000000000`,
      headers: admin,
      payload: { title: 'x', baseUpdatedAt: '2026-01-01T00:00:00.000Z' },
    });
    expect(missing.statusCode).toBe(404);
  });

  it('rejects content with unknown node types or images without an id', async () => {
    const { id } = await newManual();
    for (const content of [
      { type: 'doc', content: [{ type: 'script', text: 'alert(1)' }] },
      { type: 'doc', content: [{ type: 'image', attrs: { src: 'https://evil.example/x.png' } }] },
      { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'link' }] }] }] },
      { type: 'notadoc' },
    ]) {
      const res = await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}`, headers: admin, payload: { content } });
      expect(res.statusCode).toBe(400);
    }
  });

  it('deleting a manual removes its images from disk', async () => {
    const { id } = await newManual();
    expect((await uploadImage(id)).statusCode).toBe(201);
    expect(store.files.size).toBe(1);
    expect((await app.inject({ method: 'DELETE', url: `${UI}/manuals/${id}`, headers: admin })).statusCode).toBe(204);
    expect(store.files.size).toBe(0);
    expect((await app.inject({ method: 'GET', url: `${UI}/manuals/${id}`, headers: admin })).statusCode).toBe(404);
  });

  it('treats a non-UUID id as not found', async () => {
    expect((await app.inject({ method: 'GET', url: `${UI}/manuals/../../etc`, headers: admin })).statusCode).toBe(404);
  });
});

describe('image upload validation', () => {
  it('accepts a real PNG and serves it with its detected type', async () => {
    const { id } = await newManual();
    const res = await uploadImage(id, PNG, 'mentira.gif');
    expect(res.statusCode).toBe(201);
    const img = res.json() as { id: string; url: string; mime: string };
    expect(img.mime).toBe('image/png');
    const get = await app.inject({ method: 'GET', url: img.url, headers: invitado });
    expect(get.statusCode).toBe(200);
    expect(get.headers['content-type']).toBe('image/png');
    expect(get.headers['x-content-type-options']).toBe('nosniff');
    expect(get.rawPayload.equals(PNG)).toBe(true);
  });

  it('accepts ?token= on the image route (for <img>)', async () => {
    const { id } = await newManual();
    const img = (await uploadImage(id)).json() as { url: string };
    expect((await app.inject({ method: 'GET', url: `${img.url}?token=manuales_admin` })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: img.url })).statusCode).toBe(401);
  });

  it('rejects SVG, HTML disguised as an image, and empty files', async () => {
    const { id } = await newManual();
    const svg = await uploadImage(id, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'x.svg');
    expect(svg.statusCode).toBe(415);
    const html = await uploadImage(id, Buffer.from('<html><script>alert(1)</script></html>'), 'x.png');
    expect(html.statusCode).toBe(415);
    const empty = await uploadImage(id, Buffer.alloc(0), 'x.png');
    expect(empty.statusCode).toBe(400);
    expect(store.files.size).toBe(0);
  });

  it('rejects images over 10 MB with 413', async () => {
    const { id } = await newManual();
    const big = Buffer.concat([PNG, Buffer.alloc(10 * 1024 * 1024 + 10)]);
    expect((await uploadImage(id, big)).statusCode).toBe(413);
    expect(store.files.size).toBe(0);
  });

  it('404 (not 500) and no orphan file when the manual is deleted mid-upload', async () => {
    const { id } = await newManual();
    const addImage = repo.addImage.bind(repo);
    repo.addImage = async (img) => {
      await repo.deleteManual(id); // another request deletes the manual while the file is being written
      return addImage(img);
    };
    const res = await uploadImage(id);
    expect(res.statusCode).toBe(404);
    expect(store.files.size).toBe(0);
    expect(repo.images.size).toBe(0);
  });

  it('only a writer can upload', async () => {
    const { id } = await newManual();
    const mp = multipart({ name: 'a.png', type: 'image/png', data: PNG });
    const res = await app.inject({ method: 'POST', url: `${UI}/manuals/${id}/images`, headers: { ...invitado, ...mp.headers }, payload: mp.payload });
    expect(res.statusCode).toBe(403);
  });
});

describe('share link lifecycle', () => {
  it('create -> public access -> revoke -> denied', async () => {
    const { id } = await newManual('Secreto');
    const img = (await uploadImage(id)).json() as { id: string };
    await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}`, headers: admin, payload: { content: docWithImage(img.id) } });

    const link = await share(id);
    expect(link.url).toBe(`/manuales/p/${link.token}`);
    expect(link.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // Only the hash is stored.
    const stored = [...repo.links.values()][0];
    expect(stored.token_hash).toBe(hashToken(link.token));
    expect(JSON.stringify(stored)).not.toContain(link.token);

    const ok = await app.inject({ method: 'GET', url: `${PUB}/${link.token}` });
    expect(ok.statusCode).toBe(200);
    expect(ok.headers['cache-control']).toBe('no-store');
    expect(ok.headers['referrer-policy']).toBe('no-referrer');
    expect(ok.json()).toMatchObject({ title: 'Secreto', content: docWithImage(img.id) });
    expect(ok.json()).not.toHaveProperty('id');

    const pic = await app.inject({ method: 'GET', url: `${PUB}/${link.token}/images/${img.id}` });
    expect(pic.statusCode).toBe(200);
    expect(pic.rawPayload.equals(PNG)).toBe(true);

    const list = (await app.inject({ method: 'GET', url: `${UI}/manuals/${id}/share-links`, headers: admin })).json() as {
      id: string;
      active: boolean;
      lastUsedAt: string | null;
    }[];
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: link.id, active: true });
    expect(list[0].lastUsedAt).not.toBeNull();
    expect(JSON.stringify(list)).not.toContain(link.token);

    expect((await app.inject({ method: 'DELETE', url: `${UI}/share-links/${link.id}`, headers: admin })).statusCode).toBe(204);
    expect((await app.inject({ method: 'GET', url: `${PUB}/${link.token}` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `${PUB}/${link.token}/images/${img.id}` })).statusCode).toBe(404);

    const after = (await app.inject({ method: 'GET', url: `${UI}/manuals/${id}/share-links`, headers: admin })).json() as {
      active: boolean;
      revokedAt: string | null;
    }[];
    expect(after[0].active).toBe(false);
    expect(after[0].revokedAt).not.toBeNull();
  });

  it('revoking one link leaves the others working', async () => {
    const { id } = await newManual();
    const a = await share(id, 'a');
    const b = await share(id, 'b');
    await app.inject({ method: 'DELETE', url: `${UI}/share-links/${a.id}`, headers: admin });
    expect((await app.inject({ method: 'GET', url: `${PUB}/${a.token}` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `${PUB}/${b.token}` })).statusCode).toBe(200);
  });

  it('unknown, malformed and revoked tokens are the same 404', async () => {
    const { id } = await newManual();
    const link = await share(id);
    await app.inject({ method: 'DELETE', url: `${UI}/share-links/${link.id}`, headers: admin });
    const bodies = await Promise.all(
      [link.token, 'A'.repeat(43), 'short', '../../x'].map((t) => app.inject({ method: 'GET', url: `${PUB}/${encodeURIComponent(t)}` })),
    );
    for (const r of bodies) expect(r.statusCode).toBe(404);
    expect(new Set(bodies.map((r) => r.body)).size).toBe(1);
  });

  it('a link never serves images of another manual or unreferenced images', async () => {
    const m1 = await newManual('uno');
    const m2 = await newManual('dos');
    const own = (await uploadImage(m1.id)).json() as { id: string };
    const orphan = (await uploadImage(m1.id)).json() as { id: string };
    const foreign = (await uploadImage(m2.id)).json() as { id: string };
    await app.inject({ method: 'PUT', url: `${UI}/manuals/${m1.id}`, headers: admin, payload: { content: docWithImage(own.id) } });
    // m2 references its own image, and m1's content is then edited to point at m2's image id.
    await app.inject({ method: 'PUT', url: `${UI}/manuals/${m2.id}`, headers: admin, payload: { content: docWithImage(foreign.id) } });
    const link = await share(m1.id);
    expect((await app.inject({ method: 'GET', url: `${PUB}/${link.token}/images/${own.id}` })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `${PUB}/${link.token}/images/${orphan.id}` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `${PUB}/${link.token}/images/${foreign.id}` })).statusCode).toBe(404);
    await app.inject({ method: 'PUT', url: `${UI}/manuals/${m1.id}`, headers: admin, payload: { content: docWithImage(foreign.id) } });
    expect((await app.inject({ method: 'GET', url: `${PUB}/${link.token}/images/${foreign.id}` })).statusCode).toBe(404);
  });

  it('deleting the manual kills its links', async () => {
    const { id } = await newManual();
    const link = await share(id);
    await app.inject({ method: 'DELETE', url: `${UI}/manuals/${id}`, headers: admin });
    expect((await app.inject({ method: 'GET', url: `${PUB}/${link.token}` })).statusCode).toBe(404);
  });

  it('blocks an IP after too many bad tokens', async () => {
    await app.close();
    await build({ max: 1000, windowMs: 60_000, maxFailures: 3, failureWindowMs: 60_000 });
    const { id } = await newManual();
    const good = await share(id);
    for (let i = 0; i < 3; i++) await app.inject({ method: 'GET', url: `${PUB}/${'B'.repeat(43)}` });
    expect((await app.inject({ method: 'GET', url: `${PUB}/${good.token}` })).statusCode).toBe(429);
  });

  it('keys the limiters on the real client IP, not a spoofed X-Forwarded-For', async () => {
    await app.close();
    await build({ max: 1000, windowMs: 60_000, maxFailures: 3, failureWindowMs: 60_000 });
    const { id } = await newManual();
    const good = await share(id);
    // Outer nginx appends the real client, the inner (Docker) nginx appends the outer hop.
    const via = (client: string, spoofed: string) => ({
      remoteAddress: '172.18.0.3',
      headers: { 'x-forwarded-for': `${spoofed}, ${client}, 172.18.0.2` },
    });
    for (let i = 0; i < 3; i++) {
      await app.inject({ method: 'GET', url: `${PUB}/${'B'.repeat(43)}`, ...via('203.0.113.7', `10.0.0.${i}`) });
    }
    // Rotating the spoofed leftmost entry does not evade the block...
    const attacker = await app.inject({ method: 'GET', url: `${PUB}/${good.token}`, ...via('203.0.113.7', '198.51.100.99') });
    expect(attacker.statusCode).toBe(429);
    // ...and naming someone else's IP in the header does not lock them out.
    const victim = await app.inject({ method: 'GET', url: `${PUB}/${good.token}`, ...via('198.51.100.99', '203.0.113.7') });
    expect(victim.statusCode).toBe(200);
  });

  it('revoking an unknown link is 404', async () => {
    const res = await app.inject({ method: 'DELETE', url: `${UI}/share-links/00000000-0000-4000-8000-000000000000`, headers: admin });
    expect(res.statusCode).toBe(404);
  });
});

describe('fonts', () => {
  async function uploadFont(name: string, data: Buffer, fields: Record<string, string> = {}, headers = admin) {
    const mp = multipart({ name, type: 'application/octet-stream', data }, fields);
    return app.inject({ method: 'POST', url: `${UI}/fonts`, headers: { ...headers, ...mp.headers }, payload: mp.payload });
  }

  it('uploads a woff2, lists it and serves it + its @font-face publicly', async () => {
    const res = await uploadFont('MiFuente-Bold.woff2', WOFF2, { family: 'Mi Fuente', weight: '700' });
    expect(res.statusCode).toBe(201);
    const font = res.json() as { id: string; family: string; weight: number; format: string; url: string };
    expect(font).toMatchObject({ family: 'Mi Fuente', weight: 700, format: 'woff2' });

    const list = (await app.inject({ method: 'GET', url: `${UI}/fonts`, headers: invitado })).json() as unknown[];
    expect(list).toHaveLength(1);

    const css = await app.inject({ method: 'GET', url: '/manuales/api/fonts.css' });
    expect(css.statusCode).toBe(200);
    expect(css.headers['content-type']).toContain('text/css');
    expect(css.body).toContain('font-family: "Mi Fuente"');
    expect(css.body).toContain(`url("/manuales/api/fonts/${font.id}") format("woff2")`);
    expect(css.body).toContain('font-weight: 700');

    const file = await app.inject({ method: 'GET', url: font.url });
    expect(file.statusCode).toBe(200);
    expect(file.headers['content-type']).toBe('font/woff2');
    expect(file.rawPayload.equals(WOFF2)).toBe(true);
  });

  it('defaults the family to the file name', async () => {
    const res = await uploadFont('Roboto_Slab.ttf', TTF);
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ family: 'Roboto_Slab', weight: 400, style: 'normal', format: 'truetype' });
  });

  it('rejects bad extensions and content that does not match the extension', async () => {
    expect((await uploadFont('font.exe', TTF)).statusCode).toBe(415);
    expect((await uploadFont('font.svg', Buffer.from('<svg/>'))).statusCode).toBe(415);
    expect((await uploadFont('font.woff2', TTF)).statusCode).toBe(415);
    expect((await uploadFont('font.ttf', Buffer.from('<html>not a font</html>'))).statusCode).toBe(415);
    expect((await uploadFont('font.ttf', Buffer.alloc(0))).statusCode).toBe(400);
    expect(store.files.size).toBe(0);
  });

  it('rejects family names that could break out of CSS', async () => {
    for (const family of ['x"; } body { display:none', 'a;b', "o'neil", '\\66 oo']) {
      expect((await uploadFont('a.ttf', TTF, { family })).statusCode).toBe(400);
    }
  });

  it('409 on a duplicate face, and the orphan file is cleaned up', async () => {
    expect((await uploadFont('a.ttf', TTF, { family: 'Dup' })).statusCode).toBe(201);
    expect((await uploadFont('b.ttf', TTF, { family: 'Dup' })).statusCode).toBe(409);
    expect(store.files.size).toBe(1);
  });

  it('only writers upload or delete; delete removes file and css rule', async () => {
    expect((await uploadFont('a.ttf', TTF, {}, invitado)).statusCode).toBe(403);
    const font = (await uploadFont('a.ttf', TTF, { family: 'Borrable' })).json() as { id: string };
    expect((await app.inject({ method: 'DELETE', url: `${UI}/fonts/${font.id}`, headers: invitado })).statusCode).toBe(403);
    expect((await app.inject({ method: 'DELETE', url: `${UI}/fonts/${font.id}`, headers: admin })).statusCode).toBe(204);
    expect(store.files.size).toBe(0);
    expect((await app.inject({ method: 'GET', url: '/manuales/api/fonts.css' })).body).not.toContain('Borrable');
    expect((await app.inject({ method: 'GET', url: `/manuales/api/fonts/${font.id}` })).statusCode).toBe(404);
  });
});

describe('health', () => {
  it('responds without auth', async () => {
    expect((await app.inject({ method: 'GET', url: '/manuales/api/health' })).statusCode).toBe(200);
  });
});

describe('non-destructive crop (original_image_id)', () => {
  async function uploadCrop(manualId: string, originalImageId: string) {
    const mp = multipart({ name: 'recorte.png', type: 'image/png', data: PNG }, { originalImageId });
    return app.inject({ method: 'POST', url: `${UI}/manuals/${manualId}/images`, headers: { ...admin, ...mp.headers }, payload: mp.payload });
  }

  it('links a crop to its original and reports it via /info', async () => {
    const { id } = await newManual();
    const original = (await uploadImage(id)).json() as { id: string; originalImageId: string | null };
    expect(original.originalImageId).toBeNull();
    const res = await uploadCrop(id, original.id);
    expect(res.statusCode).toBe(201);
    const crop = res.json() as { id: string; originalImageId: string };
    expect(crop.originalImageId).toBe(original.id);
    expect(repo.images.get(crop.id)?.original_image_id).toBe(original.id);

    const info = await app.inject({ method: 'GET', url: `${UI}/images/${crop.id}/info`, headers: admin });
    expect(info.statusCode).toBe(200);
    expect(info.json()).toMatchObject({ id: crop.id, originalImageId: original.id, mime: 'image/png' });
    const infoOriginal = await app.inject({ method: 'GET', url: `${UI}/images/${original.id}/info`, headers: admin });
    expect(infoOriginal.json()).toMatchObject({ originalImageId: null });
  });

  it('a crop of a crop points at the root original', async () => {
    const { id } = await newManual();
    const original = (await uploadImage(id)).json() as { id: string };
    const first = (await uploadCrop(id, original.id)).json() as { id: string };
    const second = (await uploadCrop(id, first.id)).json() as { originalImageId: string };
    expect(second.originalImageId).toBe(original.id);
  });

  it('rejects an original from another manual, an unknown id or garbage, and leaves no file behind', async () => {
    const m1 = await newManual('uno');
    const m2 = await newManual('dos');
    const foreign = (await uploadImage(m2.id)).json() as { id: string };
    const filesBefore = store.files.size;
    for (const bad of [foreign.id, '11111111-1111-4111-8111-111111111111', 'not-a-uuid']) {
      const res = await uploadCrop(m1.id, bad);
      expect(res.statusCode).toBe(400);
    }
    expect(store.files.size).toBe(filesBefore);
  });

  it('/info is write-only and 404s unknown images', async () => {
    const { id } = await newManual();
    const img = (await uploadImage(id)).json() as { id: string };
    expect((await app.inject({ method: 'GET', url: `${UI}/images/${img.id}/info`, headers: invitado })).statusCode).toBe(403);
    expect(
      (await app.inject({ method: 'GET', url: `${UI}/images/22222222-2222-4222-8222-222222222222/info`, headers: admin })).statusCode,
    ).toBe(404);
  });

  it('the public link serves the referenced crop but never its unreferenced original', async () => {
    const { id } = await newManual();
    const original = (await uploadImage(id)).json() as { id: string };
    const crop = (await uploadCrop(id, original.id)).json() as { id: string };
    await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}`, headers: admin, payload: { content: docWithImage(crop.id) } });
    const link = await share(id);
    expect((await app.inject({ method: 'GET', url: `${PUB}/${link.token}/images/${crop.id}` })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `${PUB}/${link.token}/images/${original.id}` })).statusCode).toBe(404);
    // The public content carries the crop's id only, nothing that names the original.
    const pub = await app.inject({ method: 'GET', url: `${PUB}/${link.token}` });
    expect(pub.body).not.toContain(original.id);
  });
});

describe('links in content', () => {
  const linkDoc = (href: string, extra: Record<string, unknown> = {}) => ({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'web', marks: [{ type: 'link', attrs: { href, ...extra } }] }] }],
  });

  it('refuses to save a javascript: link (400) and leaves the stored content untouched', async () => {
    const { id } = await newManual();
    const res = await app.inject({ method: 'PUT', url: `${UI}/manuals/${id}`, headers: admin, payload: { content: linkDoc('javascript:alert(document.cookie)') } });
    expect(res.statusCode).toBe(400);
    expect(JSON.stringify(repo.manuals.get(id)?.content)).not.toContain('javascript');
  });

  it('stores a safe link with pinned rel/target and serves exactly that to the public viewer', async () => {
    const { id } = await newManual();
    const res = await app.inject({
      method: 'PUT',
      url: `${UI}/manuals/${id}`,
      headers: admin,
      payload: { content: linkDoc('https://example.com/guia', { rel: 'opener', target: '_top', class: 'x' }) },
    });
    expect(res.statusCode).toBe(200);
    const link = await share(id);
    const pub = (await app.inject({ method: 'GET', url: `${PUB}/${link.token}` })).json() as { content: { content: { content: { marks: unknown[] }[] }[] } };
    expect(pub.content.content[0].content[0].marks).toEqual([
      { type: 'link', attrs: { href: 'https://example.com/guia', target: '_blank', rel: 'noopener noreferrer nofollow', class: null, title: null } },
    ]);
  });
});
