import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { CochesRepository } from '../db/repository';
import { calcularEstado } from '../domain/estado';
import { hoyMadrid } from '../domain/fechas';
import {
  cambioSchema,
  cocheNuevoSchema,
  cochePatchSchema,
  idSchema,
  piezaNuevaSchema,
  piezaPatchSchema,
} from '../domain/schemas';
import type { Coche, PiezaConUltimo } from '../domain/types';
import { HttpError } from '../errors';

export const API_PREFIX = '/coches/api';

export type Hook = (request: FastifyRequest, reply: FastifyReply) => Promise<void>;

export interface AppDeps {
  repo: CochesRepository;
  auth: {
    /** admin, coches_admin, coches_invitado */
    read: Hook;
    /** admin, coches_admin */
    write: Hook;
  };
  /** Today as YYYY-MM-DD (tests). */
  hoy?: () => string;
  logger?: boolean;
}

function encontrado<T>(valor: T | null | false, que: string): T {
  if (valor === null || valor === false) throw new HttpError(404, 'NotFound', `${que} no existe o se ha eliminado`);
  return valor;
}

const idDe = (request: FastifyRequest) => idSchema.parse(request.params).id;

export function cochesRoutes({ repo, auth, hoy = () => hoyMadrid() }: AppDeps) {
  const conEstado = (pieza: PiezaConUltimo, coche: Coche) => ({
    ...pieza,
    ...calcularEstado({ ...pieza, kmActual: coche.kilometros, hoy: hoy() }),
  });

  return async function (app: FastifyInstance) {
    const leer = { preHandler: auth.read };
    const escribir = { preHandler: auth.write };

    // ── Coches ──────────────────────────────────────────────
    app.get('/coches', leer, async () => {
      const coches = await repo.listarCoches();
      const piezas = await repo.listarPiezas(coches.map((c) => c.id));
      return coches.map((coche) => {
        const estados = piezas.filter((p) => p.cocheId === coche.id).map((p) => conEstado(p, coche).estado);
        return {
          ...coche,
          avisos: {
            vencidas: estados.filter((e) => e === 'vencido').length,
            proximas: estados.filter((e) => e === 'pronto').length,
          },
        };
      });
    });

    app.post('/coches', escribir, async (request, reply) => {
      const coche = await repo.crearCoche(cocheNuevoSchema.parse(request.body));
      return reply.code(201).send(coche);
    });

    app.get('/coches/:id', leer, async (request) => {
      const coche = encontrado(await repo.obtenerCoche(idDe(request)), 'El coche');
      const piezas = await repo.listarPiezas([coche.id]);
      return { ...coche, piezas: piezas.map((p) => conEstado(p, coche)) };
    });

    app.patch('/coches/:id', escribir, async (request) =>
      encontrado(await repo.editarCoche(idDe(request), cochePatchSchema.parse(request.body)), 'El coche'),
    );

    app.delete('/coches/:id', escribir, async (request, reply) => {
      encontrado(await repo.borrarCoche(idDe(request)), 'El coche');
      return reply.code(204).send();
    });

    // ── Piezas ──────────────────────────────────────────────
    app.post('/coches/:id/piezas', escribir, async (request, reply) => {
      const datos = piezaNuevaSchema.parse(request.body);
      return reply.code(201).send(encontrado(await repo.crearPieza(idDe(request), datos), 'El coche'));
    });

    app.get('/piezas/:id', leer, async (request) => {
      const pieza = encontrado(await repo.obtenerPieza(idDe(request)), 'La pieza');
      const coche = encontrado(await repo.obtenerCoche(pieza.cocheId), 'El coche');
      return { ...conEstado(pieza, coche), coche, cambios: await repo.listarCambios(pieza.id) };
    });

    app.patch('/piezas/:id', escribir, async (request) =>
      encontrado(await repo.editarPieza(idDe(request), piezaPatchSchema.parse(request.body)), 'La pieza'),
    );

    app.delete('/piezas/:id', escribir, async (request, reply) => {
      encontrado(await repo.borrarPieza(idDe(request)), 'La pieza');
      return reply.code(204).send();
    });

    // ── Cambios ─────────────────────────────────────────────
    app.post('/piezas/:id/cambios', escribir, async (request, reply) => {
      const datos = cambioSchema(hoy()).parse(request.body);
      return reply.code(201).send(encontrado(await repo.crearCambio(idDe(request), datos), 'La pieza'));
    });

    app.put('/cambios/:id', escribir, async (request) =>
      encontrado(await repo.editarCambio(idDe(request), cambioSchema(hoy()).parse(request.body)), 'El registro'),
    );

    app.delete('/cambios/:id', escribir, async (request, reply) => {
      encontrado(await repo.borrarCambio(idDe(request)), 'El registro');
      return reply.code(204).send();
    });
  };
}
