import type { FastifyInstance, FastifyRequest } from 'fastify';
import { hoyMadrid } from '../domain/fechas';
import { cambioEstadoSchema, filtroSchema, idSchema, importarSchema, paginaSchema, preguntaSchema } from '../domain/validacion';
import { HttpError } from '../errors';
import { crearServicioBanco } from '../servicios/banco';
import type { AppDeps } from './tests';

/** A question can carry an embedded image. */
const LIMITE_PREGUNTA = 1024 * 1024;
/** Same as client_max_body_size in frontend/nginx.conf and in nginx/calendario.conf. */
const LIMITE_IMPORTAR = 20 * 1024 * 1024;

export function adminRoutes({ repo, auth, reloj = () => new Date() }: AppDeps) {
  const banco = crearServicioBanco(repo, reloj);

  return async function (app: FastifyInstance) {
    app.addHook('preHandler', auth.administrar);

    const id = (r: FastifyRequest) => idSchema.parse((r.params as { id: string }).id);
    const datos = (r: FastifyRequest) => preguntaSchema(hoyMadrid(reloj())).parse(r.body);
    const forzar = (r: FastifyRequest) => (r.query as { forzar?: string }).forzar === '1';

    app.get('/resumen', () => banco.resumen());

    app.get('/preguntas', (r) => banco.listar(filtroSchema.parse(r.query), paginaSchema.parse(r.query).pagina));
    app.get('/preguntas/:id', (r) => banco.obtener(id(r)));
    app.post('/preguntas', { bodyLimit: LIMITE_PREGUNTA }, async (r, reply) => reply.code(201).send(await banco.crear(datos(r), forzar(r))));
    app.put('/preguntas/:id', { bodyLimit: LIMITE_PREGUNTA }, (r) => banco.editar(id(r), datos(r), forzar(r)));
    app.patch('/preguntas/:id/estado', (r) => {
      const { estado, nota } = cambioEstadoSchema.parse(r.body);
      return banco.cambiarEstado(id(r), estado, nota);
    });

    app.get('/reportes', () => repo.reportesAbiertos());
    app.post('/reportes/:id/resolver', async (r, reply) => {
      if (!(await repo.resolverReporte(id(r)))) throw new HttpError(404, 'NotFound', 'El aviso no existe o ya está resuelto');
      return reply.code(204).send();
    });

    app.get('/exportar', async (r, reply) => {
      const formato = (r.query as { formato?: string }).formato === 'csv' ? 'csv' : 'json';
      const contenido = await banco.exportar(formato, filtroSchema.parse(r.query));
      return reply
        .type(formato === 'csv' ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8')
        .header('Content-Disposition', `attachment; filename="radioaficionado-${hoyMadrid(reloj())}.${formato}"`)
        .send(contenido);
    });
    app.post('/importar/previa', { bodyLimit: LIMITE_IMPORTAR }, (r) => {
      const { formato, contenido } = importarSchema.parse(r.body);
      return banco.previsualizar(formato, contenido);
    });
    app.post('/importar', { bodyLimit: LIMITE_IMPORTAR }, (r) => {
      const { formato, contenido, incluirContradictorias } = importarSchema.parse(r.body);
      return banco.importar(formato, contenido, incluirContradictorias);
    });
  };
}
