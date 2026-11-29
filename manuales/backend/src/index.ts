import { buildApp } from './app';
import { ensureSchema } from './db/ensureSchema';
import { pool } from './db/pool';
import { PgManualRepository } from './db/repository';
import { authMiddleware } from './middleware/auth';
import { FsFileStore } from './services/fileStore';

// Manuals are private: familia/invitado have no access. Public viewing only happens through share links.
const READ_ROLES = ['admin', 'manuales_admin', 'manuales_invitado'];
const WRITE_ROLES = ['admin', 'manuales_admin'];

async function bootstrap() {
  const defaultOrigins = ['https://elbunkerdelingeniero.duckdns.org', 'http://localhost:5196'];
  const parsed = process.env.CORS_ORIGIN?.split(',').map((o) => o.trim()).filter(Boolean);
  const corsOrigins = parsed && parsed.length > 0 ? parsed : defaultOrigins;

  await ensureSchema();

  const store = new FsFileStore(process.env.DATA_DIR || '/data');
  const app = await buildApp(
    {
      repo: new PgManualRepository(pool),
      store,
      auth: {
        read: authMiddleware(READ_ROLES),
        readMedia: authMiddleware(READ_ROLES, { allowQueryToken: true }),
        write: authMiddleware(WRITE_ROLES),
      },
      logger: true,
    },
    { corsOrigins },
  );

  const port = Number(process.env.PORT) || 3019;
  await app.listen({ port, host: '0.0.0.0' });
  app.log.info(`manuales backend listening on ${port}, files in ${store.root}`);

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
