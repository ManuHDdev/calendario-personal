import { claveDuplicada, palabrasBusqueda, plegarTexto, POR_PAGINA, type RadioaficionadoRepository, type TxUsuario } from '../db/repository';
import { esExamen } from '../domain/examen';
import type { AciertosPorParte } from '../domain/progreso';
import type { Parte } from '../domain/temario';
import type { Motivo, Pregunta, PreguntaDatos, Progreso, Snapshot, Test } from '../domain/types';
import type { Filtro } from '../domain/validacion';

interface FilaReporte {
  id: number;
  preguntaId: number;
  usuario: string;
  motivo: Motivo;
  comentario: string | null;
  createdAt: Date;
  resuelto: boolean;
}

/**
 * In-memory repository with the same contract as PgRadioaficionadoRepository. Used by the route tests and by
 * `npm run dev:fake` (UI work without PostgreSQL). Everything goes in and out as copies, like in a database.
 */
export class FakeRepo implements RadioaficionadoRepository {
  preguntas: Pregunta[] = [];
  tests: (Test & { snapshots: Map<number, Snapshot> })[] = [];
  avances = new Map<string, Map<number, Progreso>>();
  reportes: FilaReporte[] = [];
  private seq = 0;
  private colas = new Map<string, Promise<unknown>>();

  /** One at a time per user, like the advisory lock. No rollback: the services validate before writing. */
  enUsuario<T>(usuario: string, fn: (tx: TxUsuario) => Promise<T>): Promise<T> {
    const r = (this.colas.get(usuario) ?? Promise.resolve()).then(() => fn(this.tx(usuario)));
    this.colas.set(usuario, r.catch(() => undefined));
    return r;
  }

  private progresoDe(usuario: string) {
    if (!this.avances.has(usuario)) this.avances.set(usuario, new Map());
    return this.avances.get(usuario)!;
  }

  private tx(usuario: string): TxUsuario {
    const suyo = this.progresoDe(usuario);
    const copia = ({ snapshots: _s, ...t }: (typeof this.tests)[number]): Test => structuredClone(t);
    return {
      candidatas: async () =>
        this.preguntas
          .filter((p) => p.estado === 'verificada')
          .map((p) => {
            const g = suyo.get(p.id);
            return { id: p.id, parte: p.parte, tema: p.tema, vistas: g?.vistas ?? 0, fallos: g?.fallos ?? 0, enRepaso: g?.enRepaso ?? false, ultimaAt: g?.ultimaAt ?? null };
          }),
      preguntas: async (ids) => structuredClone(this.preguntas.filter((p) => ids.includes(p.id))),
      testsAbiertos: async () => this.tests.filter((t) => t.usuario === usuario && !t.terminadoAt).map(copia),
      test: async (id) => {
        const t = this.tests.find((x) => x.id === id && x.usuario === usuario);
        return t ? copia(t) : null;
      },
      crearTest: async (n) => {
        const examen = esExamen(n.modo);
        if (this.tests.some((t) => t.usuario === usuario && !t.terminadoAt && esExamen(t.modo) === examen)) throw new Error('uq_test_abierto');
        const id = ++this.seq;
        this.tests.push(structuredClone({
          id, usuario, modo: n.modo, creadoAt: n.creadoAt, terminadoAt: null, partes: n.partes,
          preguntas: n.preguntas.map(({ snapshot, ...q }) => ({
            ...q, correctaId: snapshot.correctaId, opcionIds: snapshot.opciones.map((o) => o.id), elegidaId: null, acertada: null, respondidaAt: null,
          })),
          snapshots: new Map(n.preguntas.map((q) => [q.orden, q.snapshot])),
        }));
        return id;
      },
      guardarTest: async (_antes, despues) => {
        Object.assign(this.tests.find((t) => t.id === despues.id)!, structuredClone(despues));
      },
      snapshots: async (id) => structuredClone(this.tests.find((t) => t.id === id)!.snapshots),
      progreso: async (ids) => new Map(ids.filter((i) => suyo.has(i)).map((i) => [i, structuredClone(suyo.get(i)!)])),
      guardarProgreso: async (p) => p.forEach((v, k) => suyo.set(k, structuredClone(v))),
    };
  }

  async testsCaducados(ahora: Date) {
    return this.tests
      .filter((t) => t.partes.some((p) => !p.entregadaAt && p.limiteAt && p.limiteAt <= ahora))
      .map(({ id, usuario }) => ({ id, usuario }));
  }

  private terminados(usuario: string) {
    return this.tests
      .filter((t) => t.usuario === usuario && t.terminadoAt)
      .sort((a, b) => b.terminadoAt!.getTime() - a.terminadoAt!.getTime() || b.id - a.id);
  }
  async historial(usuario: string, pagina: number) {
    const todos = this.terminados(usuario).filter((t) => esExamen(t.modo) || t.partes.some((p) => p.total > 0));
    return {
      total: todos.length,
      tests: todos.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA).map(({ preguntas, snapshots: _s, ...t }) =>
        structuredClone({ ...t, contestadas: preguntas.filter((q) => q.elegidaId !== null).length })),
    };
  }
  async aciertosPorTema(usuario: string) {
    const res = new Map<string, { parte: Parte; tema: string; corregidas: number; aciertos: number }>();
    for (const t of this.tests.filter((x) => x.usuario === usuario && (x.terminadoAt || !esExamen(x.modo)))) {
      const empezadas = t.partes.filter((p) => p.iniciadaAt).map((p) => p.parte);
      for (const q of t.preguntas.filter((x) => x.acertada !== null && empezadas.includes(x.parte))) {
        const f = res.get(q.tema) ?? { parte: q.parte, tema: q.tema, corregidas: 0, aciertos: 0 };
        res.set(q.tema, { ...f, corregidas: f.corregidas + 1, aciertos: f.aciertos + (q.acertada ? 1 : 0) });
      }
    }
    return [...res.values()];
  }
  async simulacros(usuario: string, limite: number) {
    return this.terminados(usuario).filter((t) => t.modo === 'simulacro').slice(0, limite).map((t) => ({
      id: t.id, fecha: t.terminadoAt!, aciertos: Object.fromEntries(t.partes.map((p) => [p.parte, p.aciertos ?? 0])) as AciertosPorParte,
    }));
  }
  async pendientesRepaso(usuario: string) {
    const suyo = this.progresoDe(usuario);
    const n = (parte: Parte) => this.preguntas.filter((p) => p.parte === parte && p.estado === 'verificada' && suyo.get(p.id)?.enRepaso).length;
    return { tecnica: n('tecnica'), normativa: n('normativa') };
  }

  async recuento() {
    const grupos = new Map<string, { parte: Parte; tema: string; fuente: string; estado: Pregunta['estado']; n: number }>();
    for (const { parte, tema, fuente, estado } of this.preguntas) {
      const k = JSON.stringify([parte, tema, fuente, estado]);
      grupos.set(k, { parte, tema, fuente, estado, n: (grupos.get(k)?.n ?? 0) + 1 });
    }
    return [...grupos.values()];
  }
  private filtrar(f: Filtro) {
    const id = /^#(\d{1,9})$/.exec(f.texto ?? '');
    const palabras = f.texto && !id ? palabrasBusqueda(f.texto) : [];
    return this.preguntas.filter((p) => {
      const campos = [p.enunciado, p.clave ?? '', ...p.opciones.map((o) => o.texto)].map(plegarTexto);
      return (!f.parte || p.parte === f.parte) && (!f.tema || p.tema === f.tema) && (!f.estado || p.estado === f.estado)
        && (!f.fuente || p.fuente === f.fuente) && (!id || p.id === Number(id[1]))
        && palabras.every((w) => campos.some((c) => c.includes(w)));
    });
  }
  async listarPreguntas(filtro: Filtro, pagina: number) {
    const todas = this.filtrar(filtro).sort((a, b) => b.id - a.id);
    return { total: todas.length, preguntas: structuredClone(todas.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA)) };
  }
  async exportar(filtro: Filtro) {
    return structuredClone(this.filtrar(filtro).sort((a, b) => a.id - b.id));
  }
  async obtenerPregunta(id: number) {
    return structuredClone(this.preguntas.find((p) => p.id === id) ?? null);
  }
  async existentes() {
    return this.preguntas.map((p) => ({
      id: p.id, clave: p.clave, estado: p.estado, enunciado: p.enunciado, opciones: p.opciones.map((o) => o.texto),
      correcta: p.opciones.findIndex((o) => o.id === p.correctaId),
    }));
  }
  async crearPreguntas(datos: PreguntaDatos[]) {
    const claves = new Set(this.preguntas.map((p) => p.clave).filter(Boolean));
    if (datos.some((d) => d.clave && claves.has(d.clave))) throw claveDuplicada();
    return datos.map(({ opciones, correcta, ...d }) => {
      const ids = opciones.map((texto) => ({ id: ++this.seq, texto }));
      const id = ++this.seq;
      this.preguntas.push({ ...d, id, opciones: ids, correctaId: ids[correcta].id });
      return id;
    });
  }
  async sembrar(datos: PreguntaDatos[]) {
    return this.preguntas.length ? 0 : (await this.crearPreguntas(datos)).length;
  }
  async editarPregunta(id: number, { opciones, correcta, ...d }: PreguntaDatos) {
    const p = this.preguntas.find((x) => x.id === id);
    if (!p) return null;
    if (d.clave && this.preguntas.some((x) => x.id !== id && x.clave === d.clave)) throw claveDuplicada();
    const nuevas = p.opciones.map((o, i) => ({ id: o.id, texto: opciones[i] }));
    Object.assign(p, d, { opciones: nuevas, correctaId: nuevas[correcta].id });
    return structuredClone(p);
  }

  async crearReporte(r: { preguntaId: number; usuario: string; motivo: Motivo; comentario: string | null }) {
    if (!this.preguntas.some((p) => p.id === r.preguntaId)) return false;
    const abierto = this.reportes.find((x) => !x.resuelto && x.preguntaId === r.preguntaId && x.usuario === r.usuario);
    if (abierto) Object.assign(abierto, r, { createdAt: new Date() });
    else this.reportes.push({ id: ++this.seq, ...r, createdAt: new Date(), resuelto: false });
    return true;
  }
  async reportesAbiertos() {
    return this.reportes.filter((r) => !r.resuelto).map(({ id, preguntaId, motivo, comentario, createdAt }) => {
      const p = this.preguntas.find((x) => x.id === preguntaId)!;
      return { id, preguntaId, motivo, comentario, createdAt, parte: p.parte, tema: p.tema, enunciado: p.enunciado, estadoPregunta: p.estado };
    });
  }
  async resolverReporte(id: number) {
    const r = this.reportes.find((x) => x.id === id && !x.resuelto);
    if (r) r.resuelto = true;
    return !!r;
  }
}
