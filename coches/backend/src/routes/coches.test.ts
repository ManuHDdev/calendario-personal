import type { FastifyInstance, InjectOptions } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app';
import { FakeRepo } from '../testing/fakeRepo';
import type { Hook } from './coches';

const API = '/coches/api';
const HOY = '2026-12-24';

// Models Keycloak: x-role picks the caller's role; none -> 401; a role outside the list -> 403.
const roleHook =
  (allowed: string[]): Hook =>
  async (request, reply) => {
    const role = request.headers['x-role'] as string | undefined;
    if (!role) {
      reply.code(401).send({ error: 'Unauthorized' });
      return;
    }
    if (!allowed.includes(role)) reply.code(403).send({ error: 'Forbidden' });
  };

let app: FastifyInstance;
let repo: FakeRepo;

beforeEach(async () => {
  repo = new FakeRepo();
  app = await buildApp({
    repo,
    auth: { read: roleHook(['admin', 'coches_admin', 'coches_invitado']), write: roleHook(['admin', 'coches_admin']) },
    hoy: () => HOY,
  });
});
afterEach(() => app.close());

const call = (method: InjectOptions['method'], url: string, payload?: object, role: string | null = 'coches_admin') =>
  app.inject({ method, url: `${API}${url}`, payload, headers: role ? { 'x-role': role } : {} });

async function nuevoCoche(extra: object = {}) {
  const res = await call('POST', '/coches', { nombre: 'Golf', matricula: '1234BCD', kilometros: 100_000, ...extra });
  expect(res.statusCode).toBe(201);
  return res.json() as { id: number };
}
const detalle = async (id: number) => (await call('GET', `/coches/${id}`)).json();

describe('auth', () => {
  const rutas: [InjectOptions['method'], string, boolean][] = [
    ['GET', '/coches', false],
    ['GET', '/coches/1', false],
    ['GET', '/piezas/1', false],
    ['POST', '/coches', true],
    ['PATCH', '/coches/1', true],
    ['DELETE', '/coches/1', true],
    ['POST', '/coches/1/piezas', true],
    ['PATCH', '/piezas/1', true],
    ['DELETE', '/piezas/1', true],
    ['POST', '/piezas/1/cambios', true],
    ['PUT', '/cambios/1', true],
    ['DELETE', '/cambios/1', true],
  ];
  it.each(rutas)('%s %s', async (method, url, escritura) => {
    const body = method === 'GET' || method === 'DELETE' ? undefined : {};
    expect((await call(method, url, body, null)).statusCode).toBe(401);
    expect((await call(method, url, body, 'familia')).statusCode).toBe(403);
    const invitado = (await call(method, url, body, 'coches_invitado')).statusCode;
    if (escritura) expect(invitado).toBe(403);
    else expect([200, 404]).toContain(invitado);
    expect([401, 403]).not.toContain((await call(method, url, body, 'admin')).statusCode);
  });

  it('health is public', async () => {
    expect((await call('GET', '/health', undefined, null)).statusCode).toBe(200);
  });
});

describe('coches', () => {
  it('creates a car with the default parts and no invented reminders', async () => {
    const { id } = await nuevoCoche();
    const d = await detalle(id);
    expect(d).toMatchObject({ nombre: 'Golf', matricula: '1234 BCD', kilometros: 100_000 });
    expect(d.piezas).toHaveLength(20);
    for (const p of d.piezas) expect(p).toMatchObject({ intervaloKm: null, intervaloMeses: null, ultimoCambio: null, estado: 'sin_datos' });
  });

  it('rejects a duplicate plate whatever its separators, and frees it on delete', async () => {
    const { id } = await nuevoCoche();
    const dup = await call('POST', '/coches', { nombre: 'Otro', matricula: '1234-bcd' });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().message).toBe('Ya tienes un coche con esa matrícula');
    const otro = await nuevoCoche({ matricula: 'M-1234-AB' });
    expect((await call('PATCH', `/coches/${otro.id}`, { matricula: '1234 BCD' })).statusCode).toBe(409);
    expect((await call('PATCH', `/coches/${id}`, { matricula: '1234BCD' })).statusCode).toBe(200);
    await call('DELETE', `/coches/${id}`);
    await nuevoCoche();
  });

  it('patches only the given fields', async () => {
    const { id } = await nuevoCoche({ notas: 'diésel' });
    const res = await call('PATCH', `/coches/${id}`, { kilometros: 90_000 });
    expect(res.json()).toMatchObject({ nombre: 'Golf', kilometros: 90_000, notas: 'diésel' });
  });

  it('answers 400 for bad ids and bodies, 404 for unknown cars', async () => {
    expect((await call('GET', '/coches/abc')).statusCode).toBe(400);
    expect((await call('POST', '/coches')).statusCode).toBe(400);
    expect((await call('GET', '/coches/999')).statusCode).toBe(404);
    expect((await call('PATCH', '/coches/999', { nombre: 'x' })).statusCode).toBe(404);
    expect((await call('DELETE', '/coches/999')).statusCode).toBe(404);
  });

  it('delete cascades and children stop being reachable', async () => {
    const { id } = await nuevoCoche();
    const [pieza] = (await detalle(id)).piezas;
    const cambio = (await call('POST', `/piezas/${pieza.id}/cambios`, { fecha: '2026-01-01' })).json();
    expect((await call('DELETE', `/coches/${id}`)).statusCode).toBe(204);
    expect(repo.borrados).toEqual({ coches: 1, piezas: 20, cambios: 1 });
    expect((await call('GET', '/coches')).json()).toEqual([]);
    expect((await call('GET', `/piezas/${pieza.id}`)).statusCode).toBe(404);
    expect((await call('POST', `/coches/${id}/piezas`, { nombre: 'X', categoria: 'otros' })).statusCode).toBe(404);
    expect((await call('POST', `/piezas/${pieza.id}/cambios`, { fecha: '2026-01-01' })).statusCode).toBe(404);
    expect((await call('PUT', `/cambios/${cambio.id}`, { fecha: '2026-01-01' })).statusCode).toBe(404);
  });
});

describe('piezas y cambios', () => {
  it('adds, edits and deletes a custom part', async () => {
    const { id } = await nuevoCoche();
    const res = await call('POST', `/coches/${id}/piezas`, { nombre: 'Volante bimasa', categoria: 'motor' });
    expect(res.statusCode).toBe(201);
    const pieza = res.json();
    expect(pieza.orden).toBe(21);
    expect((await call('PATCH', `/piezas/${pieza.id}`, { intervaloKm: 200_000 })).json()).toMatchObject({ nombre: 'Volante bimasa', intervaloKm: 200_000 });
    await call('POST', `/piezas/${pieza.id}/cambios`, { fecha: '2026-01-01' });
    expect((await call('DELETE', `/piezas/${pieza.id}`)).statusCode).toBe(204);
    expect(repo.borrados).toEqual({ coches: 0, piezas: 1, cambios: 1 });
    expect((await detalle(id)).piezas).toHaveLength(20);
  });

  it('a change raises the km of the car but never lowers them', async () => {
    const { id } = await nuevoCoche();
    const [pieza] = (await detalle(id)).piezas;
    await call('POST', `/piezas/${pieza.id}/cambios`, { fecha: '2025-01-01', kilometros: 80_000 });
    expect((await detalle(id)).kilometros).toBe(100_000);
    const alta = await call('POST', `/piezas/${pieza.id}/cambios`, { fecha: '2026-12-01', kilometros: 105_000, coste: 89.9, taller: 'Paco' });
    expect(alta.statusCode).toBe(201);
    expect((await detalle(id)).kilometros).toBe(105_000);
    await call('PUT', `/cambios/${alta.json().id}`, { fecha: '2026-12-01', kilometros: 104_000 });
    expect((await detalle(id)).kilometros).toBe(105_000);
  });

  it('returns history newest first with the current status', async () => {
    const { id } = await nuevoCoche();
    const [pieza] = (await detalle(id)).piezas;
    await call('PATCH', `/piezas/${pieza.id}`, { intervaloMeses: 12 });
    for (const fecha of ['2025-06-01', '2025-12-10', '2024-01-01']) await call('POST', `/piezas/${pieza.id}/cambios`, { fecha });
    const d = (await call('GET', `/piezas/${pieza.id}`)).json();
    expect(d.cambios.map((c: { fecha: string }) => c.fecha)).toEqual(['2025-12-10', '2025-06-01', '2024-01-01']);
    expect(d).toMatchObject({ estado: 'vencido', proximaFecha: '2026-12-10', coche: { id, nombre: 'Golf' } });
    expect((await call('GET', '/coches')).json()[0].avisos).toEqual({ vencidas: 1, proximas: 0 });
    await call('DELETE', `/cambios/${d.cambios[0].id}`);
    expect((await call('GET', `/piezas/${pieza.id}`)).json().ultimoCambio.fecha).toBe('2025-06-01');
  });

  it('accepts today and rejects future or invalid dates', async () => {
    const { id } = await nuevoCoche();
    const [pieza] = (await detalle(id)).piezas;
    const crear = (fecha: string) => call('POST', `/piezas/${pieza.id}/cambios`, { fecha });
    expect((await crear(HOY)).statusCode).toBe(201);
    const futura = await crear('2026-12-25');
    expect(futura.statusCode).toBe(400);
    expect(futura.json().message).toBe('Fecha: no puede ser futura');
    expect((await crear('2026-02-30')).statusCode).toBe(400);
  });
});
