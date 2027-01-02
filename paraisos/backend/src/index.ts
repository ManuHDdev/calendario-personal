import Fastify from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import { spotsRoutes } from './routes/spots';
import { imagesRoutes } from './routes/images';
import { routeDistanceRoutes } from './routes/route';
import { usageRoutes } from './routes/usage';
import { seedLegacyImages } from './services/imageService';
import { ensureSchema } from './db/ensureSchema';

const isProd = process.env.NODE_ENV === 'production';
// trustProxy acotado a hops privados (loopback/link-local/unique-local, que
// cubre la red Docker): request.ip refleja al visitante real a través de los
// saltos de nginx, pero NO se fía de un X-Forwarded-For falsificado por un
// cliente externo (con `true` se tomaba el primer hop = atacante, saltándose el
// limitador por IP de /route-distance). Mismo valor que coches/manuales.
const app = Fastify({ logger: isProd, trustProxy: 'loopback, linklocal, uniquelocal' });

const MB = 1024 * 1024;

async function bootstrap() {
  const defaultOrigins = ['https://elbunkerdelingeniero.duckdns.org', 'http://localhost:5179'];
  const parsedOrigins = process.env.CORS_ORIGIN?.split(',').map((o) => o.trim()).filter(Boolean);
  const allowedOrigins = parsedOrigins && parsedOrigins.length > 0 ? parsedOrigins : defaultOrigins;

  await app.register(cors, {
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  });

  // Multipart (subida de imágenes) con límite 8 MB
  await app.register(multipart, {
    limits: {
      fileSize: 8 * MB,
    },
  });

  // Reconcilia una base de datos ya existente con init.sql antes de servir.
  await ensureSchema();

  await app.register(spotsRoutes, { prefix: '/paraisos/api' });
  await app.register(imagesRoutes, { prefix: '/paraisos/api' });
  await app.register(routeDistanceRoutes, { prefix: '/paraisos/api' });
  await app.register(usageRoutes, { prefix: '/paraisos/api' });

  app.get('/paraisos/api/health', async () => ({
    status: 'ok',
    timestamp: new Date().toISOString(),
  }));

  // Copia las imágenes legado al volumen persistente en el primer arranque
  seedLegacyImages();

  const port = Number(process.env.PORT) || 3007;
  await app.listen({ port, host: '0.0.0.0' });
  app.log.info(`Paraisos backend listening on port ${port}`);
}

bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});
