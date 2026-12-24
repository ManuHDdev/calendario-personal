import { buildApp } from '../app';
import type { Hook } from '../routes/coches';
import { FakeRepo } from './fakeRepo';

// `npm run dev:fake`: the real routes over the in-memory repository, WITHOUT Keycloak or PostgreSQL, to work on
// the UI. The bearer token is just the role name. Loopback only, and excluded from the build (tsconfig.json).
const rol =
  (permitidos: string[]): Hook =>
  async (request, reply) => {
    const role = request.headers.authorization?.replace('Bearer ', '');
    if (!role) reply.code(401).send({ error: 'Unauthorized' });
    else if (!permitidos.includes(role)) reply.code(403).send({ error: 'Forbidden', message: 'Sin permiso' });
  };

async function main() {
  const app = await buildApp({
    repo: new FakeRepo(),
    auth: { read: rol(['admin', 'coches_admin', 'coches_invitado']), write: rol(['admin', 'coches_admin']) },
    logger: true,
  });
  await app.listen({ port: Number(process.env.PORT) || 3020, host: '127.0.0.1' });
}

void main();
