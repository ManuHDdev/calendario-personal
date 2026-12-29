import type { FastifyInstance, InjectOptions } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app';
import type { Parte } from '../domain/temario';
import { hasAnyRole } from '../middleware/auth';
import { ROLES_ADMIN, ROLES_USO } from '../roles';
import { crearServicioTests } from '../servicios/tests';
import { bancoGenerado, rngDe, unaPregunta } from '../testing/fabrica';
import { FakeRepo } from '../testing/fakeRepo';
import type { Hook } from './tests';

const API = '/radioaficionado/api';
const T0 = Date.parse('2026-12-29T10:00:00Z');
const MIN = 60_000;

// Models Keycloak: "role:sub" in the header; none -> 401; a role outside the list -> 403.
const hook =
  (permitidos: string[]): Hook =>
  async (request, reply) => {
    const [rol, sub] = String(request.headers['x-usuario'] ?? '').split(':');
    if (!rol) return void reply.code(401).send({ error: 'Unauthorized' });
    if (!hasAnyRole({ realm_access: { roles: [rol] } }, permitidos)) return void reply.code(403).send({ error: 'Forbidden' });
    request.user = sub ? { sub } : {};
  };

let app: FastifyInstance;
let repo: FakeRepo;
let ahora: number;
const reloj = () => new Date(ahora);

beforeEach(async () => {
  ahora = T0;
  repo = new FakeRepo();
  await repo.sembrar(bancoGenerado(6));
  app = await buildApp({ repo, auth: { usar: hook(ROLES_USO), administrar: hook(ROLES_ADMIN) }, reloj, rng: rngDe(7) });
});
afterEach(() => app.close());

const ANA = 'radioaficionado_invitado:ana';
const LUIS = 'radioaficionado_admin:luis';
const call = (method: InjectOptions['method'], url: string, payload?: object, usuario: string | null = ANA) =>
  app.inject({ method, url: `${API}${url}`, payload, headers: usuario ? { 'x-usuario': usuario } : {} });

interface Q {
  n: number; parte: Parte; tema: string; preguntaId: number; enunciado: string; opciones: { id: number; texto: string }[];
  elegidaId: number | null; correccion?: { correctaId: number; acertada: boolean; explicacion: string };
}
interface T {
  id: number; modo: string; terminadoAt: string | null; aprobado?: boolean | null; preguntas: Q[];
  partes: { parte: Parte; estado: string; restanteMs: number | null; limiteAt: string | null; entregadaAt: string | null; aciertos?: number; total: number; aprobada?: boolean }[];
}
const crear = async (cuerpo: object, usuario = ANA): Promise<T> => {
  const r = await call('POST', '/tests', cuerpo, usuario);
  expect(r.statusCode, r.body).toBe(201);
  return r.json();
};
const ver = async (id: number, usuario = ANA): Promise<T> => (await call('GET', `/tests/${id}`, undefined, usuario)).json();
// The fixtures mark the right option in its text, so tests do not need the API to reveal it.
const opcion = (q: Q, bien: boolean) => q.opciones.find((o) => o.texto.startsWith('Correcta') === bien)!.id;
const responder = (t: { id: number }, q: Q, bien: boolean, usuario = ANA) =>
  call('PUT', `/tests/${t.id}/preguntas/${q.n}`, { opcionId: opcion(q, bien) }, usuario);
const contestar = async (t: T, bien: number, mal = 0) => {
  for (const [i, q] of t.preguntas.slice(0, bien + mal).entries()) expect((await responder(t, q, i < bien)).statusCode).toBe(200);
};
const partes = (t: T) => t.partes.map((p) => [p.aciertos, p.total, p.aprobada]);
/** Nothing that tells right from wrong, at any depth. */
const sinPistas = (cuerpo: string) => expect(cuerpo).not.toMatch(/correcta(Id)?"|acertad|aciertos|aprobad|explicacion|"fuente"|referencia/);

describe('access', () => {
  const uso: [InjectOptions['method'], string][] = [
    ['GET', '/temas'], ['GET', '/progreso'], ['GET', '/tests'], ['GET', '/tests/activo'], ['GET', '/tests/1'], ['POST', '/tests'],
    ['PUT', '/tests/1/preguntas/1'], ['POST', '/tests/1/partes/tecnica/iniciar'], ['POST', '/tests/1/partes/tecnica/entregar'],
    ['POST', '/tests/1/terminar'], ['POST', '/preguntas/1/reportes'],
  ];
  const admin: [InjectOptions['method'], string][] = [
    ['GET', '/admin/resumen'], ['GET', '/admin/preguntas'], ['GET', '/admin/preguntas/1'], ['POST', '/admin/preguntas'], ['PUT', '/admin/preguntas/1'],
    ['PATCH', '/admin/preguntas/1/estado'], ['GET', '/admin/reportes'], ['POST', '/admin/reportes/1/resolver'], ['GET', '/admin/exportar'],
    ['POST', '/admin/importar/previa'], ['POST', '/admin/importar'],
  ];
  it.each([...uso, ...admin])('%s %s needs a session and the right role', async (m, url) => {
    expect((await call(m, url, {}, null)).statusCode).toBe(401);
    for (const rol of ['familia:x', 'invitado:x', 'coches_admin:x']) expect((await call(m, url, {}, rol)).statusCode).toBe(403);
    const esAdmin = url.startsWith('/admin');
    expect((await call(m, url, {}, ANA)).statusCode === 403).toBe(esAdmin);
    for (const rol of ['admin:x', LUIS]) expect([401, 403]).not.toContain((await call(m, url, {}, rol)).statusCode);
  });
  it('needs the user id in the token', async () => {
    expect((await call('GET', '/tests', undefined, 'admin:')).statusCode).toBe(401);
  });
  it('health is public and nothing is cached', async () => {
    const r = await call('GET', '/health', undefined, null);
    expect(r.statusCode).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
  });
  it('nobody sees or touches the test of another user, not even an admin', async () => {
    const t = await crear({ modo: 'simulacro' });
    for (const [m, u] of [['GET', ''], ['PUT', '/preguntas/1'], ['POST', '/partes/tecnica/entregar'], ['POST', '/terminar']] as const) {
      expect((await call(m, `/tests/${t.id}${u}`, { opcionId: null }, LUIS)).statusCode).toBe(404);
    }
    expect((await call('GET', '/tests/activo', undefined, LUIS)).json()).toEqual({ examen: null, practica: null });
    expect((await ver(t.id)).terminadoAt).toBeNull();
  });
});

describe('mock exam', () => {
  it('has 30 + 30 different verified questions spread over the topics, with their options shuffled', async () => {
    await repo.crearPreguntas(['borrador', 'dudosa', 'retirada'].map((estado) => unaPregunta({ estado: estado as 'borrador', enunciado: `no usar ${estado}` })));
    let t = await crear({ modo: 'simulacro' });
    expect(t.partes.map((p) => [p.parte, p.estado, p.total])).toEqual([['tecnica', 'en_curso', 30], ['normativa', 'pendiente', 30]]);
    expect(t.preguntas).toHaveLength(30); // the second part cannot be read before it starts
    const todas = repo.tests[0].preguntas;
    expect(new Set(todas.map((q) => q.preguntaId)).size).toBe(60);
    expect([...repo.tests[0].snapshots.values()].some((s) => s.enunciado.startsWith('no usar'))).toBe(false);
    const porTema = new Map<string, number>();
    for (const q of todas) porTema.set(q.tema, (porTema.get(q.tema) ?? 0) + 1);
    expect([...porTema].filter(([k]) => k.startsWith('t')).every(([, n]) => n === 3)).toBe(true);
    expect([...porTema].filter(([k]) => k.startsWith('n')).every(([, n]) => n === 3 || n === 4)).toBe(true);
    const posiciones = new Set(t.preguntas.map((q) => q.opciones.findIndex((o) => o.texto.startsWith('Correcta'))));
    expect(posiciones.size).toBe(4);
    // Reloading shows the same order.
    const otra = await ver(t.id);
    expect(otra.preguntas).toEqual(t.preguntas);
    t = otra;
  });

  it('reveals nothing until every part has been delivered', async () => {
    const t = await crear({ modo: 'simulacro' });
    const respuestas = [await call('GET', `/tests/${t.id}`)];
    respuestas.push(await responder(t, t.preguntas[0], false), await responder(t, t.preguntas[1], true));
    respuestas.push(await call('POST', `/preguntas/${t.preguntas[0].preguntaId}/reportes`, { motivo: 'respuesta_incorrecta' }));
    respuestas.push(await call('POST', `/tests/${t.id}/partes/tecnica/entregar`));
    respuestas.push(await call('GET', '/tests/activo'), await call('GET', '/tests'));
    respuestas.push(await call('POST', `/tests/${t.id}/partes/normativa/iniciar`));
    for (const r of respuestas) {
      expect(r.statusCode).toBeLessThan(300);
      sinPistas(r.body);
    }
    const progreso = (await call('GET', '/progreso')).json();
    expect(progreso.repaso).toEqual({ tecnica: 0, normativa: 0 });
    expect(progreso.partes[0]).toMatchObject({ corregidas: 0, aciertos: 0 });
  });

  it('corrects by option id with 15 to pass in EACH part, and counts blanks as failures', async () => {
    let t = await crear({ modo: 'simulacro' });
    await contestar(t, 15, 5);
    t = (await call('POST', `/tests/${t.id}/partes/tecnica/entregar`)).json();
    expect(t.preguntas).toEqual([]);
    t = (await call('POST', `/tests/${t.id}/partes/normativa/iniciar`)).json();
    await contestar(t, 14);
    t = (await call('POST', `/tests/${t.id}/partes/normativa/entregar`)).json();
    expect(partes(t)).toEqual([[15, 30, true], [14, 30, false]]);
    expect(t.aprobado).toBe(false);
    expect(t.preguntas).toHaveLength(60);
    for (const q of t.preguntas) {
      expect(q.opciones.find((o) => o.id === q.correccion!.correctaId)!.texto).toMatch(/^Correcta/);
      expect(q.correccion!.acertada).toBe(q.elegidaId === q.correccion!.correctaId);
    }
    const p = (await call('GET', '/progreso')).json();
    expect(p.partes.map((x: { corregidas: number; aciertos: number }) => [x.corregidas, x.aciertos])).toEqual([[30, 15], [30, 14]]);
    expect(p.repaso).toEqual({ tecnica: 15, normativa: 16 });
    expect(p.simulacros).toEqual([{ id: t.id, fecha: new Date(T0).toISOString(), aciertos: { tecnica: 15, normativa: 14 } }]);
    const h = (await call('GET', '/tests')).json();
    expect(h).toMatchObject({ total: 1, tests: [{ id: t.id, aprobado: false, contestadas: 34 }] });
  });

  it('recovers the test with the real time left', async () => {
    const t = await crear({ modo: 'simulacro' });
    expect(t.partes[0].restanteMs).toBe(45 * MIN);
    await responder(t, t.preguntas[4], true);
    ahora += 20 * MIN;
    const { examen } = (await call('GET', '/tests/activo')).json();
    expect(examen).toMatchObject({ id: t.id, contestadas: 1, totalPreguntas: 60 });
    const r = await ver(t.id);
    expect(r.partes[0].restanteMs).toBe(25 * MIN);
    expect(r.preguntas[4].elegidaId).toBe(opcion(t.preguntas[4], true));
  });

  it('delivers by itself when the time is over and rejects late answers', async () => {
    const t = await crear({ modo: 'parte', parte: 'normativa' });
    await responder(t, t.preguntas[0], true);
    ahora += 45 * MIN;
    const tarde = await responder(t, t.preguntas[1], true);
    expect(tarde.statusCode).toBe(409);
    expect(tarde.json().error).toBe('ParteEntregada');
    const r = await ver(t.id);
    expect(partes(r)).toEqual([[1, 30, false]]);
    expect(r.terminadoAt).toBe(new Date(T0 + 45 * MIN).toISOString());
    expect((await call('GET', '/tests/activo')).json().examen).toBeNull();
  });

  it('the sweep delivers the tests of users who never come back', async () => {
    const t = await crear({ modo: 'simulacro' });
    ahora += 300 * MIN;
    const servicio = crearServicioTests({ repo, reloj });
    expect(await servicio.barrer()).toBe(1);
    expect(await servicio.barrer()).toBe(0);
    expect(repo.tests[0].partes[0].entregadaAt).toEqual(new Date(T0 + 45 * MIN));
    // The second part keeps its whole time for when the user starts it.
    const r: T = (await call('POST', `/tests/${t.id}/partes/normativa/iniciar`)).json();
    expect(r.partes[1].restanteMs).toBe(45 * MIN);
    expect(r.preguntas.every((q) => q.parte === 'normativa')).toBe(true);
  });

  it('one failure in the sweep does not stop the rest', async () => {
    await crear({ modo: 'parte', parte: 'tecnica' });
    await crear({ modo: 'parte', parte: 'tecnica' }, LUIS);
    ahora += 45 * MIN;
    const original = repo.enUsuario.bind(repo);
    repo.enUsuario = (usuario, fn) => (usuario === 'ana' ? Promise.reject(new Error('db')) : original(usuario, fn));
    const fallos: unknown[] = [];
    const servicio = crearServicioTests({ repo, reloj, onFalloBarrido: (err, id) => fallos.push([(err as Error).message, id]) });
    expect(await servicio.barrer()).toBe(1);
    expect(fallos).toEqual([['db', repo.tests[0].id]]);
    expect(repo.tests.map((t) => !!t.terminadoAt)).toEqual([false, true]);
    repo.enUsuario = original;
    expect(await servicio.barrer()).toBe(1);
  });

  it('delivering twice at once gives one result and counts the progress once', async () => {
    const t = await crear({ modo: 'parte', parte: 'tecnica' });
    await contestar(t, 2);
    const url = `/tests/${t.id}/partes/tecnica/entregar`;
    const [a, b] = await Promise.all([call('POST', url), call('POST', url)]);
    expect([a.statusCode, b.statusCode]).toEqual([200, 200]);
    expect(a.json()).toEqual(b.json());
    expect([...repo.avances.get('ana')!.values()].every((p) => p.vistas === 1)).toBe(true);
  });

  it('only one unfinished exam per user', async () => {
    const t = await crear({ modo: 'simulacro' });
    const r = await call('POST', '/tests', { modo: 'parte', parte: 'tecnica' });
    expect(r.statusCode).toBe(409);
    expect(r.json()).toMatchObject({ error: 'ExamenEnCurso', testId: t.id });
    await crear({ modo: 'simulacro' }, LUIS);
    await call('POST', `/tests/${t.id}/terminar`);
    await crear({ modo: 'parte', parte: 'tecnica' });
  });

  it('ending now gives 0 to the part never started, without counting it as failures', async () => {
    const t = await crear({ modo: 'simulacro' });
    await contestar(t, 3);
    const r: T = (await call('POST', `/tests/${t.id}/terminar`)).json();
    expect(partes(r)).toEqual([[3, 30, false], [0, 30, false]]);
    const p = (await call('GET', '/progreso')).json();
    expect(p.repaso).toEqual({ tecnica: 27, normativa: 0 });
    expect(p.partes.map((x: { corregidas: number }) => x.corregidas)).toEqual([30, 0]);
  });

  it('says how many are missing instead of repeating questions', async () => {
    const pocas = new FakeRepo();
    await pocas.sembrar(bancoGenerado(3)); // 30 of tecnica, 27 of normativa
    const otra = await buildApp({ repo: pocas, auth: { usar: hook(ROLES_USO), administrar: hook(ROLES_ADMIN) } });
    const post = (payload: object) => otra.inject({ method: 'POST', url: `${API}/tests`, payload, headers: { 'x-usuario': ANA } });
    const r = await post({ modo: 'simulacro' });
    expect(r.statusCode).toBe(422);
    expect(r.json()).toMatchObject({
      error: 'PreguntasInsuficientes',
      partes: { tecnica: { disponibles: 30, necesarias: 30 }, normativa: { disponibles: 27, necesarias: 30 } },
    });
    expect(r.json().message).toMatch(/Normativa: hay 27 y hacen falta 30/);
    expect((await post({ modo: 'parte', parte: 'tecnica' })).statusCode).toBe(201);
    await otra.close();
  });

  it.each([[{}], [{ modo: 'otro' }], [{ modo: 'parte' }], [{ modo: 'practica', temas: [], numero: 5 }], [{ modo: 'practica', temas: ['zz'], numero: 5 }], [{ modo: 'repaso', numero: 0 }]])(
    'rejects %j', async (cuerpo) => expect((await call('POST', '/tests', cuerpo)).statusCode).toBe(400));
});

describe('no practice during an exam', () => {
  const rechazada = async (r: ReturnType<typeof call>, testId: number) => {
    const { statusCode, body } = await r;
    expect(statusCode).toBe(409);
    expect(JSON.parse(body)).toEqual({ error: 'ExamenEnCurso', testId, message: expect.stringMatching(/simulacro sin terminar/) });
    sinPistas(body);
  };
  const PRACTICA = { modo: 'practica', temas: ['t1'], numero: 6 };

  it('neither creates nor corrects one, also in the break, until the exam ends', async () => {
    const vieja = await crear(PRACTICA);
    await responder(vieja, vieja.preguntas[0], false); // something to review
    const t = await crear({ modo: 'simulacro' });
    const intentar = async () => {
      await rechazada(call('POST', '/tests', PRACTICA), t.id);
      await rechazada(call('POST', '/tests', { modo: 'repaso', numero: 1 }), t.id);
      await rechazada(responder(vieja, vieja.preguntas[1], true), t.id);
    };
    await intentar();
    await call('POST', `/tests/${t.id}/partes/tecnica/entregar`);
    await intentar();
    await call('POST', `/tests/${t.id}/partes/normativa/iniciar`);
    await intentar();
    await call('POST', `/tests/${t.id}/terminar`);
    expect((await responder(vieja, vieja.preguntas[1], true)).statusCode).toBe(200);
    await crear({ modo: 'repaso', numero: 1 });
  });

  it('opening or ending an old practice only shows what was already corrected', async () => {
    const vieja = await crear(PRACTICA);
    await responder(vieja, vieja.preguntas[0], true);
    const t = await crear({ modo: 'parte', parte: 'tecnica' });
    expect((await ver(vieja.id)).preguntas.map((q) => !!q.correccion)).toEqual([true, false, false, false, false, false]);
    const fin: T = (await call('POST', `/tests/${vieja.id}/terminar`)).json();
    expect(fin.preguntas.map((q) => q.n)).toEqual([1]);
    expect((await ver(vieja.id)).preguntas.map((q) => q.n)).toEqual([1]);
    sinPistas((await call('GET', `/tests/${t.id}`)).body);
  });

  it('an exam whose time is over does not get in the way', async () => {
    const vieja = await crear(PRACTICA);
    const t = await crear({ modo: 'parte', parte: 'tecnica' });
    ahora += 45 * MIN;
    expect((await responder(vieja, vieja.preguntas[0], true)).statusCode).toBe(200);
    expect(repo.tests.find((x) => x.id === t.id)!.terminadoAt).toEqual(new Date(ahora));
    await crear(PRACTICA);
  });
});

describe('seed', () => {
  it('fills an empty bank only: a question with another key does not come back', async () => {
    const vacio = new FakeRepo();
    const semilla = bancoGenerado(1);
    expect(await vacio.sembrar(semilla)).toBe(semilla.length);
    await vacio.editarPregunta(vacio.preguntas[0].id, { ...semilla[0], clave: 'otra', estado: 'dudosa' });
    expect(await vacio.sembrar(semilla)).toBe(0);
    expect(vacio.preguntas).toHaveLength(semilla.length);
    expect(vacio.preguntas.some((p) => p.clave === semilla[0].clave)).toBe(false);
  });
});

describe('practice', () => {
  it('corrects each answer at once and then locks it', async () => {
    const t = await crear({ modo: 'practica', temas: ['t1', 'n2'], numero: 4 });
    expect(t.preguntas.map((q) => q.tema).sort()).toEqual(['n2', 'n2', 't1', 't1']);
    expect(t.preguntas.every((q) => !q.correccion)).toBe(true);
    const [q] = t.preguntas;
    const r = await responder(t, q, false);
    expect(r.json()).toMatchObject({ terminado: false, correccion: { acertada: false, correctaId: opcion(q, true), explicacion: expect.stringMatching(/Correcta/), fuente: 'propia' } });
    expect((await responder(t, q, false)).statusCode).toBe(200); // retry after a lost response
    expect((await responder(t, q, true)).json().error).toBe('YaRespondida');
    const v = await ver(t.id);
    expect(v.preguntas.map((x) => !!x.correccion)).toEqual([true, false, false, false]);
  });

  it('ends with the last answer; a new one closes the previous one, which counts what was answered', async () => {
    const a = await crear({ modo: 'practica', temas: ['t1'], numero: 5 });
    await contestar(a, 1, 1);
    const b = await crear({ modo: 'practica', temas: ['t2'], numero: 1 });
    const cerrada = await ver(a.id);
    expect(cerrada.partes[0]).toMatchObject({ aciertos: 1, total: 2, aprobada: null });
    expect(cerrada.preguntas).toHaveLength(2);
    expect((await responder(b, b.preguntas[0], true)).json().terminado).toBe(true);
    await crear({ modo: 'practica', temas: ['t2'], numero: 1 });
    await crear({ modo: 'practica', temas: ['t2'], numero: 1 }); // the one before was empty: not in the history
    expect((await call('GET', '/tests')).json().tests.map((t: T) => t.id)).toEqual([b.id, a.id]);
    // Unanswered practice questions stay out of the percentages.
    expect((await call('GET', '/progreso')).json().partes[0]).toMatchObject({ corregidas: 3, aciertos: 2 });
  });

  it('does not allow more questions than there are', async () => {
    const r = await call('POST', '/tests', { modo: 'practica', temas: ['t1'], numero: 7 });
    expect(r.statusCode).toBe(422);
    expect(r.json()).toMatchObject({ error: 'PreguntasInsuficientes', disponibles: 6, necesarias: 7 });
  });
});

describe('review', () => {
  it('brings the failed questions back until three right answers in a row', async () => {
    const t = await crear({ modo: 'practica', temas: ['t1'], numero: 3 });
    await contestar(t, 1, 2);
    const falladas = t.preguntas.slice(1).map((q) => q.preguntaId).sort();
    expect((await call('POST', '/tests', { modo: 'repaso', numero: 3 })).json()).toMatchObject({ error: 'PreguntasInsuficientes', disponibles: 2 });
    for (let vez = 1; vez <= 3; vez++) {
      const r = await crear({ modo: 'repaso', numero: 2 });
      expect(r.preguntas.map((q) => q.preguntaId).sort()).toEqual(falladas);
      await contestar(r, 2);
    }
    expect((await call('GET', '/progreso')).json().repaso.tecnica).toBe(0);
    expect((await call('POST', '/tests', { modo: 'repaso', numero: 1 })).statusCode).toBe(422);
  });
  it('leaves out questions that are no longer verified', async () => {
    const t = await crear({ modo: 'practica', temas: ['t1'], numero: 1 });
    await contestar(t, 0, 1);
    await call('PATCH', `/admin/preguntas/${t.preguntas[0].preguntaId}/estado`, { estado: 'dudosa' }, LUIS);
    expect((await call('POST', '/tests', { modo: 'repaso', numero: 1 })).statusCode).toBe(422);
  });
});

describe('ready to book', () => {
  it('after five mocks in a row with 25 or more in both parts', async () => {
    const simulacro = async (tec: number, nor: number) => {
      let t = await crear({ modo: 'simulacro' });
      await contestar(t, tec);
      await call('POST', `/tests/${t.id}/partes/tecnica/entregar`);
      t = (await call('POST', `/tests/${t.id}/partes/normativa/iniciar`)).json();
      await contestar(t, nor);
      await call('POST', `/tests/${t.id}/partes/normativa/entregar`);
      ahora += MIN;
    };
    const listo = async () => (await call('GET', '/progreso')).json().listo;
    for (let i = 0; i < 4; i++) await simulacro(25, 30);
    expect(await listo()).toMatchObject({ listo: false, cumplen: 4 });
    await simulacro(30, 25);
    expect(await listo()).toMatchObject({ listo: true, cumplen: 5 });
    await simulacro(30, 24);
    expect(await listo()).toMatchObject({ listo: false, cumplen: 4 });
  });
});

describe('bank administration', () => {
  const nueva = unaPregunta({ enunciado: '¿Qué función tiene un varistor en la alimentación?', opciones: ['Proteger de sobretensiones', 'Amplificar', 'Rectificar', 'Oscilar'] });
  const admin = (m: InjectOptions['method'], url: string, cuerpo?: object) => call(m, `/admin${url}`, cuerpo, LUIS);

  it('editing or retiring a question does not change old results, and options keep their ids', async () => {
    const t = await crear({ modo: 'practica', temas: ['t1'], numero: 1 });
    await contestar(t, 1);
    const antes = await ver(t.id);
    const id = t.preguntas[0].preguntaId;
    const p = (await admin('GET', `/preguntas/${id}`)).json();
    const correcta = p.opciones.findIndex((o: { id: number }) => o.id === p.correctaId);
    const editada = await admin('PUT', `/preguntas/${id}`, { ...unaPregunta(), enunciado: 'Otro texto distinto', opciones: ['w', 'x', 'y', 'z'], correcta: (correcta + 1) % 4 });
    expect(editada.statusCode, editada.body).toBe(200);
    expect(editada.json().opciones.map((o: { id: number }) => o.id)).toEqual(p.opciones.map((o: { id: number }) => o.id));
    expect(editada.json().correctaId).not.toBe(p.correctaId);
    await admin('PATCH', `/preguntas/${id}/estado`, { estado: 'retirada' });
    const despues = await ver(t.id);
    expect(despues.preguntas).toEqual(antes.preguntas);
    expect(despues.partes).toEqual(antes.partes);
  });

  it('warns about a repeated question and saves it if the admin insists', async () => {
    expect((await admin('POST', '/preguntas', nueva)).statusCode).toBe(201);
    const r = await admin('POST', '/preguntas', nueva);
    expect(r.statusCode).toBe(409);
    expect(r.json()).toMatchObject({ error: 'PosibleDuplicada', similares: [{ enunciado: nueva.enunciado, similitud: 1 }] });
    expect((await admin('POST', '/preguntas', { ...nueva, correcta: 2 })).json().message).toMatch(/otra respuesta correcta/);
    const id = (await admin('POST', '/preguntas?forzar=1', nueva)).json().id;
    // Changing something else does not ask again.
    expect((await admin('PUT', `/preguntas/${id}`, { ...nueva, nota: 'x' })).statusCode).toBe(200);
  });

  it('only verifies complete questions', async () => {
    const { id } = (await admin('POST', '/preguntas', { ...nueva, explicacion: '', estado: 'borrador' })).json();
    const r = await admin('PATCH', `/preguntas/${id}/estado`, { estado: 'verificada' });
    expect(r.statusCode).toBe(422);
    expect(r.json().message).toMatch(/la explicación/);
    expect((await admin('PATCH', `/preguntas/${id}/estado`, { estado: 'dudosa', nota: 'Falta fuente' })).json()).toMatchObject({ estado: 'dudosa', nota: 'Falta fuente' });
    expect((await admin('PATCH', '/preguntas/99999/estado', { estado: 'dudosa' })).statusCode).toBe(404);
  });

  it('filters and searches without accents', async () => {
    const id = (await admin('POST', '/preguntas', nueva)).json().id;
    const buscar = async (q: string) => (await admin('GET', `/preguntas?${q}`)).json();
    expect(await buscar('texto=FUNCION%20varistor')).toMatchObject({ total: 1, preguntas: [{ id }] });
    expect((await buscar(`texto=%23${id}`)).total).toBe(1);
    expect((await buscar('texto=sobretensiones')).total).toBe(1);
    expect((await buscar('texto=%25')).total).toBe(0);
    expect((await buscar('tema=n3&estado=verificada&fuente=propia&parte=')).total).toBe(6);
    const p2 = await buscar('pagina=2');
    expect([p2.total, p2.preguntas.length]).toEqual([115, 20]);
    expect((await admin('GET', '/preguntas?estado=zz')).statusCode).toBe(400);
  });

  it('counts by part, topic, source and state', async () => {
    await admin('POST', '/preguntas', { ...nueva, estado: 'dudosa', fuente: 'URE' });
    const r = (await admin('GET', '/resumen')).json();
    expect(r).toMatchObject({ total: 115, estados: { verificada: 114, dudosa: 1, borrador: 0, retirada: 0 } });
    expect(r.temas[0]).toMatchObject({ id: 't1', total: 7, estados: { verificada: 6 } });
    expect(r.partes.map((p: { total: number }) => p.total)).toEqual([61, 54]);
    expect(r.fuentes.map((f: { fuente: string; total: number }) => [f.fuente, f.total])).toEqual([['propia', 114], ['URE', 1]]);
    expect((await call('GET', '/temas')).json().partes[0].temas[0]).toEqual({ id: 't1', nombre: expect.any(String), verificadas: 6 });
  });

  it('previews an import without writing, then imports only what is valid', async () => {
    const propias = [nueva, { ...nueva, correcta: 1 }, { ...nueva, opciones: ['a'] }, bancoGenerado(1)[0]];
    const contenido = JSON.stringify({ version: 1, preguntas: propias });
    const previa = (await admin('POST', '/importar/previa', { formato: 'json', contenido })).json();
    expect(previa).toMatchObject({ total: 4, validas: 1, contradictorias: 1, errores: 1, duplicadas: 1 });
    expect(repo.preguntas).toHaveLength(114);
    // Same file sent twice at once: the second finds the first.
    const importar = (extra = {}) => admin('POST', '/importar', { formato: 'json', contenido, ...extra });
    const [a, b] = (await Promise.all([importar(), importar()])).map((r) => r.json());
    expect([a.importadas, b.importadas]).toEqual([1, 0]);
    expect((await importar({ incluirContradictorias: true })).json().importadas).toBe(1);
    expect((await importar({ incluirContradictorias: true })).json().importadas).toBe(0);
    expect(repo.preguntas).toHaveLength(116);
    expect((await admin('POST', '/importar', { formato: 'json', contenido: '{' })).json()).toMatchObject({ error: 'ArchivoNoValido' });
  });

  it('imports contradictory questions as doubtful only when asked', async () => {
    await admin('POST', '/preguntas', nueva);
    const contenido = JSON.stringify([{ ...nueva, correcta: 1 }]);
    expect((await admin('POST', '/importar', { formato: 'json', contenido })).json().importadas).toBe(0);
    expect((await admin('POST', '/importar', { formato: 'json', contenido, incluirContradictorias: true })).json().importadas).toBe(1);
    expect(repo.preguntas.at(-1)).toMatchObject({ estado: 'dudosa', nota: expect.stringMatching(/^Contradice/) });
  });

  it.each(['json', 'csv'])('exports %s, and importing it back finds everything repeated', async (formato) => {
    const r = await admin('GET', `/exportar?formato=${formato}&parte=normativa`);
    expect(r.headers['content-disposition']).toBe(`attachment; filename="radioaficionado-2026-12-29.${formato}"`);
    const previa = (await admin('POST', '/importar/previa', { formato, contenido: r.body })).json();
    expect(previa).toMatchObject({ total: 54, duplicadas: 54, errores: 0 });
  });

  it('accepts files much larger than an ordinary request', async () => {
    const contenido = JSON.stringify([{ ...nueva, imagen: `data:image/png;base64,${'A'.repeat(500_000)}` }]);
    expect((await admin('POST', '/importar', { formato: 'json', contenido })).json().importadas).toBe(1);
    expect((await call('POST', '/tests', { modo: 'x'.repeat(70_000) })).statusCode).toBe(413);
  });

  it('receives reports, one open per user and question, and resolves them', async () => {
    const id = repo.preguntas[0].id;
    const avisar = (cuerpo: object, u = ANA) => call('POST', `/preguntas/${id}/reportes`, cuerpo, u);
    expect((await avisar({ motivo: 'otro' })).statusCode).toBe(400);
    expect((await avisar({ motivo: 'duplicada' })).json()).toEqual({ ok: true });
    await avisar({ motivo: 'otro', comentario: 'Se ve mal' });
    await avisar({ motivo: 'duplicada' }, LUIS);
    expect((await call('POST', '/preguntas/99999/reportes', { motivo: 'duplicada' })).statusCode).toBe(404);
    const lista = (await admin('GET', '/reportes')).json();
    expect(lista.map((r: { motivo: string }) => r.motivo)).toEqual(['otro', 'duplicada']);
    expect(lista[0]).toMatchObject({ preguntaId: id, comentario: 'Se ve mal', estadoPregunta: 'verificada' });
    expect(lista[0]).not.toHaveProperty('usuario');
    expect((await admin('POST', `/reportes/${lista[0].id}/resolver`)).statusCode).toBe(204);
    expect((await admin('POST', `/reportes/${lista[0].id}/resolver`)).statusCode).toBe(404);
    expect((await admin('GET', '/resumen')).json().reportesAbiertos).toBe(1);
  });
});
