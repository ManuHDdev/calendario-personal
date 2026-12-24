import type { Pool } from 'pg';
import { pool } from './pool';

// Idempotent startup schema. `infra/init.sql` only runs when the Postgres volume is created from scratch and
// the monorepo has no migrations, so the same statements run here on every start. Keep this identical to
// infra/init.sql (db/ensureSchema.test.ts compares them).
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS coche (
  id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre     TEXT NOT NULL,
  matricula  TEXT NOT NULL,
  kilometros INTEGER CHECK (kilometros >= 0),
  notas      TEXT,
  activo     BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Unique among active cars, ignoring separators: "1234 BCD", "1234-BCD" and "1234BCD" are the same plate.
CREATE UNIQUE INDEX IF NOT EXISTS uq_coche_matricula_activa
  ON coche (translate(matricula, ' -', '')) WHERE activo;

CREATE TABLE IF NOT EXISTS pieza (
  id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  coche_id        INTEGER NOT NULL REFERENCES coche(id),
  nombre          TEXT NOT NULL,
  categoria       TEXT NOT NULL CHECK (categoria IN ('motor', 'frenos', 'ruedas', 'otros')),
  intervalo_km    INTEGER CHECK (intervalo_km > 0),
  intervalo_meses INTEGER CHECK (intervalo_meses > 0),
  orden           INTEGER NOT NULL DEFAULT 0,
  activo          BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pieza_coche ON pieza (coche_id) WHERE activo;

CREATE TABLE IF NOT EXISTS cambio (
  id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  pieza_id   INTEGER NOT NULL REFERENCES pieza(id),
  fecha      DATE NOT NULL,
  kilometros INTEGER CHECK (kilometros >= 0),
  coste      NUMERIC(10, 2) CHECK (coste >= 0),
  taller     TEXT,
  notas      TEXT,
  activo     BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cambio_pieza ON cambio (pieza_id, fecha DESC, id DESC) WHERE activo;
`;

/** `db` defaults to the app pool; the real-Postgres integration test passes its own. */
export async function ensureSchema(db: Pick<Pool, 'query'> = pool): Promise<void> {
  await db.query(SCHEMA_SQL);
}
