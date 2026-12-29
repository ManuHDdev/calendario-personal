import { buildApp } from '../app';
import { ROLES_ADMIN, ROLES_USO } from '../roles';
import type { Hook } from '../routes/tests';
import { sembrar } from '../servicios/semilla';
import { bancoGenerado } from './fabrica';
import { FakeRepo } from './fakeRepo';

// `npm run dev:fake`: the real routes over the in-memory repository, WITHOUT Keycloak or PostgreSQL, to work on
// the UI. The bearer token is just the role name, which is also the user. Loopback only, and excluded from the
// build (tsconfig.json). It loads the seed; FAKE_BANCO=6 adds 6 made-up questions per topic.
const rol =
  (permitidos: string[]): Hook =>
  async (request, reply) => {
    const role = request.headers.authorization?.replace('Bearer ', '');
    if (!role) reply.code(401).send({ error: 'Unauthorized' });
    else if (!permitidos.includes(role)) reply.code(403).send({ error: 'Forbidden', message: 'Sin permiso' });
    else request.user = { sub: role };
  };

async function main() {
  const repo = new FakeRepo();
  await sembrar(repo);
  const extra = Number(process.env.FAKE_BANCO) || 0;
  if (extra > 0) await repo.crearPreguntas(bancoGenerado(extra));
  const app = await buildApp({ repo, auth: { usar: rol(ROLES_USO), administrar: rol(ROLES_ADMIN) }, logger: true });
  await app.listen({ port: Number(process.env.PORT) || 3021, host: '127.0.0.1' });
}

void main();
