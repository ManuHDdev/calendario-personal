import type { Pool, PoolClient } from 'pg';
import type { AciertosPorParte } from '../domain/progreso';
import type { Existente } from '../domain/intercambio';
import { normalizar } from '../domain/texto';
import type { Parte } from '../domain/temario';
import type {
  Candidata, Estado, Motivo, NuevoTest, Pregunta, PreguntaDatos, Progreso, Reporte, Snapshot, Test, TestParte,
  TestPregunta, TestResumen,
} from '../domain/types';
import type { Filtro } from '../domain/validacion';
import { HttpError } from '../errors';

export const POR_PAGINA = 20;

/**
 * What the rules need to change a user's tests. Everything done through it happens in one transaction and one at
 * a time per user, so two simultaneous requests (double click, two tabs, the expiry sweep) cannot collide.
 */
export interface TxUsuario {
  /** Verified questions with this user's progress. */
  candidatas(): Promise<Candidata[]>;
  preguntas(ids: number[]): Promise<Pregunta[]>;
  testsAbiertos(): Promise<Test[]>;
  /** Null if it does not exist or belongs to somebody else. */
  test(id: number): Promise<Test | null>;
  crearTest(nuevo: NuevoTest): Promise<number>;
  /** Writes only what changed. */
  guardarTest(antes: Test, despues: Test): Promise<void>;
  snapshots(testId: number): Promise<Map<number, Snapshot>>;
  progreso(preguntaIds: number[]): Promise<Map<number, Progreso>>;
  guardarProgreso(progreso: Map<number, Progreso>): Promise<void>;
}

export interface FilaRecuento {
  parte: Parte;
  tema: string;
  fuente: string;
  estado: Estado;
  n: number;
}

export interface RadioaficionadoRepository {
  enUsuario<T>(usuario: string, fn: (tx: TxUsuario) => Promise<T>): Promise<T>;
  /** Tests with some part whose time is over and not delivered. */
  testsCaducados(ahora: Date): Promise<{ id: number; usuario: string }[]>;

  /** Finished tests, newest first. Practices closed without any answer are left out. */
  historial(usuario: string, pagina: number): Promise<{ total: number; tests: TestResumen[] }>;
  /**
   * Corrected questions per topic. Same rule as `resultadosNuevos`: blanks of an exam count as failures, except in
   * a part that never started; unanswered practice questions and exams still running stay out.
   */
  aciertosPorTema(usuario: string): Promise<{ parte: Parte; tema: string; corregidas: number; aciertos: number }[]>;
  /** Finished complete mocks, newest first. */
  simulacros(usuario: string, limite: number): Promise<{ id: number; fecha: Date; aciertos: AciertosPorParte }[]>;
  /** Verified questions in the user's review, per part. */
  pendientesRepaso(usuario: string): Promise<Record<Parte, number>>;

  recuento(): Promise<FilaRecuento[]>;
  listarPreguntas(filtro: Filtro, pagina: number): Promise<{ total: number; preguntas: Pregunta[] }>;
  exportar(filtro: Filtro): Promise<Pregunta[]>;
  obtenerPregunta(id: number): Promise<Pregunta | null>;
  /** Whole bank without images, to look for repeated questions. */
  existentes(): Promise<Existente[]>;
  /** All or nothing. 409 if a `clave` is taken. */
  crearPreguntas(datos: PreguntaDatos[]): Promise<number[]>;
  /** Fills an empty bank; does nothing if there is any question, whatever its state. Returns how many it added. */
  sembrar(datos: PreguntaDatos[]): Promise<number>;
  /** Options keep their ids. */
  editarPregunta(id: number, datos: PreguntaDatos): Promise<Pregunta | null>;

  crearReporte(r: { preguntaId: number; usuario: string; motivo: Motivo; comentario: string | null }): Promise<boolean>;
  /** Open reports, oldest first. */
  reportesAbiertos(): Promise<Reporte[]>;
  resolverReporte(id: number): Promise<boolean>;
}

export const claveDuplicada = () => new HttpError(409, 'ClaveDuplicada', 'Ya existe una pregunta con esa clave');

function traducirClave(err: unknown): never {
  const e = err as { code?: string; constraint?: string };
  if (e.code === '23505' && e.constraint === 'pregunta_clave_key') throw claveDuplicada();
  throw err;
}

// to_char: a DATE must never become a JS Date (local midnight shifts the day once serialised).
const pregunta = (imagen = 'p.imagen') => `
  SELECT p.id, p.clave, p.parte, p.tema, p.enunciado, ${imagen} AS imagen, p.correcta_id AS "correctaId", p.explicacion,
         p.fuente, p.url, p.referencia, to_char(p.fecha, 'YYYY-MM-DD') AS fecha, p.estado, p.nota,
         (SELECT json_agg(json_build_object('id', o.id, 'texto', o.texto) ORDER BY o.orden)
          FROM opcion o WHERE o.pregunta_id = p.id) AS opciones
  FROM pregunta p`;

// Same folding as domain/texto.ts for the letters used in Spanish (no `unaccent` extension needed).
// Capitals are listed too: lower() skips them when the database locale is C.
const plegar = (col: string) => `lower(translate(${col}, 'áàäâéèëêíìïîóòöôúùüûñçÁÀÄÂÉÈËÊÍÌÏÎÓÒÖÔÚÙÜÛÑÇ',
  'aaaaeeeeiiiioooouuuuncaaaaeeeeiiiioooouuuunc'))`;

function condiciones(f: Filtro): { sql: string; valores: unknown[] } {
  const partes: string[] = [];
  const valores: unknown[] = [];
  const con = (v: unknown) => `$${valores.push(v)}`;
  if (f.parte) partes.push(`p.parte = ${con(f.parte)}`);
  if (f.tema) partes.push(`p.tema = ${con(f.tema)}`);
  if (f.estado) partes.push(`p.estado = ${con(f.estado)}`);
  if (f.fuente) partes.push(`p.fuente = ${con(f.fuente)}`);
  const id = /^#(\d{1,9})$/.exec(f.texto ?? '');
  if (id) partes.push(`p.id = ${con(Number(id[1]))}`);
  else if (f.texto) {
    // Every word has to appear somewhere, in any order.
    for (const palabra of palabrasBusqueda(f.texto)) {
      const v = con(`%${palabra.replace(/[\\%_]/g, '\\$&')}%`);
      partes.push(`(${plegar('p.enunciado')} LIKE ${v} OR lower(COALESCE(p.clave, '')) LIKE ${v}
        OR EXISTS (SELECT 1 FROM opcion o WHERE o.pregunta_id = p.id AND ${plegar('o.texto')} LIKE ${v}))`);
    }
  }
  return { sql: partes.length ? ` WHERE ${partes.join(' AND ')}` : '', valores };
}
export const plegarTexto = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const palabrasBusqueda = (t: string) => (normalizar(t) ? plegarTexto(t).split(/\s+/).filter(Boolean).slice(0, 10) : [plegarTexto(t)]);

const COLUMNAS_TEST = 'id, usuario, modo, created_at AS "creadoAt", terminado_at AS "terminadoAt"';
const COLUMNAS_PARTE = `test_id AS "testId", parte, orden, iniciada_at AS "iniciadaAt", limite_at AS "limiteAt",
  entregada_at AS "entregadaAt", aciertos, total`;

type FilaParte = TestParte & { testId: number };
const sinTestId = ({ testId: _t, ...p }: FilaParte): TestParte => p;

class PgTxUsuario implements TxUsuario {
  constructor(private readonly c: PoolClient, private readonly usuario: string) {}

  async candidatas() {
    const { rows } = await this.c.query(
      `SELECT p.id, p.parte, p.tema, COALESCE(g.vistas, 0) AS vistas, COALESCE(g.fallos, 0) AS fallos,
              COALESCE(g.en_repaso, FALSE) AS "enRepaso", g.ultima_at AS "ultimaAt"
       FROM pregunta p LEFT JOIN progreso_pregunta g ON g.pregunta_id = p.id AND g.usuario = $1
       WHERE p.estado = 'verificada' ORDER BY p.id`,
      [this.usuario],
    );
    return rows as Candidata[];
  }

  async preguntas(ids: number[]) {
    const { rows } = await this.c.query(`${pregunta()} WHERE p.id = ANY($1::int[])`, [ids]);
    return rows as Pregunta[];
  }

  private async cargar(donde: string, valores: unknown[]): Promise<Test[]> {
    const { rows } = await this.c.query(
      `SELECT ${COLUMNAS_TEST} FROM test WHERE usuario = $1 AND ${donde} ORDER BY id FOR UPDATE`,
      [this.usuario, ...valores],
    );
    const ids = rows.map((t) => t.id);
    if (ids.length === 0) return [];
    const partes = await this.c.query(`SELECT ${COLUMNAS_PARTE} FROM test_parte WHERE test_id = ANY($1::int[]) ORDER BY orden`, [ids]);
    const preguntas = await this.c.query(
      `SELECT test_id AS "testId", parte, orden, pregunta_id AS "preguntaId", tema, elegida_id AS "elegidaId", acertada,
              respondida_at AS "respondidaAt", (snapshot->>'correctaId')::int AS "correctaId",
              ARRAY(SELECT (o->>'id')::int FROM jsonb_array_elements(snapshot->'opciones') o) AS "opcionIds"
       FROM test_pregunta WHERE test_id = ANY($1::int[]) ORDER BY orden`,
      [ids],
    );
    return rows.map((t) => ({
      ...t,
      partes: (partes.rows as FilaParte[]).filter((p) => p.testId === t.id).map(sinTestId),
      preguntas: (preguntas.rows as (TestPregunta & { testId: number })[])
        .filter((q) => q.testId === t.id)
        .map(({ testId: _t, ...q }) => q),
    }));
  }

  testsAbiertos() {
    return this.cargar('terminado_at IS NULL', []);
  }
  async test(id: number) {
    return (await this.cargar('id = $2', [id]))[0] ?? null;
  }

  async crearTest(n: NuevoTest) {
    const { rows } = await this.c.query('INSERT INTO test (usuario, modo, created_at) VALUES ($1, $2, $3) RETURNING id', [
      this.usuario, n.modo, n.creadoAt,
    ]);
    const id = rows[0].id as number;
    for (const p of n.partes) {
      await this.c.query(
        `INSERT INTO test_parte (test_id, parte, orden, iniciada_at, limite_at, total) VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, p.parte, p.orden, p.iniciadaAt, p.limiteAt, p.total],
      );
    }
    await this.c.query(
      `INSERT INTO test_pregunta (test_id, orden, parte, pregunta_id, tema, snapshot)
       SELECT $1, x.orden, x.parte, x."preguntaId", x.tema, x.snapshot
       FROM jsonb_to_recordset($2::jsonb) AS x(orden int, parte text, "preguntaId" int, tema text, snapshot jsonb)`,
      [id, JSON.stringify(n.preguntas)],
    );
    return id;
  }

  async guardarTest(antes: Test, despues: Test) {
    if (antes === despues) return;
    if (antes.terminadoAt !== despues.terminadoAt) {
      await this.c.query('UPDATE test SET terminado_at = $2 WHERE id = $1', [despues.id, despues.terminadoAt]);
    }
    for (const p of despues.partes.filter((x) => !antes.partes.includes(x))) {
      await this.c.query(
        `UPDATE test_parte SET iniciada_at = $3, limite_at = $4, entregada_at = $5, aciertos = $6, total = $7
         WHERE test_id = $1 AND parte = $2`,
        [despues.id, p.parte, p.iniciadaAt, p.limiteAt, p.entregadaAt, p.aciertos, p.total],
      );
    }
    const cambiadas = despues.preguntas.filter((q) => !antes.preguntas.includes(q));
    if (cambiadas.length === 0) return;
    await this.c.query(
      `UPDATE test_pregunta t SET elegida_id = x.elegida, acertada = x.acertada, respondida_at = x.respondida
       FROM unnest($2::int[], $3::int[], $4::bool[], $5::timestamptz[]) AS x(orden, elegida, acertada, respondida)
       WHERE t.test_id = $1 AND t.orden = x.orden`,
      [
        despues.id, cambiadas.map((q) => q.orden), cambiadas.map((q) => q.elegidaId), cambiadas.map((q) => q.acertada),
        cambiadas.map((q) => q.respondidaAt),
      ],
    );
  }

  async snapshots(testId: number) {
    const { rows } = await this.c.query('SELECT orden, snapshot FROM test_pregunta WHERE test_id = $1', [testId]);
    return new Map<number, Snapshot>(rows.map((r) => [r.orden, r.snapshot]));
  }

  async progreso(ids: number[]) {
    const { rows } = await this.c.query(
      `SELECT pregunta_id AS id, vistas, aciertos, fallos, racha, en_repaso AS "enRepaso", ultima_at AS "ultimaAt"
       FROM progreso_pregunta WHERE usuario = $1 AND pregunta_id = ANY($2::int[])`,
      [this.usuario, ids],
    );
    return new Map<number, Progreso>(rows.map(({ id, ...p }) => [id, p]));
  }

  async guardarProgreso(progreso: Map<number, Progreso>) {
    const filas = [...progreso].map(([preguntaId, p]) => ({ preguntaId, ...p }));
    await this.c.query(
      `INSERT INTO progreso_pregunta (usuario, pregunta_id, vistas, aciertos, fallos, racha, en_repaso, ultima_at)
       SELECT $1, x."preguntaId", x.vistas, x.aciertos, x.fallos, x.racha, x."enRepaso", x."ultimaAt"
       FROM jsonb_to_recordset($2::jsonb) AS x("preguntaId" int, vistas int, aciertos int, fallos int, racha int,
         "enRepaso" boolean, "ultimaAt" timestamptz)
       ON CONFLICT (usuario, pregunta_id) DO UPDATE SET vistas = EXCLUDED.vistas, aciertos = EXCLUDED.aciertos,
         fallos = EXCLUDED.fallos, racha = EXCLUDED.racha, en_repaso = EXCLUDED.en_repaso, ultima_at = EXCLUDED.ultima_at`,
      [this.usuario, JSON.stringify(filas)],
    );
  }
}

export class PgRadioaficionadoRepository implements RadioaficionadoRepository {
  constructor(private readonly pool: Pool) {}

  private async tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const res = await fn(client);
      await client.query('COMMIT');
      client.release();
      return res;
    } catch (err) {
      // A connection that cannot even roll back is broken: drop it from the pool.
      const roto = await client.query('ROLLBACK').then(() => false, () => true);
      client.release(roto);
      throw err;
    }
  }

  // ── Tests ─────────────────────────────────────────────────
  enUsuario<T>(usuario: string, fn: (tx: TxUsuario) => Promise<T>) {
    return this.tx(async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(1, hashtext($1))', [usuario]);
      return fn(new PgTxUsuario(c, usuario));
    });
  }

  async testsCaducados(ahora: Date) {
    const { rows } = await this.pool.query(
      `SELECT DISTINCT t.id, t.usuario FROM test t JOIN test_parte p ON p.test_id = t.id
       WHERE p.entregada_at IS NULL AND p.limite_at <= $1 ORDER BY t.id LIMIT 200`,
      [ahora],
    );
    return rows as { id: number; usuario: string }[];
  }

  async historial(usuario: string, pagina: number) {
    const donde = `t.usuario = $1 AND t.terminado_at IS NOT NULL AND (t.modo IN ('simulacro', 'parte')
      OR EXISTS (SELECT 1 FROM test_parte p WHERE p.test_id = t.id AND p.total > 0))`;
    const total = await this.pool.query(`SELECT count(*)::int AS n FROM test t WHERE ${donde}`, [usuario]);
    const { rows } = await this.pool.query(
      `SELECT ${COLUMNAS_TEST}, (SELECT count(*)::int FROM test_pregunta q WHERE q.test_id = t.id AND q.elegida_id IS NOT NULL) AS contestadas
       FROM test t WHERE ${donde} ORDER BY t.terminado_at DESC, t.id DESC LIMIT ${POR_PAGINA} OFFSET $2`,
      [usuario, (pagina - 1) * POR_PAGINA],
    );
    const partes = await this.pool.query(`SELECT ${COLUMNAS_PARTE} FROM test_parte WHERE test_id = ANY($1::int[]) ORDER BY orden`, [
      rows.map((t) => t.id),
    ]);
    return {
      total: total.rows[0].n as number,
      tests: rows.map((t) => ({
        ...t,
        partes: (partes.rows as FilaParte[]).filter((p) => p.testId === t.id).map(sinTestId),
      })) as TestResumen[],
    };
  }

  async aciertosPorTema(usuario: string) {
    const { rows } = await this.pool.query(
      `SELECT q.parte, q.tema, count(*)::int AS corregidas, (count(*) FILTER (WHERE q.acertada))::int AS aciertos
       FROM test_pregunta q JOIN test t ON t.id = q.test_id
         JOIN test_parte p ON p.test_id = q.test_id AND p.parte = q.parte
       WHERE t.usuario = $1 AND q.acertada IS NOT NULL AND p.iniciada_at IS NOT NULL
         AND (t.terminado_at IS NOT NULL OR t.modo IN ('practica', 'repaso'))
       GROUP BY q.parte, q.tema`,
      [usuario],
    );
    return rows;
  }

  async simulacros(usuario: string, limite: number) {
    const { rows } = await this.pool.query(
      `SELECT t.id, t.terminado_at AS fecha, json_object_agg(p.parte, COALESCE(p.aciertos, 0)) AS aciertos
       FROM test t JOIN test_parte p ON p.test_id = t.id
       WHERE t.usuario = $1 AND t.modo = 'simulacro' AND t.terminado_at IS NOT NULL
       GROUP BY t.id ORDER BY t.terminado_at DESC, t.id DESC LIMIT $2`,
      [usuario, limite],
    );
    return rows as { id: number; fecha: Date; aciertos: AciertosPorParte }[];
  }

  async pendientesRepaso(usuario: string) {
    const { rows } = await this.pool.query(
      `SELECT p.parte, count(*)::int AS n FROM progreso_pregunta g JOIN pregunta p ON p.id = g.pregunta_id
       WHERE g.usuario = $1 AND g.en_repaso AND p.estado = 'verificada' GROUP BY p.parte`,
      [usuario],
    );
    return { tecnica: 0, normativa: 0, ...Object.fromEntries(rows.map((r) => [r.parte, r.n])) };
  }

  // ── Bank ──────────────────────────────────────────────────
  async recuento() {
    const { rows } = await this.pool.query(
      'SELECT parte, tema, fuente, estado, count(*)::int AS n FROM pregunta GROUP BY parte, tema, fuente, estado',
    );
    return rows as FilaRecuento[];
  }

  async listarPreguntas(filtro: Filtro, pagina: number) {
    const { sql, valores } = condiciones(filtro);
    const total = await this.pool.query(`SELECT count(*)::int AS n FROM pregunta p${sql}`, valores);
    const { rows } = await this.pool.query(
      `${pregunta()}${sql} ORDER BY p.id DESC LIMIT ${POR_PAGINA} OFFSET ${(pagina - 1) * POR_PAGINA}`,
      valores,
    );
    return { total: total.rows[0].n as number, preguntas: rows as Pregunta[] };
  }

  async exportar(filtro: Filtro) {
    const { sql, valores } = condiciones(filtro);
    const { rows } = await this.pool.query(`${pregunta()}${sql} ORDER BY p.id`, valores);
    return rows as Pregunta[];
  }

  async obtenerPregunta(id: number) {
    const { rows } = await this.pool.query(`${pregunta()} WHERE p.id = $1`, [id]);
    return (rows[0] as Pregunta) ?? null;
  }

  async existentes() {
    const { rows } = await this.pool.query(`${pregunta('NULL')} ORDER BY p.id`);
    return (rows as Pregunta[]).map((p) => ({
      id: p.id, clave: p.clave, estado: p.estado, enunciado: p.enunciado, opciones: p.opciones.map((o) => o.texto),
      correcta: p.opciones.findIndex((o) => o.id === p.correctaId),
    }));
  }

  /** Bulk insert. Ids are taken from the sequences first because question and right option point to each other. */
  private async insertar(c: PoolClient, datos: PreguntaDatos[]): Promise<number[]> {
    if (datos.length === 0) return [];
    const reservar = async (tabla: 'pregunta' | 'opcion', n: number) => {
      const { rows } = await c.query(
        `SELECT nextval(pg_get_serial_sequence('${tabla}', 'id'))::int AS id FROM generate_series(1, $1::int)`, [n],
      );
      return rows.map((r) => r.id as number);
    };
    const ids = await reservar('pregunta', datos.length);
    const opcionIds = await reservar('opcion', datos.length * 4);
    const filas = datos.map((d, i) => ({ ...d, id: ids[i], correctaId: opcionIds[i * 4 + d.correcta] }));
    const opciones = datos.flatMap((d, i) =>
      d.opciones.map((texto, j) => ({ id: opcionIds[i * 4 + j], preguntaId: ids[i], texto, orden: j + 1 })),
    );
    await c.query(
      `INSERT INTO pregunta (id, clave, parte, tema, enunciado, imagen, correcta_id, explicacion, fuente, url, referencia,
         fecha, estado, nota)
       SELECT x.id, x.clave, x.parte, x.tema, x.enunciado, x.imagen, x."correctaId", x.explicacion, x.fuente, x.url,
              x.referencia, x.fecha, x.estado, x.nota
       FROM jsonb_to_recordset($1::jsonb) AS x(id int, clave text, parte text, tema text, enunciado text, imagen text,
         "correctaId" int, explicacion text, fuente text, url text, referencia text, fecha date, estado text, nota text)`,
      [JSON.stringify(filas)],
    );
    await c.query(
      `INSERT INTO opcion (id, pregunta_id, texto, orden) SELECT x.id, x."preguntaId", x.texto, x.orden
       FROM jsonb_to_recordset($1::jsonb) AS x(id int, "preguntaId" int, texto text, orden int)`,
      [JSON.stringify(opciones)],
    );
    return ids;
  }

  crearPreguntas(datos: PreguntaDatos[]) {
    return this.tx((c) => this.insertar(c, datos)).catch(traducirClave);
  }

  sembrar(datos: PreguntaDatos[]) {
    return this.tx(async (c) => {
      await c.query('SELECT pg_advisory_xact_lock(2, 0)');
      const { rows } = await c.query('SELECT EXISTS (SELECT 1 FROM pregunta) AS hay');
      return rows[0].hay ? 0 : (await this.insertar(c, datos)).length;
    });
  }

  editarPregunta(id: number, d: PreguntaDatos) {
    return this.tx(async (c) => {
      const { rows } = await c.query('SELECT id FROM pregunta WHERE id = $1 FOR UPDATE', [id]);
      if (!rows[0]) return null;
      await c.query(
        `UPDATE opcion o SET texto = x.texto FROM unnest($2::text[]) WITH ORDINALITY AS x(texto, orden)
         WHERE o.pregunta_id = $1 AND o.orden = x.orden`,
        [id, d.opciones],
      );
      await c.query(
        `UPDATE pregunta SET clave = $2, parte = $3, tema = $4, enunciado = $5, imagen = $6, explicacion = $7, fuente = $8,
           url = $9, referencia = $10, fecha = $11::date, estado = $12, nota = $13, updated_at = NOW(),
           correcta_id = (SELECT o.id FROM opcion o WHERE o.pregunta_id = $1 AND o.orden = $14)
         WHERE id = $1`,
        [id, d.clave, d.parte, d.tema, d.enunciado, d.imagen, d.explicacion, d.fuente, d.url, d.referencia, d.fecha,
          d.estado, d.nota, d.correcta + 1],
      );
      return (await c.query(`${pregunta()} WHERE p.id = $1`, [id])).rows[0] as Pregunta;
    }).catch(traducirClave);
  }

  // ── Reports ───────────────────────────────────────────────
  async crearReporte(r: { preguntaId: number; usuario: string; motivo: Motivo; comentario: string | null }) {
    const { rowCount } = await this.pool.query(
      `INSERT INTO reporte (pregunta_id, usuario, motivo, comentario)
       SELECT id, $2::text, $3::text, $4::text FROM pregunta WHERE id = $1
       ON CONFLICT (pregunta_id, usuario) WHERE estado = 'abierto'
       DO UPDATE SET motivo = EXCLUDED.motivo, comentario = EXCLUDED.comentario, created_at = NOW()`,
      [r.preguntaId, r.usuario, r.motivo, r.comentario],
    );
    return rowCount === 1;
  }

  async reportesAbiertos() {
    const { rows } = await this.pool.query(
      `SELECT r.id, r.pregunta_id AS "preguntaId", r.motivo, r.comentario, r.created_at AS "createdAt", p.parte, p.tema,
              p.enunciado, p.estado AS "estadoPregunta"
       FROM reporte r JOIN pregunta p ON p.id = r.pregunta_id
       WHERE r.estado = 'abierto' ORDER BY r.created_at, r.id LIMIT 200`,
    );
    return rows as Reporte[];
  }

  async resolverReporte(id: number) {
    const { rowCount } = await this.pool.query(
      `UPDATE reporte SET estado = 'resuelto', resuelto_at = NOW() WHERE id = $1 AND estado = 'abierto'`, [id],
    );
    return rowCount === 1;
  }
}
