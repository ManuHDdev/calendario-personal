import { buildApp } from './app';
import { ensureSchema } from './db/ensureSchema';
import { pool } from './db/pool';
import { PgRadioaficionadoRepository } from './db/repository';
import { authMiddleware } from './middleware/auth';
import { ROLES_ADMIN, ROLES_USO } from './roles';
import { sembrar } from './servicios/semilla';
import { crearServicioTests } from './servicios/tests';

const BARRIDO_MS = 60_000;

async function bootstrap() {
  const defaultOrigins = ['https://elbunkerdelingeniero.duckdns.org', 'http://localhost:5198'];
  const parsed = process.env.CORS_ORIGIN?.split(',').map((o) => o.trim()).filter(Boolean);

  await ensureSchema();
  const repo = new PgRadioaficionadoRepository(pool);
  const nuevas = await sembrar(repo);

  const app = await buildApp(
    { repo, auth: { usar: authMiddleware(ROLES_USO), administrar: authMiddleware(ROLES_ADMIN) }, logger: true },
    parsed && parsed.length > 0 ? parsed : defaultOrigins,
  );
  app.log.info({ nuevas }, 'question bank seeded');

  const port = Number(process.env.PORT) || 3021;
  await app.listen({ port, host: '0.0.0.0' });

  // Every access already delivers what has expired; this covers users who do not come back.
  const tests = crearServicioTests({
    repo,
    onFalloBarrido: (err, testId) => app.log.error({ err, testId }, 'expired test could not be delivered'),
  });
  const barrido = setInterval(() => {
    tests.barrer().catch((err) => app.log.error({ err }, 'expiry sweep failed'));
  }, BARRIDO_MS);

  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => {
      clearInterval(barrido);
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
