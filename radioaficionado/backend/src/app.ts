import cors from '@fastify/cors';
import Fastify, { FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { HttpError } from './errors';
import { registrarParserJsonToleranteAVacio } from './jsonBody';
import { adminRoutes } from './routes/admin';
import { API_PREFIX, testsRoutes, type AppDeps } from './routes/tests';

/** Builds the Fastify app. Everything external (DB, auth, clock) comes in through `deps`. */
export async function buildApp(deps: AppDeps, corsOrigins: string[] = []): Promise<FastifyInstance> {
  const app = Fastify({
    logger: deps.logger ? { level: 'info' } : false,
    // Only private/loopback hops (the nginx containers) are trusted.
    trustProxy: 'loopback, linklocal, uniquelocal',
    bodyLimit: 64 * 1024,
  });

  registrarParserJsonToleranteAVacio(app);

  await app.register(cors, {
    origin: corsOrigins.length > 0 ? corsOrigins : false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  });

  // Tests are timed and personal: no cache may answer for the server.
  app.addHook('onSend', async (_req, reply) => {
    reply.header('Cache-Control', 'no-store');
  });

  app.setErrorHandler((err, request, reply) => {
    if (err instanceof HttpError) {
      return reply.code(err.statusCode).send({ ...err.detalle, error: err.code, message: err.message });
    }
    if (err instanceof ZodError) {
      const message = [...new Set(err.issues.map((i) => i.message))].join('. ');
      return reply.code(400).send({ error: 'ValidationError', message });
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status >= 400 && status < 500) {
      return reply.code(status).send({ error: 'BadRequest', message: err.message });
    }
    request.log.error({ err }, 'unhandled error');
    return reply.code(500).send({ error: 'InternalError', message: 'Error interno del servidor' });
  });

  app.setNotFoundHandler((_req, reply) => {
    reply.code(404).send({ error: 'NotFound', message: 'Ruta no encontrada' });
  });

  app.get(`${API_PREFIX}/health`, async () => ({ status: 'ok', timestamp: new Date().toISOString() }));
  await app.register(testsRoutes(deps), { prefix: API_PREFIX });
  await app.register(adminRoutes(deps), { prefix: `${API_PREFIX}/admin` });

  return app;
}
