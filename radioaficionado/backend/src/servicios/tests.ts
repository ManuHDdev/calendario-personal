import type { RadioaficionadoRepository, TxUsuario } from '../db/repository';
import {
  aprobada, caducar, entregarParte, esExamen, estadoParte, iniciarParte, parteDeExamen, responder, resultadosNuevos, terminar,
} from '../domain/examen';
import { ordenOpciones } from '../domain/opciones';
import { aplicarResultado, evaluarListo, PROGRESO_VACIO } from '../domain/progreso';
import { seleccionar, seleccionarRepaso, type Rng } from '../domain/seleccion';
import { EXAMEN, LISTO, NOMBRE_PARTE, PARTES, TEMAS, type Parte } from '../domain/temario';
import type { Candidata, NuevoTest, Pregunta, Snapshot, Test, TestParte, TestPregunta, TestResumen } from '../domain/types';
import type { PeticionTest } from '../domain/validacion';
import { HttpError } from '../errors';

const NO_EXISTE = () => new HttpError(404, 'NotFound', 'El test no existe');

function insuficientes(partes: Record<string, { disponibles: number; necesarias: number }>) {
  const faltan = Object.entries(partes).filter(([, p]) => p.disponibles < p.necesarias);
  const texto = faltan.map(([id, p]) => `${NOMBRE_PARTE[id as Parte]}: hay ${p.disponibles} y hacen falta ${p.necesarias}`).join('. ');
  return new HttpError(422, 'PreguntasInsuficientes', `No hay suficientes preguntas verificadas. ${texto}`, { partes });
}

function congelar(p: Pregunta, rng: Rng): Snapshot {
  return {
    enunciado: p.enunciado,
    imagen: p.imagen,
    opciones: ordenOpciones(p.opciones.map((o) => o.texto), rng).map((i) => p.opciones[i]),
    correctaId: p.correctaId,
    explicacion: p.explicacion,
    fuente: p.fuente,
    url: p.url,
    referencia: p.referencia,
  };
}

// ── What the user sees ─────────────────────────────────────

function vistaParte(p: TestParte, test: Pick<Test, 'modo' | 'terminadoAt'>, ahora: Date) {
  const estado = estadoParte(p);
  return {
    parte: p.parte,
    nombre: NOMBRE_PARTE[p.parte],
    orden: p.orden,
    estado,
    iniciadaAt: p.iniciadaAt,
    limiteAt: p.limiteAt,
    restanteMs: estado === 'en_curso' && p.limiteAt ? Math.max(0, p.limiteAt.getTime() - ahora.getTime()) : null,
    entregadaAt: p.entregadaAt,
    total: p.total,
    // Nothing about the result until the whole test is over.
    ...(test.terminadoAt && {
      aciertos: p.aciertos ?? 0,
      aprobada: esExamen(test.modo) ? aprobada(p.aciertos ?? 0) : null,
    }),
  };
}

export function vistaResumen(t: Omit<Test, 'preguntas'>, contestadas: number, ahora: Date) {
  const partes = t.partes.map((p) => vistaParte(p, t, ahora));
  return {
    id: t.id,
    modo: t.modo,
    creadoAt: t.creadoAt,
    terminadoAt: t.terminadoAt,
    contestadas,
    partes,
    ...(t.terminadoAt && { aprobado: esExamen(t.modo) ? partes.every((p) => p.aprobada) : null }),
  };
}

const correccion = (q: TestPregunta, s: Snapshot) => ({
  correctaId: s.correctaId,
  acertada: q.acertada === true,
  explicacion: s.explicacion,
  fuente: s.fuente,
  url: s.url,
  referencia: s.referencia,
});

export function vistaTest(t: Test, snapshots: Map<number, Snapshot>, ahora: Date) {
  const examen = esExamen(t.modo);
  const estados = new Map(t.partes.map((p) => [p.parte, estadoParte(p)]));
  const visibles = t.preguntas.filter((q) => {
    if (t.terminadoAt) return examen || q.elegidaId !== null;
    // In an exam only the running part is shown: the next one must not be read before its timer starts.
    return estados.get(q.parte) === 'en_curso';
  });
  return {
    ...vistaResumen(t, t.preguntas.filter((q) => q.elegidaId !== null).length, ahora),
    ahora,
    preguntas: visibles.map((q) => {
      const s = snapshots.get(q.orden)!;
      const corregida = t.terminadoAt !== null || (!examen && q.elegidaId !== null);
      return {
        n: q.orden,
        parte: q.parte,
        tema: q.tema,
        preguntaId: q.preguntaId,
        enunciado: s.enunciado,
        imagen: s.imagen,
        opciones: s.opciones,
        elegidaId: q.elegidaId,
        ...(corregida && { correccion: correccion(q, s) }),
      };
    }),
  };
}

// ── Use cases ──────────────────────────────────────────────

export interface TestsDeps {
  repo: RadioaficionadoRepository;
  /** Server clock (tests move it). */
  reloj?: () => Date;
  rng?: Rng;
  /** A test the sweep could not deliver (it is tried again in the next one). */
  onFalloBarrido?: (err: unknown, testId: number) => void;
}

async function guardar(tx: TxUsuario, antes: Test, despues: Test, ahora: Date) {
  await tx.guardarTest(antes, despues);
  const nuevos = resultadosNuevos(antes, despues);
  if (nuevos.length === 0) return;
  const actual = await tx.progreso(nuevos.map((r) => r.preguntaId));
  await tx.guardarProgreso(
    new Map(nuevos.map((r) => [r.preguntaId, aplicarResultado(actual.get(r.preguntaId) ?? PROGRESO_VACIO, r.acertada, ahora)])),
  );
}

export function crearServicioTests({ repo, reloj = () => new Date(), rng = Math.random, onFalloBarrido = () => undefined }: TestsDeps) {
  /**
   * Loads one of the user's tests, delivers what has expired and applies `accion`. The expiry is saved even if the
   * action is then rejected (e.g. an answer that arrives late).
   */
  async function enTest<T>(
    usuario: string,
    id: number,
    accion: (t: Test, ahora: Date, tx: TxUsuario) => Test | Promise<Test>,
    ver: (t: Test, tx: TxUsuario, ahora: Date) => Promise<T> | T,
  ) {
    const r = await repo.enUsuario(usuario, async (tx) => {
      const antes = await tx.test(id);
      if (!antes) return { fallo: NO_EXISTE() };
      const ahora = reloj();
      let despues = caducar(antes, ahora);
      let fallo: HttpError | undefined;
      try {
        despues = await accion(despues, ahora, tx);
      } catch (err) {
        if (!(err instanceof HttpError)) throw err;
        fallo = err;
      }
      await guardar(tx, antes, despues, ahora);
      return fallo ? { fallo } : { valor: await ver(despues, tx, ahora) };
    });
    if ('fallo' in r && r.fallo) throw r.fallo;
    return (r as { valor: T }).valor;
  }

  /** The user's unfinished tests, once what has expired is delivered. */
  async function abiertosAlDia(tx: TxUsuario, ahora: Date): Promise<Test[]> {
    const abiertos: Test[] = [];
    for (const t of await tx.testsAbiertos()) {
      const alDia = caducar(t, ahora);
      await guardar(tx, t, alDia, ahora);
      if (!alDia.terminadoAt) abiertos.push(alDia);
    }
    return abiertos;
  }

  /** Practices correct at once: during an exam (also in the break) they would give away its answers. */
  function impedirPractica(abiertos: Test[]) {
    const examen = abiertos.find((t) => esExamen(t.modo));
    if (examen) {
      throw new HttpError(409, 'ExamenEnCurso', 'Tienes un simulacro sin terminar. Termínalo para volver a practicar o repasar.', { testId: examen.id });
    }
  }

  const completo = async (t: Test, tx: TxUsuario, ahora: Date) => vistaTest(t, await tx.snapshots(t.id), ahora);

  function elegir(p: PeticionTest, candidatas: Candidata[]): { parte: Parte; elegidas: Candidata[] }[] {
    if (p.modo === 'simulacro' || p.modo === 'parte') {
      const partes = p.modo === 'parte' ? [p.parte] : [...PARTES];
      const necesarias = EXAMEN.preguntasPorParte;
      const grupos = partes.map((parte) => ({ parte, suyas: candidatas.filter((c) => c.parte === parte) }));
      if (grupos.some((g) => g.suyas.length < necesarias)) {
        throw insuficientes(Object.fromEntries(grupos.map((g) => [g.parte, { disponibles: g.suyas.length, necesarias }])));
      }
      return grupos.map((g) => ({ parte: g.parte, elegidas: seleccionar(g.suyas, necesarias, rng) }));
    }
    const repaso = p.modo === 'repaso';
    const posibles = repaso ? candidatas.filter((c) => c.enRepaso) : candidatas.filter((c) => p.temas.includes(c.tema));
    if (posibles.length < p.numero) {
      throw new HttpError(
        422,
        'PreguntasInsuficientes',
        repaso
          ? `Solo tienes ${posibles.length} preguntas pendientes de repaso`
          : `Solo hay ${posibles.length} preguntas verificadas de los temas elegidos`,
        { disponibles: posibles.length, necesarias: p.numero },
      );
    }
    const elegidas = (repaso ? seleccionarRepaso : seleccionar)(posibles, p.numero, rng);
    return [{ parte: elegidas[0].parte, elegidas }];
  }

  return {
    async crear(usuario: string, peticion: PeticionTest) {
      return repo.enUsuario(usuario, async (tx) => {
        const ahora = reloj();
        const examen = esExamen(peticion.modo);
        const abiertos = await abiertosAlDia(tx, ahora);
        if (!examen) impedirPractica(abiertos);
        const enCurso = abiertos.find((t) => esExamen(t.modo));
        if (examen && enCurso) {
          throw new HttpError(409, 'ExamenEnCurso', 'Ya tienes un simulacro sin terminar', { testId: enCurso.id });
        }

        const grupos = elegir(peticion, await tx.candidatas());
        const elegidas = grupos.flatMap((g) => g.elegidas);
        const textos = new Map((await tx.preguntas(elegidas.map((c) => c.id))).map((p) => [p.id, p]));
        // An exam has its parts one after the other; a practice mixes them, with one row per part involved.
        const partes: TestParte[] = examen
          ? grupos.map((g, i) => parteDeExamen(g.parte, i + 1, i === 0 ? ahora : null))
          : PARTES.filter((p) => elegidas.some((c) => c.parte === p)).map((parte, i) => ({
              parte, orden: i + 1, iniciadaAt: ahora, limiteAt: null, entregadaAt: null, aciertos: null,
              total: elegidas.filter((c) => c.parte === parte).length,
            }));

        if (!examen) for (const t of abiertos) await guardar(tx, t, terminar(t, ahora), ahora);
        const nuevo: NuevoTest = {
          modo: peticion.modo,
          creadoAt: ahora,
          partes,
          preguntas: elegidas.map((c, i) => ({
            parte: c.parte, orden: i + 1, preguntaId: c.id, tema: c.tema, snapshot: congelar(textos.get(c.id)!, rng),
          })),
        };
        const id = await tx.crearTest(nuevo);
        return completo((await tx.test(id))!, tx, ahora);
      });
    },

    /** Unfinished tests: one exam and one practice at most. */
    async activos(usuario: string) {
      return repo.enUsuario(usuario, async (tx) => {
        const ahora = reloj();
        const res: { examen: unknown; practica: unknown } = { examen: null, practica: null };
        for (const t of await abiertosAlDia(tx, ahora)) {
          const resumen = {
            ...vistaResumen(t, t.preguntas.filter((q) => q.elegidaId !== null).length, ahora),
            totalPreguntas: t.preguntas.length,
            ahora,
          };
          res[esExamen(t.modo) ? 'examen' : 'practica'] = resumen;
        }
        return res;
      });
    },

    ver: (usuario: string, id: number) => enTest(usuario, id, (t) => t, completo),
    iniciar: (usuario: string, id: number, parte: Parte) => enTest(usuario, id, (t, ahora) => iniciarParte(t, parte, ahora), completo),
    entregar: (usuario: string, id: number, parte: Parte) => enTest(usuario, id, (t, ahora) => entregarParte(t, parte, ahora), completo),
    terminar: (usuario: string, id: number) => enTest(usuario, id, terminar, completo),

    responder: (usuario: string, id: number, n: number, opcionId: number | null) =>
      enTest(usuario, id, async (t, ahora, tx) => {
        if (!esExamen(t.modo)) impedirPractica(await abiertosAlDia(tx, ahora));
        return responder(t, n, opcionId, ahora);
      }, async (t, tx, ahora) => {
        const q = t.preguntas.find((x) => x.orden === n)!;
        const base = { n, elegidaId: q.elegidaId, ahora };
        if (esExamen(t.modo)) {
          const p = t.partes.find((x) => x.parte === q.parte)!;
          return { ...base, restanteMs: Math.max(0, p.limiteAt!.getTime() - ahora.getTime()) };
        }
        const s = (await tx.snapshots(t.id)).get(n)!;
        return { ...base, correccion: correccion(q, s), terminado: t.terminadoAt !== null };
      }),

    /** Delivers every expired part, also of users who never came back. Each access does it too. */
    async barrer(): Promise<number> {
      const caducados = await repo.testsCaducados(reloj());
      let entregados = 0;
      for (const { id, usuario } of caducados) {
        try {
          await enTest(usuario, id, (t) => t, () => null);
          entregados++;
        } catch (err) {
          onFalloBarrido(err, id);
        }
      }
      return entregados;
    },

    async historial(usuario: string, pagina: number) {
      const ahora = reloj();
      const { total, tests } = await repo.historial(usuario, pagina);
      return { total, pagina, tests: tests.map((t: TestResumen) => vistaResumen(t, t.contestadas, ahora)) };
    },

    async progreso(usuario: string) {
      const [porTema, simulacros, repaso] = await Promise.all([
        repo.aciertosPorTema(usuario),
        repo.simulacros(usuario, 50),
        repo.pendientesRepaso(usuario),
      ]);
      const suma = (parte: Parte) =>
        porTema.filter((t) => t.parte === parte).reduce((a, t) => ({ corregidas: a.corregidas + t.corregidas, aciertos: a.aciertos + t.aciertos }), { corregidas: 0, aciertos: 0 });
      return {
        listo: evaluarListo(simulacros.slice(0, LISTO.simulacros).map((s) => s.aciertos)),
        partes: PARTES.map((id) => ({ id, nombre: NOMBRE_PARTE[id], ...suma(id) })),
        temas: TEMAS.map((t) => {
          const f = porTema.find((x) => x.tema === t.id);
          return { id: t.id, parte: t.parte, nombre: t.nombre, corregidas: f?.corregidas ?? 0, aciertos: f?.aciertos ?? 0 };
        }),
        /** Oldest first, for the chart. */
        simulacros: [...simulacros].reverse(),
        repaso,
      };
    },

    async temario() {
      const recuento = await repo.recuento();
      return {
        examen: EXAMEN,
        partes: PARTES.map((id) => ({
          id,
          nombre: NOMBRE_PARTE[id],
          temas: TEMAS.filter((t) => t.parte === id).map((t) => ({
            id: t.id,
            nombre: t.nombre,
            verificadas: recuento.filter((r) => r.tema === t.id && r.estado === 'verificada').reduce((n, r) => n + r.n, 0),
          })),
        })),
      };
    },
  };
}
export type ServicioTests = ReturnType<typeof crearServicioTests>;
