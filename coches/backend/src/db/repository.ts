import type { Pool, PoolClient } from 'pg';
import { PIEZAS_POR_DEFECTO } from '../domain/piezasPorDefecto';
import type { Cambio, CambioInput, Coche, CocheInput, Pieza, PiezaConUltimo, PiezaInput } from '../domain/types';
import { HttpError } from '../errors';

/** Every method only sees active rows whose parents are active too; "not found" is null/false. */
export interface CochesRepository {
  listarCoches(): Promise<Coche[]>;
  obtenerCoche(id: number): Promise<Coche | null>;
  /** Also creates the default parts, atomically. Throws 409 on a duplicate plate. */
  crearCoche(datos: CocheInput): Promise<Coche>;
  editarCoche(id: number, cambios: Partial<CocheInput>): Promise<Coche | null>;
  /** Soft-deletes the car, its parts and their changes. */
  borrarCoche(id: number): Promise<boolean>;

  listarPiezas(cocheIds: number[]): Promise<PiezaConUltimo[]>;
  obtenerPieza(id: number): Promise<PiezaConUltimo | null>;
  crearPieza(cocheId: number, datos: PiezaInput): Promise<Pieza | null>;
  editarPieza(id: number, cambios: Partial<PiezaInput>): Promise<Pieza | null>;
  /** Soft-deletes the part and its changes. */
  borrarPieza(id: number): Promise<boolean>;

  /** Newest first. */
  listarCambios(piezaId: number): Promise<Cambio[]>;
  /** Raises the car's km when the change has more (never lowers them), atomically. */
  crearCambio(piezaId: number, datos: CambioInput): Promise<Cambio | null>;
  editarCambio(id: number, datos: CambioInput): Promise<Cambio | null>;
  borrarCambio(id: number): Promise<boolean>;
}

export const matriculaDuplicada = () =>
  new HttpError(409, 'MatriculaDuplicada', 'Ya tienes un coche con esa matrícula');

const COCHE = 'id, nombre, matricula, kilometros, notas';
const PIEZA = `id, coche_id AS "cocheId", nombre, categoria, intervalo_km AS "intervaloKm",
  intervalo_meses AS "intervaloMeses", orden`;
// to_char: a DATE must never become a JS Date (local midnight shifts the day once serialised).
const CAMBIO = `id, pieza_id AS "piezaId", to_char(fecha, 'YYYY-MM-DD') AS fecha, kilometros,
  coste::float8 AS coste, taller, notas`;

const PIEZAS_CON_ULTIMO = `
  SELECT p.id, p.coche_id AS "cocheId", p.nombre, p.categoria, p.intervalo_km AS "intervaloKm",
         p.intervalo_meses AS "intervaloMeses", p.orden,
         CASE WHEN u.id IS NULL THEN NULL ELSE json_build_object(
           'id', u.id, 'fecha', to_char(u.fecha, 'YYYY-MM-DD'), 'kilometros', u.kilometros) END AS "ultimoCambio"
  FROM pieza p
  JOIN coche c ON c.id = p.coche_id AND c.activo
  LEFT JOIN LATERAL (
    SELECT id, fecha, kilometros FROM cambio
    WHERE pieza_id = p.id AND activo ORDER BY fecha DESC, id DESC LIMIT 1
  ) u ON TRUE
  WHERE p.activo`;

const COLUMNAS_COCHE = { nombre: 'nombre', matricula: 'matricula', kilometros: 'kilometros', notas: 'notas' };
const COLUMNAS_PIEZA = {
  nombre: 'nombre',
  categoria: 'categoria',
  intervaloKm: 'intervalo_km',
  intervaloMeses: 'intervalo_meses',
};

/** SET clause for the given fields only. Column names come from the fixed maps above, never from input. */
function asignaciones(columnas: Record<string, string>, datos: Record<string, unknown>) {
  const sets: string[] = ['updated_at = NOW()'];
  const valores: unknown[] = [];
  for (const [campo, columna] of Object.entries(columnas)) {
    if (datos[campo] === undefined) continue;
    valores.push(datos[campo]);
    sets.push(`${columna} = $${valores.length + 1}`);
  }
  return { sql: sets.join(', '), valores };
}

function traducirDuplicado(err: unknown): never {
  if ((err as { code?: string }).code === '23505') throw matriculaDuplicada();
  throw err;
}

const BORRAR = 'activo = FALSE, deleted_at = NOW(), updated_at = NOW()';

export class PgCochesRepository implements CochesRepository {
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

  /**
   * Locks the active car that owns a part or change. Every write below a car takes this lock first, so a
   * concurrent delete can neither deadlock with it nor leave active rows under a deleted parent.
   */
  private async bloquearCoche(c: PoolClient, por: 'coche' | 'pieza' | 'cambio', id: number): Promise<number | null> {
    const cocheId = {
      coche: '$1::int',
      pieza: '(SELECT coche_id FROM pieza WHERE id = $1)',
      cambio: '(SELECT p.coche_id FROM cambio x JOIN pieza p ON p.id = x.pieza_id WHERE x.id = $1)',
    }[por];
    const { rows } = await c.query(`SELECT id FROM coche WHERE id = ${cocheId} AND activo FOR UPDATE`, [id]);
    return rows[0]?.id ?? null;
  }

  async listarCoches() {
    const { rows } = await this.pool.query(`SELECT ${COCHE} FROM coche WHERE activo ORDER BY lower(nombre), id`);
    return rows as Coche[];
  }

  async obtenerCoche(id: number) {
    const { rows } = await this.pool.query(`SELECT ${COCHE} FROM coche WHERE id = $1 AND activo`, [id]);
    return (rows[0] as Coche) ?? null;
  }

  crearCoche(d: CocheInput) {
    return this.tx(async (c) => {
      const { rows } = await c.query(
        `INSERT INTO coche (nombre, matricula, kilometros, notas) VALUES ($1, $2, $3, $4) RETURNING ${COCHE}`,
        [d.nombre, d.matricula, d.kilometros, d.notas],
      );
      await c.query(
        `INSERT INTO pieza (coche_id, nombre, categoria, orden)
         SELECT $1, t.nombre, t.categoria, t.orden
         FROM unnest($2::text[], $3::text[]) WITH ORDINALITY AS t(nombre, categoria, orden)`,
        [rows[0].id, PIEZAS_POR_DEFECTO.map((p) => p.nombre), PIEZAS_POR_DEFECTO.map((p) => p.categoria)],
      );
      return rows[0] as Coche;
    }).catch(traducirDuplicado);
  }

  async editarCoche(id: number, cambios: Partial<CocheInput>) {
    const { sql, valores } = asignaciones(COLUMNAS_COCHE, cambios);
    const { rows } = await this.pool
      .query(`UPDATE coche SET ${sql} WHERE id = $1 AND activo RETURNING ${COCHE}`, [id, ...valores])
      .catch(traducirDuplicado);
    return (rows[0] as Coche) ?? null;
  }

  borrarCoche(id: number) {
    return this.tx(async (c) => {
      if ((await this.bloquearCoche(c, 'coche', id)) === null) return false;
      await c.query(
        `UPDATE cambio SET ${BORRAR} WHERE activo AND pieza_id IN (SELECT id FROM pieza WHERE coche_id = $1)`,
        [id],
      );
      await c.query(`UPDATE pieza SET ${BORRAR} WHERE activo AND coche_id = $1`, [id]);
      await c.query(`UPDATE coche SET ${BORRAR} WHERE id = $1`, [id]);
      return true;
    });
  }

  async listarPiezas(cocheIds: number[]) {
    const { rows } = await this.pool.query(
      `${PIEZAS_CON_ULTIMO} AND p.coche_id = ANY($1::int[]) ORDER BY p.orden, p.id`,
      [cocheIds],
    );
    return rows as PiezaConUltimo[];
  }

  async obtenerPieza(id: number) {
    const { rows } = await this.pool.query(`${PIEZAS_CON_ULTIMO} AND p.id = $1`, [id]);
    return (rows[0] as PiezaConUltimo) ?? null;
  }

  crearPieza(cocheId: number, d: PiezaInput) {
    return this.tx(async (c) => {
      if ((await this.bloquearCoche(c, 'coche', cocheId)) === null) return null;
      const { rows } = await c.query(
        `INSERT INTO pieza (coche_id, nombre, categoria, intervalo_km, intervalo_meses, orden)
         VALUES ($1, $2, $3, $4, $5, (SELECT COALESCE(MAX(orden), 0) + 1 FROM pieza WHERE coche_id = $1))
         RETURNING ${PIEZA}`,
        [cocheId, d.nombre, d.categoria, d.intervaloKm, d.intervaloMeses],
      );
      return rows[0] as Pieza;
    });
  }

  async editarPieza(id: number, cambios: Partial<PiezaInput>) {
    const { sql, valores } = asignaciones(COLUMNAS_PIEZA, cambios);
    return this.tx(async (c) => {
      if ((await this.bloquearCoche(c, 'pieza', id)) === null) return null;
      const { rows } = await c.query(`UPDATE pieza SET ${sql} WHERE id = $1 AND activo RETURNING ${PIEZA}`, [
        id,
        ...valores,
      ]);
      return (rows[0] as Pieza) ?? null;
    });
  }

  borrarPieza(id: number) {
    return this.tx(async (c) => {
      if ((await this.bloquearCoche(c, 'pieza', id)) === null) return false;
      const { rowCount } = await c.query(`UPDATE pieza SET ${BORRAR} WHERE id = $1 AND activo`, [id]);
      await c.query(`UPDATE cambio SET ${BORRAR} WHERE activo AND pieza_id = $1`, [id]);
      return rowCount === 1;
    });
  }

  async listarCambios(piezaId: number) {
    const { rows } = await this.pool.query(
      `SELECT ${CAMBIO} FROM cambio x WHERE x.pieza_id = $1 AND x.activo ORDER BY x.fecha DESC, x.id DESC`,
      [piezaId],
    );
    return rows as Cambio[];
  }

  private async subirKm(c: PoolClient, cocheId: number, km: number | null) {
    if (km === null) return;
    await c.query(
      `UPDATE coche SET kilometros = $2, updated_at = NOW() WHERE id = $1 AND (kilometros IS NULL OR kilometros < $2)`,
      [cocheId, km],
    );
  }

  crearCambio(piezaId: number, d: CambioInput) {
    return this.tx(async (c) => {
      const cocheId = await this.bloquearCoche(c, 'pieza', piezaId);
      if (cocheId === null) return null;
      const { rows } = await c.query(
        `INSERT INTO cambio (pieza_id, fecha, kilometros, coste, taller, notas)
         SELECT p.id, $2::date, $3::int, $4::numeric, $5::text, $6::text FROM pieza p WHERE p.id = $1 AND p.activo
         RETURNING ${CAMBIO}`,
        [piezaId, d.fecha, d.kilometros, d.coste, d.taller, d.notas],
      );
      if (!rows[0]) return null;
      await this.subirKm(c, cocheId, d.kilometros);
      return rows[0] as Cambio;
    });
  }

  editarCambio(id: number, d: CambioInput) {
    return this.tx(async (c) => {
      const cocheId = await this.bloquearCoche(c, 'cambio', id);
      if (cocheId === null) return null;
      const { rows } = await c.query(
        `UPDATE cambio SET fecha = $2::date, kilometros = $3, coste = $4, taller = $5, notas = $6, updated_at = NOW()
         WHERE id = $1 AND activo RETURNING ${CAMBIO}`,
        [id, d.fecha, d.kilometros, d.coste, d.taller, d.notas],
      );
      if (!rows[0]) return null;
      await this.subirKm(c, cocheId, d.kilometros);
      return rows[0] as Cambio;
    });
  }

  borrarCambio(id: number) {
    return this.tx(async (c) => {
      if ((await this.bloquearCoche(c, 'cambio', id)) === null) return false;
      const { rowCount } = await c.query(`UPDATE cambio SET ${BORRAR} WHERE id = $1 AND activo`, [id]);
      return rowCount === 1;
    });
  }
}
