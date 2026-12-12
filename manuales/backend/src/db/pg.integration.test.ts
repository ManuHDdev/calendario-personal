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
 * - the 14-day reveal boundary of reservations, computed by Postgres with its own clock, and the reserver-name
 *   column added to a database that already had reservations;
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

const OLD_INIT_SQL = readFileSync(path.join(__dirname, 'fixtures', 'init.origin-main.sql'), 'utf8').replace(/\r\n/g, '\n');
const NEW_INIT_SQL = readFileSync(path.join(__dirname, '..', '..', '..', 'infra', 'init.sql'), 'utf8').replace(/\r\n/g, '\n'); // CRLF checkouts (core.autocrlf)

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
  expect(await column(pool, 'item_claim', 'claimer_name')).toEqual({ data_type: 'text', is_nullable: 'YES', column_default: null });
  expect(await column(pool, 'item_claim', 'share_link_id')).toEqual({ data_type: 'uuid', is_nullable: 'YES', column_default: null });
  // Exactly one FK from item_claim to share_link (not re-added on every start), ON DELETE SET NULL.
  const { rows: linkFk } = await pool.query(
    `SELECT conname, confdeltype FROM pg_constraint WHERE conrelid = 'item_claim'::regclass AND confrelid = 'share_link'::regclass`,
  );
  expect(linkFk).toEqual([{ conname: 'item_claim_share_link_fk', confdeltype: 'n' }]);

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
    // ON DELETE CASCADE to manual (item_claim also has the SET NULL one to share_link, checked above).
    expect(fk.map((r) => r.confdeltype).filter((t) => t === 'c')).toEqual(['c']);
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
  const tia = await repo.createShareLink({ manualId: gift.id, tokenHash: hashToken(randomUUID()), label: 'Tía Ana' });
  const amigos = await repo.createShareLink({ manualId: gift.id, tokenHash: hashToken(randomUUID()), label: '' });
  const claimVia = (itemId: string, n: number, shareLinkId = tia.id, claimerName: string | null = 'Ana') =>
    repo.claimItem({ manualId: gift.id, itemId, secretHash: secret(n), claimerName, shareLinkId });
  const ids = async () => (await repo.listClaims(gift.id)).map((c) => c.itemId).sort();

  // Claims: many concurrent attempts on one item, exactly one wins (single INSERT ... ON CONFLICT DO NOTHING).
  const attempts = await Promise.all(Array.from({ length: 12 }, (_, i) => claimVia(ITEM_A, i)));
  expect(attempts.filter(Boolean)).toHaveLength(1);
  const winner = attempts.indexOf(true);
  expect(await claimVia(ITEM_A, 99)).toBe(false);
  expect(await claimVia(ITEM_B, 50, amigos.id, null)).toBe(true);
  expect((await repo.listClaims(gift.id)).sort((a, b) => a.itemId.localeCompare(b.itemId))).toEqual([
    { itemId: ITEM_A, shareLinkId: tia.id },
    { itemId: ITEM_B, shareLinkId: amigos.id },
  ]);

  // Release: with the right secret, or through the link the claim was made with. Nothing else.
  const wrong = secret(winner === 0 ? 1 : 0);
  expect(await repo.releaseClaim(gift.id, ITEM_A, { secretHash: wrong, shareLinkId: amigos.id })).toBe('forbidden');
  expect(await repo.releaseClaim(gift.id, ITEM_A, { secretHash: null, shareLinkId: amigos.id })).toBe('forbidden');
  expect(await repo.releaseClaim(gift.id, ITEM_A, { secretHash: secret(winner), shareLinkId: amigos.id })).toBe('released');
  expect(await repo.releaseClaim(gift.id, ITEM_A, { secretHash: secret(winner), shareLinkId: amigos.id })).toBe('not_found');
  expect(await repo.releaseClaim(gift.id, ITEM_B, { secretHash: null, shareLinkId: amigos.id })).toBe('released');
  expect(await ids()).toEqual([]);
  // A claim with no recorded link (legacy) only goes with its secret: NULL never equals the request's link.
  expect(await claimVia(ITEM_A, 3)).toBe(true);
  await pool.query('UPDATE item_claim SET share_link_id = NULL WHERE manual_id = $1', [gift.id]);
  expect(await repo.releaseClaim(gift.id, ITEM_A, { secretHash: null, shareLinkId: tia.id })).toBe('forbidden');
  expect(await repo.releaseClaim(gift.id, ITEM_A, { secretHash: secret(3), shareLinkId: tia.id })).toBe('released');
  expect(await claimVia(ITEM_B, 4)).toBe(true);
  await repo.clearClaims(gift.id);
  expect(await ids()).toEqual([]);

  // Reveal boundary, computed by Postgres with its own NOW(): rows are backdated relative to the DB clock.
  const backdate = (itemId: string, interval: string) =>
    pool.query(`UPDATE item_claim SET created_at = NOW() - $3::interval WHERE manual_id = $1 AND item_id = $2`, [gift.id, itemId, interval]);
  expect(await claimVia(ITEM_A, 1, tia.id, 'Ana')).toBe(true);
  expect(await claimVia(ITEM_B, 2, amigos.id, 'Luis')).toBe(true);
  expect(await repo.listRevealedClaims(gift.id, 14)).toEqual([]);
  await backdate(ITEM_A, '13 days 23 hours 59 minutes');
  await backdate(ITEM_B, '14 days 1 minute');
  const revealed = await repo.listRevealedClaims(gift.id, 14);
  expect(revealed).toEqual([{ itemId: ITEM_B, name: 'Luis', linkLabel: null, linkRevoked: false, reservedAt: expect.any(String) }]);
  const { rows: age } = await pool.query(`SELECT NOW() - $1::timestamptz >= interval '14 days' AS old`, [revealed[0].reservedAt]);
  expect(age[0].old).toBe(true);
  await backdate(ITEM_A, '14 days');
  expect((await repo.listRevealedClaims(gift.id, 14)).map((c) => c.itemId)).toEqual([ITEM_B, ITEM_A]);
  // Revoking the link keeps the claim; the reveal says the link was revoked.
  await repo.revokeShareLink(tia.id);
  expect((await repo.listRevealedClaims(gift.id, 14)).find((c) => c.itemId === ITEM_A)).toEqual({
    itemId: ITEM_A,
    name: 'Ana',
    linkLabel: 'Tía Ana',
    linkRevoked: true,
    reservedAt: expect.any(String),
  });
  // Legacy row: no name, no link.
  await pool.query(`UPDATE item_claim SET claimer_name = NULL, share_link_id = NULL WHERE manual_id = $1 AND item_id = $2`, [gift.id, ITEM_A]);
  expect((await repo.listRevealedClaims(gift.id, 14)).find((c) => c.itemId === ITEM_A)).toMatchObject({ name: null, linkLabel: null, linkRevoked: false });
  // The FK: deleting a link row (never done by the app, links are only revoked) keeps its claims, unlinked.
  await pool.query('DELETE FROM share_link WHERE id = $1', [amigos.id]);
  expect(await repo.listClaims(gift.id)).toContainEqual({ itemId: ITEM_B, shareLinkId: null });
  const badLink = await pool
    .query(`INSERT INTO item_claim (manual_id, item_id, claim_secret_hash, share_link_id) VALUES ($1, $2, 'h', $3)`, [gift.id, randomUUID(), randomUUID()])
    .catch((e: { code?: string }) => e);
  expect((badLink as { code?: string }).code).toBe('23503');
  // Releasing removes it from the owner's view.
  expect(await repo.releaseClaim(gift.id, ITEM_B, { secretHash: secret(2), shareLinkId: tia.id })).toBe('released');
  expect((await repo.listRevealedClaims(gift.id, 14)).map((c) => c.itemId)).toEqual([ITEM_A]);
  await repo.clearClaims(gift.id);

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
  const listLink = await repo.createShareLink({ manualId: list.id, tokenHash: hashToken(randomUUID()), label: '' });
  await repo.claimItem({ manualId: list.id, itemId: ITEM_B, secretHash: secret(7), claimerName: null, shareLinkId: listLink.id });
  await repo.addImage({ id: randomUUID(), manualId: list.id, filename: 'a.png', mime: 'image/png', size: 10 });
  expect(await repo.deleteManual(list.id)).toBe(true);
  for (const table of ['item_claim', 'item_check', 'share_link', 'manual_image']) {
    const { rows } = await pool.query(`SELECT count(*)::int AS n FROM ${table} WHERE manual_id = $1`, [list.id]);
    expect(rows[0].n).toBe(0);
  }

  // Writing against a manual that no longer exists: FK violation (23503) mapped to a 404.
  const gone = list.id;
  for (const write of [
    () => repo.claimItem({ manualId: gone, itemId: ITEM_A, secretHash: secret(1), claimerName: null, shareLinkId: listLink.id }),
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

describe('upgrade: database with reservations but before reserver names and links', () => {
  let pool: Pool;
  const manualId = randomUUID();

  beforeAll(async () => {
    pool = await freshDb('names_upgrade');
    // The current schema minus everything this change adds to item_claim (name, link column and its FK).
    const withoutNames = NEW_INIT_SQL.replace(/-- Optional name the reserver gave[\s\S]*?\$\$;\n/, '');
    expect(withoutNames).not.toMatch(/ADD COLUMN IF NOT EXISTS (claimer_name|share_link_id)|item_claim_share_link_fk/);
    expect(withoutNames).not.toBe(NEW_INIT_SQL);
    await pool.query(withoutNames);
    expect(await column(pool, 'item_claim', 'claimer_name')).toBeUndefined();
    await pool.query(`INSERT INTO manual (id, title, kind) VALUES ($1, 'Reyes', 'gift_list')`, [manualId]);
    await pool.query(
      `INSERT INTO item_claim (manual_id, item_id, claim_secret_hash, created_at) VALUES ($1, $2, $3, NOW() - interval '20 days')`,
      [manualId, ITEM_A, secret(1)],
    );
  });

  it('ensureSchema adds claimer_name and share_link_id (+ FK, once) idempotently; the old claim stays nameless and unlinked', async () => {
    await ensureSchema(pool);
    await ensureSchema(pool);
    await expectCurrentSchema(pool);
    const repo = new PgManualRepository(pool);
    expect(await repo.listClaims(manualId)).toEqual([{ itemId: ITEM_A, shareLinkId: null }]);
    expect(await repo.listRevealedClaims(manualId, 14)).toEqual([
      { itemId: ITEM_A, name: null, linkLabel: null, linkRevoked: false, reservedAt: expect.any(String) },
    ]);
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

      const [r1, r2] = await Promise.all([
        app.inject({ method: 'POST', url, payload: { name: 'Ana' } }),
        app.inject({ method: 'POST', url, payload: { name: 'Luis' }, remoteAddress: '203.0.113.5' }),
      ]);
      expect((await app.inject({ method: 'POST', url, payload: { name: 'x'.repeat(61) } })).statusCode).toBe(400);
      expect([r1.statusCode, r2.statusCode].sort()).toEqual([201, 409]);
      const winner = r1.statusCode === 201 ? r1 : r2;
      const { claimSecret } = winner.json() as { claimSecret: string };

      const state = await app.inject({ method: 'GET', url: `/manuales/api/public/${token}/state` });
      expect(state.json()).toEqual({ kind: 'gift_list', claims: { [ITEM_A]: true }, ownLinkClaims: { [ITEM_A]: true } });
      // Through another link: only the secret releases it.
      const otherToken = 'U'.repeat(43);
      await repo.createShareLink({ manualId: m.id, tokenHash: hashToken(otherToken), label: '' });
      const otherUrl = `/manuales/api/public/${otherToken}/items/${ITEM_A}/claim`;
      expect((await app.inject({ method: 'GET', url: `/manuales/api/public/${otherToken}/state` })).json()).toMatchObject({ ownLinkClaims: {} });
      expect((await app.inject({ method: 'DELETE', url: otherUrl, headers: { 'x-claim-secret': 'W'.repeat(43) } })).statusCode).toBe(403);
      expect((await app.inject({ method: 'DELETE', url: otherUrl, headers: { 'x-claim-secret': claimSecret } })).statusCode).toBe(204);
      expect((await app.inject({ method: 'GET', url: `/manuales/api/public/${token}/state` })).json()).toEqual({ kind: 'gift_list', claims: {}, ownLinkClaims: {} });
      // Through the same link: no secret needed (the same person on another device).
      expect((await app.inject({ method: 'POST', url, payload: {} })).statusCode).toBe(201);
      expect((await app.inject({ method: 'DELETE', url })).statusCode).toBe(204);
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
