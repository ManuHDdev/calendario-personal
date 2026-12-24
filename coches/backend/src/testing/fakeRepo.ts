import type { CochesRepository } from '../db/repository';
import { matriculaDuplicada } from '../db/repository';
import { ultimoDe } from '../domain/estado';
import { claveMatricula } from '../domain/matricula';
import { PIEZAS_POR_DEFECTO } from '../domain/piezasPorDefecto';
import type { Cambio, CambioInput, Coche, CocheInput, Pieza, PiezaConUltimo, PiezaInput } from '../domain/types';

/**
 * In-memory repository with the same contract as PgCochesRepository. Used by the route tests and by
 * `npm run dev:fake` (UI work without PostgreSQL). Soft-deleted rows are kept in `borrados`.
 */
export class FakeRepo implements CochesRepository {
  coches: Coche[] = [];
  piezas: Pieza[] = [];
  cambios: Cambio[] = [];
  borrados = { coches: 0, piezas: 0, cambios: 0 };
  private seq = 0;

  private quitar<T>(tabla: 'coches' | 'piezas' | 'cambios', cond: (x: T) => boolean): boolean {
    const filas = this[tabla] as unknown as T[];
    const quedan = filas.filter((x) => !cond(x));
    const n = filas.length - quedan.length;
    (this as unknown as Record<string, T[]>)[tabla] = quedan;
    this.borrados[tabla] += n;
    return n > 0;
  }

  private comprobarMatricula(matricula: string, exceptoId?: number) {
    const clave = claveMatricula(matricula);
    if (this.coches.some((c) => c.id !== exceptoId && claveMatricula(c.matricula) === clave)) throw matriculaDuplicada();
  }

  async listarCoches() {
    return [...this.coches].sort((a, b) => a.nombre.localeCompare(b.nombre) || a.id - b.id);
  }
  async obtenerCoche(id: number) {
    return this.coches.find((c) => c.id === id) ?? null;
  }
  async crearCoche(datos: CocheInput) {
    this.comprobarMatricula(datos.matricula);
    const coche: Coche = { id: ++this.seq, ...datos };
    this.coches.push(coche);
    PIEZAS_POR_DEFECTO.forEach((p, i) =>
      this.piezas.push({ id: ++this.seq, cocheId: coche.id, ...p, intervaloKm: null, intervaloMeses: null, orden: i + 1 }),
    );
    return coche;
  }
  async editarCoche(id: number, cambios: Partial<CocheInput>) {
    const coche = this.coches.find((c) => c.id === id);
    if (!coche) return null;
    if (cambios.matricula) this.comprobarMatricula(cambios.matricula, id);
    return Object.assign(coche, cambios);
  }
  async borrarCoche(id: number) {
    const ids = this.piezas.filter((p) => p.cocheId === id).map((p) => p.id);
    this.quitar<Cambio>('cambios', (c) => ids.includes(c.piezaId));
    this.quitar<Pieza>('piezas', (p) => p.cocheId === id);
    return this.quitar<Coche>('coches', (c) => c.id === id);
  }

  private conUltimo(p: Pieza): PiezaConUltimo {
    const u = ultimoDe(this.cambios.filter((c) => c.piezaId === p.id));
    return { ...p, ultimoCambio: u && { id: u.id, fecha: u.fecha, kilometros: u.kilometros } };
  }
  async listarPiezas(cocheIds: number[]) {
    return this.piezas
      .filter((p) => cocheIds.includes(p.cocheId))
      .sort((a, b) => a.orden - b.orden || a.id - b.id)
      .map((p) => this.conUltimo(p));
  }
  async obtenerPieza(id: number) {
    const p = this.piezas.find((x) => x.id === id);
    return p ? this.conUltimo(p) : null;
  }
  async crearPieza(cocheId: number, datos: PiezaInput) {
    if (!this.coches.some((c) => c.id === cocheId)) return null;
    const orden = Math.max(0, ...this.piezas.filter((p) => p.cocheId === cocheId).map((p) => p.orden)) + 1;
    const pieza: Pieza = { id: ++this.seq, cocheId, ...datos, orden };
    this.piezas.push(pieza);
    return pieza;
  }
  async editarPieza(id: number, cambios: Partial<PiezaInput>) {
    const p = this.piezas.find((x) => x.id === id);
    return p ? Object.assign(p, cambios) : null;
  }
  async borrarPieza(id: number) {
    this.quitar<Cambio>('cambios', (c) => c.piezaId === id);
    return this.quitar<Pieza>('piezas', (p) => p.id === id);
  }

  private subirKm(piezaId: number, km: number | null) {
    const coche = this.coches.find((c) => c.id === this.piezas.find((p) => p.id === piezaId)?.cocheId);
    if (coche && km !== null && (coche.kilometros === null || coche.kilometros < km)) coche.kilometros = km;
  }
  async listarCambios(piezaId: number) {
    return this.cambios
      .filter((c) => c.piezaId === piezaId)
      .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id);
  }
  async crearCambio(piezaId: number, datos: CambioInput) {
    if (!this.piezas.some((p) => p.id === piezaId)) return null;
    const cambio: Cambio = { id: ++this.seq, piezaId, ...datos };
    this.cambios.push(cambio);
    this.subirKm(piezaId, datos.kilometros);
    return cambio;
  }
  async editarCambio(id: number, datos: CambioInput) {
    const c = this.cambios.find((x) => x.id === id);
    if (!c) return null;
    Object.assign(c, datos);
    this.subirKm(c.piezaId, datos.kilometros);
    return c;
  }
  async borrarCambio(id: number) {
    return this.quitar<Cambio>('cambios', (c) => c.id === id);
  }
}
