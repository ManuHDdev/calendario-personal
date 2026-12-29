import type { RadioaficionadoRepository } from '../db/repository';
import { hoyMadrid } from '../domain/fechas';
import {
  aDatos, analizarImportacion, ArchivoNoValido, aSimilar, contarResultados, exportarCsv, exportarJson, indiceDe,
  type Formato, type Similar,
} from '../domain/intercambio';
import { NOMBRE_PARTE, PARTES, TEMAS } from '../domain/temario';
import { ESTADOS, type Estado, type Pregunta, type PreguntaDatos } from '../domain/types';
import { faltaParaVerificar, mensajeVerificar, type Filtro } from '../domain/validacion';
import { HttpError } from '../errors';

const NO_EXISTE = () => new HttpError(404, 'NotFound', 'La pregunta no existe');

export function crearServicioBanco(repo: RadioaficionadoRepository, reloj: () => Date = () => new Date()) {
  // There is a single backend: a queue in memory is enough to stop a double click from importing a file twice.
  let cola: Promise<unknown> = Promise.resolve();
  const enCola = <T>(fn: () => Promise<T>): Promise<T> => {
    const r = cola.then(fn);
    cola = r.catch(() => undefined);
    return r;
  };

  const similares = async (p: Pick<PreguntaDatos, 'enunciado' | 'opciones' | 'correcta'>, exceptoId?: number): Promise<(Similar & { tipo: string })[]> =>
    (await indiceDe((await repo.existentes()).filter((e) => e.id !== exceptoId)))
      .buscar(p)
      .slice(0, 5)
      .map((c) => ({ ...aSimilar(c), tipo: c.tipo }));

  /** The admin decides: the same request with `forzar` saves it anyway. */
  async function avisarParecidas(p: PreguntaDatos, exceptoId?: number) {
    const parecidas = await similares(p, exceptoId);
    if (parecidas.length === 0) return;
    const contradice = parecidas[0].tipo === 'contradictoria';
    throw new HttpError(
      409,
      'PosibleDuplicada',
      contradice ? 'Ya existe esta pregunta con otra respuesta correcta' : 'Ya existe una pregunta muy parecida',
      { similares: parecidas },
    );
  }

  const analizar = async (formato: Formato, contenido: string) => {
    try {
      return await analizarImportacion(formato, contenido, await repo.existentes(), hoyMadrid(reloj()));
    } catch (err) {
      if (err instanceof ArchivoNoValido) throw new HttpError(400, 'ArchivoNoValido', err.message);
      throw err;
    }
  };

  return {
    listar: (filtro: Filtro, pagina: number) => repo.listarPreguntas(filtro, pagina),

    async obtener(id: number): Promise<Pregunta> {
      const p = await repo.obtenerPregunta(id);
      if (!p) throw NO_EXISTE();
      return p;
    },

    crear: (datos: PreguntaDatos, forzar: boolean) =>
      enCola(async () => {
        if (!forzar) await avisarParecidas(datos);
        const [id] = await repo.crearPreguntas([datos]);
        return (await repo.obtenerPregunta(id))!;
      }),

    async editar(id: number, datos: PreguntaDatos, forzar: boolean) {
      const actual = await repo.obtenerPregunta(id);
      if (!actual) throw NO_EXISTE();
      const antes = aDatos(actual);
      const cambiaTexto = antes.enunciado !== datos.enunciado || antes.correcta !== datos.correcta || antes.opciones.some((o, i) => o !== datos.opciones[i]);
      if (!forzar && cambiaTexto) await avisarParecidas(datos, id);
      const editada = await repo.editarPregunta(id, datos);
      if (!editada) throw NO_EXISTE();
      return editada;
    },

    async cambiarEstado(id: number, estado: Estado, nota?: string | null) {
      const actual = await repo.obtenerPregunta(id);
      if (!actual) throw NO_EXISTE();
      const datos = { ...aDatos(actual), estado, ...(nota !== undefined && { nota }) };
      if (estado === 'verificada') {
        const falta = faltaParaVerificar(datos);
        if (falta.length) throw new HttpError(422, 'NoVerificable', mensajeVerificar(falta));
      }
      return (await repo.editarPregunta(id, datos))!;
    },

    async resumen() {
      const [filas, reportes] = await Promise.all([repo.recuento(), repo.reportesAbiertos()]);
      const contar = (cond: (f: (typeof filas)[number]) => boolean) => {
        const suyas = filas.filter(cond);
        const n = (l: typeof filas) => l.reduce((t, f) => t + f.n, 0);
        return {
          total: n(suyas),
          estados: Object.fromEntries(ESTADOS.map((e) => [e, n(suyas.filter((f) => f.estado === e))])) as Record<Estado, number>,
        };
      };
      return {
        ...contar(() => true),
        partes: PARTES.map((id) => ({ id, nombre: NOMBRE_PARTE[id], ...contar((f) => f.parte === id) })),
        temas: TEMAS.map((t) => ({ id: t.id, parte: t.parte, nombre: t.nombre, ...contar((f) => f.tema === t.id) })),
        fuentes: [...new Set(filas.map((f) => f.fuente))]
          .map((fuente) => ({ fuente, ...contar((f) => f.fuente === fuente) }))
          .sort((a, b) => b.total - a.total || a.fuente.localeCompare(b.fuente)),
        reportesAbiertos: reportes.length,
      };
    },

    async exportar(formato: Formato, filtro: Filtro) {
      const datos = (await repo.exportar(filtro)).map(aDatos);
      return formato === 'csv' ? exportarCsv(datos) : exportarJson(datos);
    },

    async previsualizar(formato: Formato, contenido: string) {
      const { filas } = await analizar(formato, contenido);
      return { ...contarResultados(filas), filas };
    },

    /** Checks everything again: the bank may have changed since the preview. */
    importar: (formato: Formato, contenido: string, incluirContradictorias: boolean) =>
      enCola(async () => {
        const { filas, validas, contradictorias } = await analizar(formato, contenido);
        const nuevas = incluirContradictorias ? [...validas, ...contradictorias] : validas;
        if (nuevas.length) await repo.crearPreguntas(nuevas);
        return { ...contarResultados(filas), importadas: nuevas.length };
      }),
  };
}
export type ServicioBanco = ReturnType<typeof crearServicioBanco>;
