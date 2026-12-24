import { buildApp } from './app';
import { ensureSchema } from './db/ensureSchema';
import { pool } from './db/pool';
import { PgCochesRepository } from './db/repository';
import { authMiddleware } from './middleware/auth';

// familia/invitado have no access to this subapp.
const READ_ROLES = ['admin', 'coches_admin', 'coches_invitado'];
const WRITE_ROLES = ['admin', 'coches_admin'];

async function bootstrap() {
  const defaultOrigins = ['https://elbunkerdelingeniero.duckdns.org', 'http://localhost:5197'];
  const parsed = process.env.CORS_ORIGIN?.split(',').map((o) => o.trim()).filter(Boolean);

  await ensureSchema();

  const app = await buildApp(
    {
      repo: new PgCochesRepository(pool),
      auth: { read: authMiddleware(READ_ROLES), write: authMiddleware(WRITE_ROLES) },
      logger: true,
    },
    parsed && parsed.length > 0 ? parsed : defaultOrigins,
  );

  const port = Number(process.env.PORT) || 3020;
  await app.listen({ port, host: '0.0.0.0' });

  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => {
      void app.close().then(async () => {
        await pool.end().catch(() => undefined);
        process.exit(0);
      });
    });
  }
}

bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});
