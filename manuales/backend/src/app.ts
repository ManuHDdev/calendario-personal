import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import Fastify, { FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { UPLOAD_MAX_BYTES } from './domain/fileTypes';
import { HttpError } from './errors';
import { registrarParserJsonToleranteAVacio } from './jsonBody';
import { redactUrl } from './logRedaction';
import type { AppDeps } from './routes/deps';
import { API_PREFIX } from './routes/deps';
import { fontRoutes, publicRoutes, type PublicRateLimits } from './routes/public';
import { uiRoutes } from './routes/ui';

export interface BuildOptions {
  corsOrigins?: string[];
  /** Overrides the /public rate limits (tests). */
  publicLimits?: PublicRateLimits;
}

/** Builds the Fastify app. Everything external (DB, disk, auth) comes in through `deps`. */
export async function buildApp(deps: AppDeps, options: BuildOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    // Never log headers; the request serializer drops the query string (image URLs carry ?token=<jwt>)
    // and redacts the share secret in /public/<token> paths.
    logger: deps.logger
      ? {
          level: 'info',
          serializers: {
            req: (req: { method: string; url: string }) => ({ method: req.method, url: redactUrl(req.url) }),
          },
        }
      : false,
    // Only private/loopback hops (the nginx containers) are trusted. proxy-addr walks X-Forwarded-For
    // right-to-left and stops at the first public address, so a client-supplied XFF cannot pick request.ip
    // (which keys the /public rate limiters).
    trustProxy: 'loopback, linklocal, uniquelocal',
    // Manual content is TipTap JSON (images are references, not inline data): 3 MB leaves room over the
    // 2 MB content limit enforced in domain/content.ts.
    bodyLimit: 3 * 1024 * 1024,
  });

  registrarParserJsonToleranteAVacio(app);

  await app.register(cors, {
    origin: options.corsOrigins ?? false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    // X-Claim-Secret: the public viewer releases a gift reservation with the secret in this header.
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Claim-Secret'],
    credentials: true,
  });

  await app.register(multipart, {
    limits: { fileSize: UPLOAD_MAX_BYTES + 1, files: 1, fields: 10, parts: 12 },
  });

  app.setErrorHandler((err, request, reply) => {
    if (err instanceof HttpError) {
      return reply.code(err.statusCode).send({ error: err.code, message: err.message });
    }
    if (err instanceof ZodError) {
      const message = err.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ');
      return reply.code(400).send({ error: 'ValidationError', message });
    }
    const code = (err as { code?: string }).code;
    if (code === 'FST_REQ_FILE_TOO_LARGE' || code === 'FST_FILES_LIMIT' || code === 'FST_PARTS_LIMIT') {
      return reply.code(413).send({ error: 'PayloadTooLarge', message: 'Upload exceeds the allowed limits (10 MB)' });
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status >= 400 && status < 500) {
      return reply.code(status).send({ error: 'BadRequest', message: err.message });
    }
    request.log.error({ err }, 'unhandled error');
    return reply.code(500).send({ error: 'InternalError', message: 'Internal server error' });
  });

  app.setNotFoundHandler((_req, reply) => {
    reply.code(404).send({ error: 'NotFound', message: 'Route not found' });
  });

  app.get(`${API_PREFIX}/health`, async () => ({ status: 'ok', timestamp: new Date().toISOString() }));

  await app.register(uiRoutes(deps), { prefix: `${API_PREFIX}/ui` });
  await app.register(publicRoutes(deps, options.publicLimits), { prefix: `${API_PREFIX}/public` });
  await app.register(fontRoutes(deps), { prefix: API_PREFIX });

  return app;
}
