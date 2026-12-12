/**
 * Real-Postgres integration test (opt-in: `npm run test:pg`, not part of `npm test`).
 *
 * Runs a throwaway PostgreSQL 15 (the version prod runs, `postgres:15`) through the `embedded-postgres`
 * package — real server binaries, no Docker — and checks what the unit tests cannot, because they use an
 * in-memory fake repository and a mocked pool:
 * - the startup migration (`ensureSchema`) applied to a database created with the schema as it was on main
 *   BEFORE manual kinds / reservations / ticks (fixtures/init.origin-main.sql), with rows in it, twice;
 * - the same on a fresh database created from the current infra/init.sql;
 * - the actual SQL of PgManualRepository: atomic claims under concurrency, release by secret, ticks, kind
 *   changes, ON DELETE CASCADE and the foreign-key (23503) -> 404 mapping;
 * - one public claim round trip over HTTP with the real repository behind it;
 * - adoption of images pasted from another manual (copy on save, transactional rollback, startup repair)
 *   with the real repository and real files on disk.
 */
import EmbeddedPostgres from 'embedded-postgres';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app';
import { HttpError } from '../errors';
import type { Hook } from '../routes/deps';
import { hashClaimSecret } from '../services/items';
import { hashToken } from '../services/shareLinks';
import { FsFileStore } from '../services/fileStore';
import { repairForeignImageReferences } from '../services/imageAdoption';
import { FakeStore } from '../testing/fakes';
import { ensureSchema } from './ensureSchema';
import { PgManualRepository } from './repository';

const OLD_INIT_SQL = readFileSync(path.join(__dirname, 'fixtures', 'init.origin-main.sql'), 'utf8');
const NEW_INIT_SQL = readFileSync(path.join(__dirname, '..', '..', '..', 'infra', 'init.sql'), 'utf8');

const ITEM_A = 'aaaaaaaa-1111-4111-8111-111111111111';
const ITEM_B = 'bbbbbbbb-2222-4222-9222-222222222222';
const secret = (n: number) => hashClaimSecret(String(n).padStart(43, 'S'));

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address() as { port: number };
      srv.close(() => resolve(port));
    });
  });
}

let server: EmbeddedPostgres;
let dataDir: string;
let port: number;
const pools: Pool[] = [];

async function freshDb(name: string): Promise<Pool> {
  await server.createDatabase(name);
  const pool = new Pool({ host: '127.0.0.1', port, user: 'postgres', password: 'password', database: name, max: 10 });
  pools.push(pool);
  return pool;
}

beforeAll(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), 'manuales-pg-'));
  port = await freePort();
  server = new EmbeddedPostgres({
    databaseDir: dataDir,
    port,
    user: 'postgres',
    password: 'password',
    persistent: false,
    onLog: () => undefined,
    onError: () => undefined,
  });
  await server.initialise();
  await server.start();
}, 120_000);

afterAll(async () => {
  await Promise.all(pools.map((p) => p.end()));
  await server?.stop();
  await rm(dataDir, { recursive: true, force: true }).catch(() => undefined);
}, 60_000);

async function column(pool: Pool, table: string, name: string) {
  const { rows } = await pool.query(
    `SELECT data_type, is_nullable, column_default FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2`,
    [table, name],
  );
  return rows[0] as { data_type: string; is_nullable: string; column_default: string | null } | undefined;
}

/** Everything the new feature needs from the schema, whatever the database started from. */
async function expectCurrentSchema(pool: Pool) {
  const { rows: version } = await pool.query('SHOW server_version');
  expect(version[0].server_version).toMatch(/^15\./);

  expect(await column(pool, 'manual', 'kind')).toEqual({ data_type: 'text', is_nullable: 'NO', column_default: "'manual'::text" });
  expect(await column(pool, 'share_link', 'allow_check')).toEqual({ data_type: 'boolean', is_nullable: 'NO', column_default: 'false' });
  expect(await column(pool, 'manual_image', 'original_image_id')).toMatchObject({ data_type: 'uuid', is_nullable: 'YES' });

  const { rows: cons } = await pool.query(
    `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
     WHERE conrelid = 'manual'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%kind%'`,
  );
  // Exactly one CHECK on kind, the named one (not re-added on every start).
  expect(cons).toHaveLength(1);
  const { rows: named } = await pool.query(`SELECT 1 FROM pg_constraint WHERE conname = 'manual_kind_check'`);
  expect(named).toHaveLength(1);

  for (const table of ['item_claim', 'item_check']) {
    const { rows } = await pool.query(`SELECT to_regclass($1) AS t`, [`public.${table}`]);
    expect(rows[0].t).toBe(table);
    const { rows: fk } = await pool.query(
      `SELECT confdeltype FROM pg_constraint WHERE conrelid = $1::regclass AND contype = 'f'`,
      [table],
    );
    expect(fk.map((r) => r.confdeltype)).toEqual(['c']); // ON DELETE CASCADE to manual
  }

  // The CHECK really rejects an unknown kind.
  const bad = await pool.query(`INSERT INTO manual (title, kind) VALUES ('x', 'wishlist')`).catch((e: { code?: string }) => e);
  expect((bad as { code?: string }).code).toBe('23514');
}

/** The repository SQL that backs reservations, ticks and kinds, against real Postgres. */
async function exerciseRepository(pool: Pool) {
  const repo = new PgManualRepository(pool);
  const gift = await repo.createManual('Reyes', 'gift_list');
  expect(gift.kind).toBe('gift_list');

  // Claims: many concurrent attempts on one item, exactly one wins (single INSERT ... ON CONFLICT DO NOTHING).
  const attempts = await Promise.all(Array.from({ length: 12 }, (_, i) => repo.claimItem(gift.id, ITEM_A, secret(i))));
  expect(attempts.filter(Boolean)).toHaveLength(1);
  const winner = attempts.indexOf(true);
  expect(await repo.claimItem(gift.id, ITEM_A, secret(99))).toBe(false);
  expect(await repo.claimItem(gift.id, ITEM_B, secret(50))).toBe(true);
  expect((await repo.listClaimedItemIds(gift.id)).sort()).toEqual([ITEM_A, ITEM_B]);

  // Release: only with the right secret.
  expect(await repo.releaseClaim(gift.id, ITEM_A, secret(winner === 0 ? 1 : 0))).toBe('forbidden');
  expect(await repo.releaseClaim(gift.id, ITEM_A, secret(winner))).toBe('released');
  expect(await repo.releaseClaim(gift.id, ITEM_A, secret(winner))).toBe('not_found');
  expect(await repo.listClaimedItemIds(gift.id)).toEqual([ITEM_B]);
  await repo.clearClaims(gift.id);
  expect(await repo.listClaimedItemIds(gift.id)).toEqual([]);

  // Ticks: idempotent both ways.
  const list = await repo.createManual('Maleta', 'checklist');
  await repo.setItemChecked(list.id, ITEM_A, true);
  await repo.setItemChecked(list.id, ITEM_A, true);
  await repo.setItemChecked(list.id, ITEM_B, true);
  expect((await repo.listCheckedItemIds(list.id)).sort()).toEqual([ITEM_A, ITEM_B]);
  await repo.setItemChecked(list.id, ITEM_B, false);
  await repo.setItemChecked(list.id, ITEM_B, false);
  expect(await repo.listCheckedItemIds(list.id)).toEqual([ITEM_A]);

  // Kind change: does not bump updated_at, so a content save from the same base still applies.
  const before = (await repo.getManual(list.id))!;
  expect(await repo.setManualKind(list.id, 'manual')).toBe(true);
  const after = (await repo.getManual(list.id))!;
  expect(after.kind).toBe('manual');
  expect(after.updated_at).toBe(before.updated_at);
  const saved = await repo.updateManual(list.id, { title: 'Maleta 2' }, before.updated_at);
  expect(saved.status).toBe('ok');
  expect(await repo.setManualKind(randomUUID(), 'manual')).toBe(false);
  // Ticks survive the kind change at the storage level (the API hides them under another kind).
  expect(await repo.listCheckedItemIds(list.id)).toEqual([ITEM_A]);

  // Share links carry allow_check.
  const link = await repo.createShareLink({ manualId: list.id, tokenHash: hashToken(randomUUID()), label: 'Familia', allowCheck: true });
  expect(link.allow_check).toBe(true);
  expect((await repo.setShareLinkAllowCheck(link.id, false))!.allow_check).toBe(false);
  expect(await repo.setShareLinkAllowCheck(randomUUID(), true)).toBeNull();

  // Deleting a manual cascades to claims, ticks, links and images.
  await repo.claimItem(list.id, ITEM_B, secret(7));
  await repo.addImage({ id: randomUUID(), manualId: list.id, filename: 'a.png', mime: 'image/png', size: 10 });
  expect(await repo.deleteManual(list.id)).toBe(true);
  for (const table of ['item_claim', 'item_check', 'share_link', 'manual_image']) {
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM ${table} WHERE manual_id = $1`, [list.id]);
    expect(rows[0].n).toBe(0);
  }

  // Writing against a manual that no longer exists: FK violation (23503) mapped to a 404.
  const gone = list.id;
  for (const write of [
    () => repo.claimItem(gone, ITEM_A, secret(1)),
    () => repo.setItemChecked(gone, ITEM_A, true),
    () => repo.addImage({ id: randomUUID(), manualId: gone, filename: 'b.png', mime: 'image/png', size: 1 }),
  ]) {
    const err = await write().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).statusCode).toBe(404);
  }
  // Unticking on a gone manual is a no-op, not an error.
  await expect(repo.setItemChecked(gone, ITEM_A, false)).resolves.toBeUndefined();
}

describe('upgrade: database created from the schema on main before this branch', () => {
  let pool: Pool;
  const legacy = { manual: randomUUID(), image: randomUUID(), link: randomUUID() };

  beforeAll(async () => {
    pool = await freshDb('upgrade');
    await pool.query(OLD_INIT_SQL);
    // Rows as production has them today.
    await pool.query(`INSERT INTO manual (id, title, content) VALUES ($1, 'Guía de la caldera', '{"type":"doc","content":[]}')`, [legacy.manual]);
    await pool.query(`INSERT INTO manual (title) VALUES ('Otro manual')`);
    await pool.query(`INSERT INTO manual_image (id, manual_id, filename, mime, size) VALUES ($1, $2, 'f.png', 'image/png', 123)`, [legacy.image, legacy.manual]);
    await pool.query(`INSERT INTO share_link (id, manual_id, token_hash, label) VALUES ($1, $2, $3, 'Para Ana')`, [legacy.link, legacy.manual, hashToken('legacy')]);
    expect(await column(pool, 'manual', 'kind')).toBeUndefined();
  });

  it('ensureSchema runs twice without error and leaves the current schema', async () => {
    await ensureSchema(pool);
    await ensureSchema(pool);
    await expectCurrentSchema(pool);
  });

  it('existing rows are backfilled: manuals are "manual", links cannot tick, nothing else changes', async () => {
    const { rows: manuals } = await pool.query('SELECT kind, count(*)::int AS n FROM manual GROUP BY kind');
    expect(manuals).toEqual([{ kind: 'manual', n: 2 }]);
    const { rows: links } = await pool.query('SELECT id, allow_check, label FROM share_link');
    expect(links).toEqual([{ id: legacy.link, allow_check: false, label: 'Para Ana' }]);
    const repo = new PgManualRepository(pool);
    expect(await repo.findShareLinkByHash(hashToken('legacy'))).toMatchObject({ id: legacy.link, allow_check: false });
    expect((await repo.getManual(legacy.manual))!.kind).toBe('manual');
    expect((await repo.getImage(legacy.image))!.manual_id).toBe(legacy.manual);
  });

  it('PgManualRepository: claims, releases, ticks, kinds, cascade and FK mapping', async () => {
    await exerciseRepository(pool);
  });
});

describe('fresh database from the current infra/init.sql', () => {
  let pool: Pool;

  beforeAll(async () => {
    pool = await freshDb('fresh');
    await pool.query(NEW_INIT_SQL);
  });

  it('init.sql alone already gives the current schema; ensureSchema on top changes nothing', async () => {
    await expectCurrentSchema(pool);
    await ensureSchema(pool);
    await ensureSchema(pool);
    await expectCurrentSchema(pool);
  });

  it('PgManualRepository: claims, releases, ticks, kinds, cascade and FK mapping', async () => {
    await exerciseRepository(pool);
  });

  it('public HTTP claim/release round trip with the real repository', async () => {
    const repo = new PgManualRepository(pool);
    const deny: Hook = async (_req, reply) => {
      reply.code(401).send({ error: 'Unauthorized' });
    };
    const app = await buildApp({ repo, store: new FakeStore(), auth: { read: deny, readMedia: deny, write: deny } });
    try {
      const m = await repo.createManual('Lista', 'gift_list');
      await repo.updateManual(m.id, {
        content: { type: 'doc', content: [{ type: 'itemCard', attrs: { itemId: ITEM_A }, content: [{ type: 'paragraph' }] }] },
      });
      const token = 'T'.repeat(43);
      await repo.createShareLink({ manualId: m.id, tokenHash: hashToken(token), label: '' });
      const url = `/manuales/api/public/${token}/items/${ITEM_A}/claim`;

      const [r1, r2] = await Promise.all([app.inject({ method: 'POST', url }), app.inject({ method: 'POST', url, remoteAddress: '203.0.113.5' })]);
      expect([r1.statusCode, r2.statusCode].sort()).toEqual([201, 409]);
      const winner = r1.statusCode === 201 ? r1 : r2;
      const { claimSecret } = winner.json() as { claimSecret: string };

      const state = await app.inject({ method: 'GET', url: `/manuales/api/public/${token}/state` });
      expect(state.json()).toEqual({ kind: 'gift_list', claims: { [ITEM_A]: true } });
      expect((await app.inject({ method: 'DELETE', url, headers: { 'x-claim-secret': 'W'.repeat(43) } })).statusCode).toBe(403);
      expect((await app.inject({ method: 'DELETE', url, headers: { 'x-claim-secret': claimSecret } })).statusCode).toBe(204);
      expect((await app.inject({ method: 'GET', url: `/manuales/api/public/${token}/state` })).json()).toEqual({ kind: 'gift_list', claims: {} });
    } finally {
      await app.close();
    }
  });
});

describe('images pasted from another manual (real Postgres + real files)', () => {
  let pool: Pool;
  let filesDir: string;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let repo: PgManualRepository;
  let store: FailingStore;
  const UI = '/manuales/api/ui';
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 8, 7]);
  const allow: Hook = async () => undefined;

  /** Real filesystem store whose Nth copy can be made to fail. */
  class FailingStore extends FsFileStore {
    failCopyAt: number | null = null;
    private copies = 0;
    override async copy(from: string, to: string) {
      if (this.failCopyAt !== null && ++this.copies === this.failCopyAt) throw new Error('disk full');
      return super.copy(from, to);
    }
  }

  const doc = (...ids: string[]) => ({ type: 'doc', content: ids.map((imageId) => ({ type: 'image', attrs: { imageId } })) });
  const imageIds = async (manualId: string) =>
    ((await repo.getManual(manualId))!.content.content ?? []).map((n) => n.attrs?.imageId as string);
  const rowsOf = async (manualId: string) =>
    (await pool.query('SELECT id FROM manual_image WHERE manual_id = $1', [manualId])).rows.map((r) => String(r.id));

  async function upload(manualId: string, originalImageId?: string) {
    const b = '----pg';
    const field = originalImageId ? `--${b}\r\nContent-Disposition: form-data; name="originalImageId"\r\n\r\n${originalImageId}\r\n` : '';
    const payload = Buffer.concat([
      Buffer.from(`${field}--${b}\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\nContent-Type: image/png\r\n\r\n`),
      PNG,
      Buffer.from(`\r\n--${b}--\r\n`),
    ]);
    const res = await app.inject({ method: 'POST', url: `${UI}/manuals/${manualId}/images`, headers: { 'content-type': `multipart/form-data; boundary=${b}` }, payload });
    expect(res.statusCode).toBe(201);
    return (res.json() as { id: string }).id;
  }
  const save = (id: string, content: unknown, baseUpdatedAt?: string) =>
    app.inject({ method: 'PUT', url: `${UI}/manuals/${id}`, payload: { content, baseUpdatedAt } });

  beforeAll(async () => {
    pool = await freshDb('adoption');
    await ensureSchema(pool);
    filesDir = await mkdtemp(path.join(tmpdir(), 'manuales-files-'));
    repo = new PgManualRepository(pool);
    store = new FailingStore(filesDir);
    app = await buildApp({ repo, store, auth: { read: allow, readMedia: allow, write: allow } });
  });
  afterAll(async () => {
    await app?.close();
    await rm(filesDir, { recursive: true, force: true }).catch(() => undefined);
  });

  it('save copies the image into the manual, the public link serves it, and deleting the source does not break it', async () => {
    const a = await repo.createManual('A');
    const b = await repo.createManual('B');
    const original = await upload(a.id);
    const crop = await upload(a.id, original);

    const res = await save(b.id, doc(crop), b.updated_at);
    expect(res.statusCode).toBe(200);
    const { imageIdMap } = res.json() as { imageIdMap: Record<string, string> };
    const copy = imageIdMap[crop];
    expect(await imageIds(b.id)).toEqual([copy]);
    const copyRow = (await repo.getImage(copy))!;
    expect(copyRow.manual_id).toBe(b.id);
    const copiedOriginal = (await repo.getImage(copyRow.original_image_id!))!;
    expect(copiedOriginal.manual_id).toBe(b.id);
    expect(await readFile(path.join(filesDir, 'images', b.id, copyRow.filename))).toEqual(PNG);

    const token = 'P'.repeat(43);
    await repo.createShareLink({ manualId: b.id, tokenHash: hashToken(token), label: '' });
    const pub = () => app.inject({ method: 'GET', url: `/manuales/api/public/${token}/images/${copy}` });
    expect((await pub()).statusCode).toBe(200);

    expect((await app.inject({ method: 'DELETE', url: `${UI}/manuals/${a.id}` })).statusCode).toBe(204);
    expect((await pub()).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `${UI}/images/${copy}/info` })).json()).toMatchObject({
      originalImageId: copiedOriginal.id,
    });
  });

  it('a mid-copy failure leaves no row, no file and no content change; unknown ids are kept', async () => {
    const a = await repo.createManual('A');
    const b = await repo.createManual('B');
    const one = await upload(a.id);
    const two = await upload(a.id);
    store.failCopyAt = 2;
    expect((await save(b.id, doc(one, two))).statusCode).toBe(500);
    store.failCopyAt = null;
    expect(await rowsOf(b.id)).toEqual([]);
    // The dir may exist (created by the first copy) but must be empty.
    expect(await readdir(path.join(filesDir, 'images', b.id)).catch(() => [])).toEqual([]);

    const unknown = randomUUID();
    const ok = await save(b.id, doc(unknown));
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ imageIdMap: {} });
    expect(await imageIds(b.id)).toEqual([unknown]);
  });

  it('the rows and the content update are one transaction', async () => {
    const b = await repo.createManual('B');
    const existing = await upload(b.id);
    // A duplicate primary key on the second row fails the transaction: nothing of it may remain.
    const fresh = randomUUID();
    const err = await repo
      .updateManual(b.id, { content: doc(fresh) }, undefined, [
        { id: fresh, manualId: b.id, filename: `${fresh}.png`, mime: 'image/png', size: 1 },
        { id: existing, manualId: b.id, filename: 'dup.png', mime: 'image/png', size: 1 },
      ])
      .catch((e: { code?: string }) => e);
    expect((err as { code?: string }).code).toBe('23505');
    expect(await repo.getImage(fresh)).toBeNull();
    // Content unchanged: still the empty document createManual stored.
    expect((await repo.getManual(b.id))!.content).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] });
  });

  it('a stale save inserts no row', async () => {
    const a = await repo.createManual('A');
    const b = await repo.createManual('B');
    const img = await upload(a.id);
    expect((await save(b.id, doc(img), '2020-01-01T00:00:00.000Z')).statusCode).toBe(409);
    expect(await rowsOf(b.id)).toEqual([]);
  });

  it('startup repair fixes pre-existing foreign references and is idempotent', async () => {
    const a = await repo.createManual('A');
    const b = await repo.createManual('B');
    const img = await upload(a.id);
    await pool.query('UPDATE manual SET content = $2 WHERE id = $1', [b.id, JSON.stringify(doc(img))]);

    const first = await repairForeignImageReferences(repo, store);
    expect(first.manuals).toBeGreaterThanOrEqual(1);
    const [copy] = await imageIds(b.id);
    expect(copy).not.toBe(img);
    expect((await repo.getImage(copy))!.manual_id).toBe(b.id);

    const updatedAt = (await repo.getManual(b.id))!.updated_at;
    expect(await repairForeignImageReferences(repo, store)).toEqual({ manuals: 0, images: 0 });
    expect((await repo.getManual(b.id))!.updated_at).toBe(updatedAt);
  });
});
