import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { RadioaficionadoRepository } from '../db/repository';
import type { Rng } from '../domain/seleccion';
import { idSchema, nuevoTestSchema, paginaSchema, parteSchema, reporteSchema, respuestaSchema } from '../domain/validacion';
import { HttpError } from '../errors';
import { crearServicioTests } from '../servicios/tests';

export const API_PREFIX = '/radioaficionado/api';

export type Hook = (request: FastifyRequest, reply: FastifyReply) => Promise<void>;

export interface AppDeps {
  repo: RadioaficionadoRepository;
  auth: {
    /** admin, radioaficionado_admin, radioaficionado_invitado */
    usar: Hook;
    /** admin, radioaficionado_admin */
    administrar: Hook;
  };
  /** Server clock (tests). */
  reloj?: () => Date;
  /** Random numbers (tests). */
  rng?: Rng;
  logger?: boolean;
}

/** Tests and progress belong to the Keycloak `sub`: names and e-mails can change. */
function usuarioDe(request: FastifyRequest): string {
  const sub = request.user?.sub;
  if (typeof sub !== 'string' || !sub) throw new HttpError(401, 'Unauthorized', 'La sesión no identifica al usuario');
  return sub;
}

export function testsRoutes({ repo, auth, reloj, rng }: AppDeps) {
  const servicio = crearServicioTests({ repo, reloj, rng });

  return async function (app: FastifyInstance) {
    app.addHook('preHandler', auth.usar);

    const params = (r: FastifyRequest) => r.params as Record<string, string>;
    const id = (r: FastifyRequest) => idSchema.parse(params(r).id);

    app.get('/temas', () => servicio.temario());
    app.get('/progreso', (r) => servicio.progreso(usuarioDe(r)));

    app.post('/tests', async (r, reply) => reply.code(201).send(await servicio.crear(usuarioDe(r), nuevoTestSchema.parse(r.body))));
    app.get('/tests', (r) => servicio.historial(usuarioDe(r), paginaSchema.parse(r.query).pagina));
    app.get('/tests/activo', (r) => servicio.activos(usuarioDe(r)));
    app.get('/tests/:id', (r) => servicio.ver(usuarioDe(r), id(r)));
    app.put('/tests/:id/preguntas/:n', (r) =>
      servicio.responder(usuarioDe(r), id(r), idSchema.parse(params(r).n), respuestaSchema.parse(r.body).opcionId),
    );
    app.post('/tests/:id/partes/:parte/iniciar', (r) => servicio.iniciar(usuarioDe(r), id(r), parteSchema.parse(params(r).parte)));
    app.post('/tests/:id/partes/:parte/entregar', (r) => servicio.entregar(usuarioDe(r), id(r), parteSchema.parse(params(r).parte)));
    app.post('/tests/:id/terminar', (r) => servicio.terminar(usuarioDe(r), id(r)));

    // Says nothing about the question: it can be used in the middle of an exam.
    app.post('/preguntas/:id/reportes', async (r, reply) => {
      const creado = await repo.crearReporte({ preguntaId: id(r), usuario: usuarioDe(r), ...reporteSchema.parse(r.body) });
      if (!creado) throw new HttpError(404, 'NotFound', 'La pregunta no existe');
      return reply.code(201).send({ ok: true });
    });
  };
}
