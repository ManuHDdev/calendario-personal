/**
 * Real-Postgres integration test (opt-in: `npm run test:pg`). Throwaway PostgreSQL 15 through
 * `embedded-postgres` (real binaries, no Docker). Covers what the fake repository cannot: the schema applied
 * twice, the real SQL, the locks under concurrency and the seed.
 */
import EmbeddedPostgres from 'embedded-postgres';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { aDatos } from '../domain/intercambio';
import type { Parte } from '../domain/temario';
import { crearServicioBanco } from '../servicios/banco';
import { leerSemilla, sembrar } from '../servicios/semilla';
import { crearServicioTests } from '../servicios/tests';
import { bancoGenerado, rngDe, unaPregunta } from '../testing/fabrica';
import { ensureSchema } from './ensureSchema';
import { PgRadioaficionadoRepository } from './repository';

let server: EmbeddedPostgres;
let dataDir: string;
let pool: Pool;
let repo: PgRadioaficionadoRepository;
let ahora = Date.parse('2026-12-29T10:00:00Z');
const MIN = 60_000;
const reloj = () => new Date(ahora);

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
  dataDir = await mkdtemp(path.join(tmpdir(), 'radioaficionado-pg-'));
  const port = await puertoLibre();
  server = new EmbeddedPostgres({
    databaseDir: dataDir, port, user: 'postgres', password: 'password', persistent: false,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: () => undefined, onError: () => undefined,
  });
  await server.initialise();
  await server.start();
  await server.createDatabase('radioaficionado');
  pool = new Pool({ host: '127.0.0.1', port, user: 'postgres', password: 'password', database: 'radioaficionado' });
  // Volume created by init.sql, then two backend starts.
  await pool.query(readFileSync(path.join(__dirname, '..', '..', '..', 'infra', 'init.sql'), 'utf8'));
  await ensureSchema(pool);
  await ensureSchema(pool);
  repo = new PgRadioaficionadoRepository(pool);
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await server?.stop();
  await rm(dataDir, { recursive: true, force: true }).catch(() => undefined);
}, 60_000);

beforeEach(() => pool.query('TRUNCATE pregunta, opcion, test, test_parte, test_pregunta, progreso_pregunta, reporte'));

const servicio = () => crearServicioTests({ repo, reloj, rng: rngDe(3) });
const contar = async (sql: string) => (await pool.query(`SELECT count(*)::int AS n FROM ${sql}`)).rows[0].n as number;
type Vista = Awaited<ReturnType<ReturnType<typeof servicio>['crear']>>;
const opcion = (q: Vista['preguntas'][number], bien: boolean) => q.opciones.find((o) => o.texto.startsWith('Correcta') === bien)!.id;
const contestar = async (s: ReturnType<typeof servicio>, u: string, t: Vista, bien: number, mal = 0) => {
  for (const [i, q] of t.preguntas.slice(0, bien + mal).entries()) await s.responder(u, t.id, q.n, opcion(q, i < bien));
};

it('seeds the shipped bank once, without touching edited questions', async () => {
  const semilla = leerSemilla();
  // Two backends starting at the same time.
  const altas = await Promise.all([sembrar(repo), sembrar(repo)]);
  expect(altas.sort((a, b) => a - b)).toEqual([0, semilla.length]);
  const todas = await repo.exportar({});
  expect(todas.map(aDatos)).toEqual(semilla);
  expect(await contar('opcion')).toBe(semilla.length * 4);
  // Neither with its key changed or removed, nor in any other state, does the original come back.
  await repo.editarPregunta(todas[0].id, { ...semilla[0], clave: 'otra-clave', enunciado: 'Editada', estado: 'retirada' });
  await repo.editarPregunta(todas[1].id, { ...semilla[1], clave: null });
  expect(await sembrar(repo)).toBe(0);
  expect(await contar('pregunta')).toBe(semilla.length);
  expect(await repo.obtenerPregunta(todas[0].id)).toMatchObject({ enunciado: 'Editada', estado: 'retirada' });
});

it('stores the right answer by id: editing keeps the option ids and the database checks them', async () => {
  const [id] = await repo.crearPreguntas([unaPregunta({ clave: 'a', correcta: 2, fecha: '2026-03-29' })]);
  const antes = (await repo.obtenerPregunta(id))!;
  expect(antes.opciones.findIndex((o) => o.id === antes.correctaId)).toBe(2);
  const despues = (await repo.editarPregunta(id, unaPregunta({ clave: 'a', opciones: ['w', 'x', 'y', 'z'], correcta: 0, fecha: '2026-03-29' })))!;
  expect(despues.opciones).toEqual(antes.opciones.map((o, i) => ({ id: o.id, texto: 'wxyz'[i] })));
  expect(despues.correctaId).toBe(antes.opciones[0].id);
  expect(despues.fecha).toBe('2026-03-29');
  expect(await repo.editarPregunta(id + 1000, unaPregunta())).toBeNull();
  await expect(pool.query('UPDATE pregunta SET correcta_id = correcta_id + 1000')).rejects.toThrow(/fk_pregunta_correcta/);
});

it('a repeated key rejects the whole batch', async () => {
  await repo.crearPreguntas([unaPregunta({ clave: 'a' })]);
  await expect(repo.crearPreguntas([unaPregunta({ clave: 'b' }), unaPregunta({ clave: 'a' })])).rejects.toMatchObject({ statusCode: 409 });
  expect(await contar('pregunta')).toBe(1);
  expect(await contar('opcion')).toBe(4);
});

it('takes a whole mock: recovery, expiry, percentages with blanks and review', async () => {
  await repo.sembrar(bancoGenerado(5));
  const s = servicio();
  const t = await s.crear('ana', { modo: 'simulacro' });
  expect(t.preguntas).toHaveLength(30);
  expect(await contar('test_pregunta')).toBe(60);
  await contestar(s, 'ana', t, 16, 4);
  await s.responder('ana', t.id, t.preguntas[19].n, null); // cleared
  ahora += 10 * MIN;
  const r = await s.ver('ana', t.id);
  expect(r.partes[0].restanteMs).toBe(35 * MIN);
  expect(r.contestadas).toBe(19);
  expect(await repo.aciertosPorTema('ana')).toEqual([]);
  ahora += 35 * MIN;
  await expect(s.responder('ana', t.id, t.preguntas[25].n, opcion(t.preguntas[25], true))).rejects.toMatchObject({ code: 'ParteEntregada' });
  // The rejected answer still left the part delivered, at the time it expired.
  expect((await pool.query("SELECT entregada_at FROM test_parte WHERE parte = 'tecnica'")).rows[0].entregada_at).toEqual(new Date(ahora));
  const p2 = await s.iniciar('ana', t.id, 'normativa');
  await contestar(s, 'ana', p2, 30);
  const fin = await s.entregar('ana', t.id, 'normativa');
  expect(fin.partes.map((p) => p.aciertos)).toEqual([16, 30]);
  expect(fin.aprobado).toBe(true);

  const p = await s.progreso('ana');
  // Blanks of a part that was taken count as failures.
  expect(p.partes.map((x) => [x.corregidas, x.aciertos])).toEqual([[30, 16], [30, 30]]);
  expect(p.repaso).toEqual({ tecnica: 14, normativa: 0 });
  expect(p.simulacros).toEqual([{ id: t.id, fecha: new Date(ahora), aciertos: { tecnica: 16, normativa: 30 } }]);
  expect(await s.historial('ana', 1)).toMatchObject({ total: 1, tests: [{ contestadas: 49, aprobado: true }] });
  expect((await s.historial('luis', 1)).total).toBe(0);
  await expect(s.ver('luis', t.id)).rejects.toMatchObject({ statusCode: 404 });

  const repaso = await s.crear('ana', { modo: 'repaso', numero: 14 });
  await contestar(s, 'ana', repaso, 14);
  expect(await repo.pendientesRepaso('ana')).toEqual({ tecnica: 14, normativa: 0 });
  for (let i = 0; i < 2; i++) await contestar(s, 'ana', await s.crear('ana', { modo: 'repaso', numero: 14 }), 14);
  expect(await repo.pendientesRepaso('ana')).toEqual({ tecnica: 0, normativa: 0 });
});

it('percentages leave out parts never started, running exams and unanswered practice questions', async () => {
  await repo.sembrar(bancoGenerado(5));
  const s = servicio();
  const corregidas = async () => (await s.progreso('ana')).partes.map((x) => [x.corregidas, x.aciertos]);
  const practica = await s.crear('ana', { modo: 'practica', temas: ['n1'], numero: 5 });
  await contestar(s, 'ana', practica, 1, 1);
  const t = await s.crear('ana', { modo: 'simulacro' });
  await contestar(s, 'ana', t, 2);
  expect(await corregidas()).toEqual([[0, 0], [2, 1]]);
  await s.terminar('ana', practica.id);
  await s.terminar('ana', t.id);
  expect(await corregidas()).toEqual([[30, 2], [2, 1]]);
});

it('simultaneous deliveries, answers and sweeps leave one result', async () => {
  await repo.sembrar(bancoGenerado(5));
  const s = servicio();
  const t = await s.crear('ana', { modo: 'parte', parte: 'tecnica' });
  await contestar(s, 'ana', t, 3);
  ahora += 45 * MIN;
  const r = await Promise.allSettled([
    ...Array.from({ length: 6 }, () => s.entregar('ana', t.id, 'tecnica')),
    s.barrer(), s.barrer(), s.terminar('ana', t.id),
    s.responder('ana', t.id, 9, opcion(t.preguntas[8], true)),
  ]);
  expect(r.filter((x) => x.status === 'rejected')).toHaveLength(1);
  const vistas = r.slice(0, 6).map((x) => (x as PromiseFulfilledResult<Vista>).value);
  for (const v of vistas) expect(v).toMatchObject({ terminadoAt: new Date(ahora), partes: [{ aciertos: 3, total: 30 }] });
  expect(await contar('progreso_pregunta WHERE vistas = 1')).toBe(30);
  expect(await contar('progreso_pregunta')).toBe(30);
});

it('two exams created at once: one wins and the other learns its id', async () => {
  await repo.sembrar(bancoGenerado(5));
  const s = servicio();
  const r = await Promise.allSettled(['tecnica', 'normativa', 'tecnica'].map((parte) => s.crear('ana', { modo: 'parte', parte: parte as Parte })));
  const bien = r.filter((x) => x.status === 'fulfilled') as PromiseFulfilledResult<Vista>[];
  expect(bien).toHaveLength(1);
  for (const x of r) if (x.status === 'rejected') expect(x.reason).toMatchObject({ code: 'ExamenEnCurso', detalle: { testId: bien[0].value.id } });
  await s.terminar('ana', bien[0].value.id);
  // A rejected creation leaves the previous practice open.
  const p = await s.crear('ana', { modo: 'practica', temas: ['t1'], numero: 2 });
  await expect(s.crear('ana', { modo: 'practica', temas: ['t1'], numero: 50 })).rejects.toMatchObject({ statusCode: 422 });
  expect((await s.activos('ana')).practica).toMatchObject({ id: p.id });
});

it('no practice while an exam is open, even if both are asked for at once; an expired exam is delivered first', async () => {
  await repo.sembrar(bancoGenerado(5));
  const s = servicio();
  const practica = await s.crear('ana', { modo: 'practica', temas: ['t1'], numero: 3 });
  const t = await s.crear('ana', { modo: 'parte', parte: 'tecnica' });
  const bloqueo = { statusCode: 409, code: 'ExamenEnCurso', detalle: { testId: t.id } };
  await expect(s.crear('ana', { modo: 'practica', temas: ['t1'], numero: 3 })).rejects.toMatchObject(bloqueo);
  await expect(contestar(s, 'ana', practica, 1)).rejects.toMatchObject(bloqueo);
  expect(await contar('test_pregunta WHERE elegida_id IS NOT NULL')).toBe(0);
  ahora += 45 * MIN;
  await contestar(s, 'ana', practica, 1);
  expect(await s.ver('ana', t.id)).toMatchObject({ terminadoAt: new Date(ahora) });

  const r = await Promise.allSettled([
    s.crear('luis', { modo: 'parte', parte: 'tecnica' }), s.crear('luis', { modo: 'practica', temas: ['t1'], numero: 1 }),
  ]);
  const abiertos = await s.activos('luis');
  expect(abiertos.examen).not.toBeNull();
  if (r[1].status === 'fulfilled') await expect(contestar(s, 'luis', r[1].value, 1)).rejects.toMatchObject({ code: 'ExamenEnCurso' });
});

it('old results do not change when the question is edited or retired', async () => {
  await repo.sembrar(bancoGenerado(5));
  const s = servicio();
  const t = await s.crear('ana', { modo: 'practica', temas: ['t1', 'n1'], numero: 4 });
  await contestar(s, 'ana', t, 4);
  const { ahora: _a, ...antes } = await s.ver('ana', t.id);
  for (const q of t.preguntas) {
    await repo.editarPregunta(q.preguntaId, unaPregunta({ tema: 't9', enunciado: 'x', opciones: ['1', '2', '3', '4'], correcta: 3, estado: 'retirada' }));
  }
  const { ahora: _b, ...despues } = await s.ver('ana', t.id);
  expect(despues).toEqual(antes);
  expect(despues.partes.map((p) => p.total)).toEqual([2, 2]);
});

it('searches, counts and exports with the same filters', async () => {
  await repo.sembrar(bancoGenerado(2));
  const [id] = await repo.crearPreguntas([
    unaPregunta({ enunciado: 'Señal con ÑANDÚ al 100%_a\\b', opciones: ['Inducción', 'b', 'c', 'd'], estado: 'dudosa', fuente: 'URE' }),
  ]);
  const ids = async (texto: string) => (await repo.listarPreguntas({ texto }, 1)).preguntas.map((p) => p.id);
  for (const t of ['senal nandu', 'ÑANDÚ', 'induccion', '100%_', 'a\\b', `#${id}`]) expect(await ids(t), t).toEqual([id]);
  expect(await ids('100__')).toEqual([]);
  expect((await repo.listarPreguntas({ parte: 'normativa', tema: 'n1', estado: 'verificada', fuente: 'propia' }, 1)).total).toBe(2);
  expect((await repo.listarPreguntas({}, 2)).preguntas).toHaveLength(19);
  expect(await repo.exportar({ fuente: 'URE' })).toHaveLength(1);
  const r = await crearServicioBanco(repo).resumen();
  expect(r).toMatchObject({ total: 39, estados: { verificada: 38, dudosa: 1 } });
});

it('keeps one open report per user and question', async () => {
  const [id] = await repo.crearPreguntas([unaPregunta()]);
  const avisar = (usuario: string, comentario: string | null = null) => repo.crearReporte({ preguntaId: id, usuario, motivo: 'otro', comentario });
  expect(await Promise.all([avisar('ana', 'uno'), avisar('ana', 'dos'), avisar('luis')])).toEqual([true, true, true]);
  expect(await repo.crearReporte({ preguntaId: id + 99, usuario: 'ana', motivo: 'otro', comentario: null })).toBe(false);
  const abiertos = await repo.reportesAbiertos();
  expect(abiertos).toHaveLength(2);
  expect(await repo.resolverReporte(abiertos[0].id)).toBe(true);
  expect(await repo.resolverReporte(abiertos[0].id)).toBe(false);
  await avisar('ana');
  await avisar('luis');
  expect(await repo.reportesAbiertos()).toHaveLength(2);
  expect(await contar('reporte')).toBe(3);
});
