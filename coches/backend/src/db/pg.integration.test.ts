/**
 * Real-Postgres integration test (opt-in: `npm run test:pg`). Throwaway PostgreSQL 15 through
 * `embedded-postgres` (real binaries, no Docker). Covers what the fake repository cannot: the schema applied
 * twice, the real SQL, soft-delete cascades, the unique index, DATE handling and concurrency.
 */
import EmbeddedPostgres from 'embedded-postgres';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { PIEZAS_POR_DEFECTO } from '../domain/piezasPorDefecto';
import { ensureSchema } from './ensureSchema';
import { PgCochesRepository } from './repository';

let server: EmbeddedPostgres;
let dataDir: string;
let pool: Pool;
let repo: PgCochesRepository;

const puertoLibre = () =>
  new Promise<number>((resolve, reject) => {
    const srv = createServer();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address() as { port: number };
      srv.close(() => resolve(port));
    });
  });

beforeAll(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), 'coches-pg-'));
  const port = await puertoLibre();
  server = new EmbeddedPostgres({
    databaseDir: dataDir, port, user: 'postgres', password: 'password', persistent: false,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: () => undefined, onError: () => undefined,
  });
  await server.initialise();
  await server.start();
  await server.createDatabase('coches');
  pool = new Pool({ host: '127.0.0.1', port, user: 'postgres', password: 'password', database: 'coches' });
  // Volume created by init.sql, then two backend starts.
  await pool.query(readFileSync(path.join(__dirname, '..', '..', '..', 'infra', 'init.sql'), 'utf8'));
  await ensureSchema(pool);
  await ensureSchema(pool);
  repo = new PgCochesRepository(pool);
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await server?.stop();
  await rm(dataDir, { recursive: true, force: true }).catch(() => undefined);
}, 60_000);

beforeEach(() => pool.query('TRUNCATE coche, pieza, cambio'));

const golf = { nombre: 'Golf', matricula: '1234 BCD', kilometros: 100_000, notas: null };
const cambio = { fecha: '2026-03-29', kilometros: null, coste: null, taller: null, notas: null };
const activos = async (tabla: string) =>
  (await pool.query(`SELECT count(*)::int AS n FROM ${tabla} WHERE activo AND deleted_at IS NULL`)).rows[0].n as number;

it('creates the car with the default parts in order', async () => {
  const c = await repo.crearCoche(golf);
  const piezas = await repo.listarPiezas([c.id]);
  expect(piezas.map((p) => [p.nombre, p.categoria])).toEqual(PIEZAS_POR_DEFECTO.map((p) => [p.nombre, p.categoria]));
  expect(piezas[0]).toMatchObject({ cocheId: c.id, intervaloKm: null, ultimoCambio: null, orden: 1 });
});

it('keeps plates unique among active cars, ignoring separators, also under concurrency', async () => {
  const alta = await Promise.allSettled(['1234 BCD', '1234-BCD', '1234BCD'].map((matricula) => repo.crearCoche({ ...golf, matricula })));
  expect(alta.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  for (const r of alta) if (r.status === 'rejected') expect(r.reason).toMatchObject({ statusCode: 409 });
  expect(await activos('pieza')).toBe(20); // the rejected ones left nothing behind
  const otro = await repo.crearCoche({ ...golf, matricula: 'M-1-A' });
  await expect(repo.editarCoche(otro.id, { matricula: '1234 BCD' })).rejects.toMatchObject({ statusCode: 409 });
  const [primero] = (await repo.listarCoches()).filter((c) => c.id !== otro.id);
  await repo.borrarCoche(primero.id);
  await repo.crearCoche(golf);
});

it('round-trips a change: plain date, cost, last change by date then id', async () => {
  const c = await repo.crearCoche(golf);
  const [p] = await repo.listarPiezas([c.id]);
  const a = await repo.crearCambio(p.id, { ...cambio, kilometros: 90_000, coste: 1234.56, taller: 'Paco', notas: '5W30' });
  expect(a).toEqual({ id: a!.id, piezaId: p.id, fecha: '2026-03-29', kilometros: 90_000, coste: 1234.56, taller: 'Paco', notas: '5W30' });
  const b = await repo.crearCambio(p.id, cambio);
  await repo.crearCambio(p.id, { ...cambio, fecha: '2020-01-01' });
  expect((await repo.obtenerPieza(p.id))!.ultimoCambio).toEqual({ id: b!.id, fecha: '2026-03-29', kilometros: null });
  expect((await repo.listarCambios(p.id)).map((x) => x.fecha)).toEqual(['2026-03-29', '2026-03-29', '2020-01-01']);
  expect(await repo.editarCambio(b!.id, { ...cambio, fecha: '2019-05-05' })).toMatchObject({ fecha: '2019-05-05' });
  expect(await repo.borrarCambio(a!.id)).toBe(true);
  expect(await repo.borrarCambio(a!.id)).toBe(false);
  expect((await repo.obtenerPieza(p.id))!.ultimoCambio!.fecha).toBe('2020-01-01');
});

it('raises the km to the maximum under concurrent changes and never lowers them', async () => {
  const c = await repo.crearCoche({ ...golf, kilometros: null });
  const [p, q] = await repo.listarPiezas([c.id]);
  await Promise.all([5, 9, 3, 7].map((n, i) => repo.crearCambio(i % 2 ? p.id : q.id, { ...cambio, kilometros: n * 1000 })));
  expect((await repo.obtenerCoche(c.id))!.kilometros).toBe(9000);
  await repo.crearCambio(p.id, { ...cambio, kilometros: 10 });
  expect((await repo.obtenerCoche(c.id))!.kilometros).toBe(9000);
});

it('edits and deletes a part with its changes', async () => {
  const c = await repo.crearCoche(golf);
  const p = (await repo.crearPieza(c.id, { nombre: 'Embrague', categoria: 'motor', intervaloKm: null, intervaloMeses: null }))!;
  expect(p.orden).toBe(21);
  expect(await repo.editarPieza(p.id, { intervaloKm: 5, nombre: 'Kit' })).toMatchObject({ intervaloKm: 5, nombre: 'Kit', categoria: 'motor' });
  const x = (await repo.crearCambio(p.id, cambio))!;
  expect(await repo.borrarPieza(p.id)).toBe(true);
  expect(await activos('cambio')).toBe(0);
  expect(await repo.obtenerPieza(p.id)).toBeNull();
  expect(await repo.crearCambio(p.id, cambio)).toBeNull();
  expect(await repo.editarCambio(x.id, cambio)).toBeNull();
  expect(await repo.editarPieza(p.id, { nombre: 'Z' })).toBeNull();
});

it('deleting a car soft-deletes everything below it, only its own, even with writes in flight', async () => {
  const c = await repo.crearCoche(golf);
  const otro = await repo.crearCoche({ ...golf, matricula: 'M-1-A' });
  const [p] = await repo.listarPiezas([c.id]);
  await Promise.all([
    repo.crearCambio(p.id, cambio),
    repo.borrarCoche(c.id),
    repo.crearCambio(p.id, cambio),
    repo.crearPieza(c.id, { nombre: 'X', categoria: 'otros', intervaloKm: null, intervaloMeses: null }),
  ]);
  expect(await repo.obtenerCoche(c.id)).toBeNull();
  expect(await activos('cambio')).toBe(0);
  expect(await activos('pieza')).toBe(20);
  expect(await repo.listarPiezas([otro.id])).toHaveLength(20);
  expect((await pool.query('SELECT count(*)::int AS n FROM coche')).rows[0].n).toBe(2); // rows are kept
  expect(await repo.borrarCoche(c.id)).toBe(false);
});
