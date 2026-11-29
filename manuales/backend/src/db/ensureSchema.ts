import { pool } from './pool';

// Idempotent startup schema. `infra/init.sql` only runs when the Postgres volume
// is created from scratch and the monorepo has no migrations, so the same
// statements run here on every start. Keep this identical to infra/init.sql
// (the "schema" test in domain/domain.test.ts compares them).
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS manual (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title      TEXT NOT NULL DEFAULT '',
  content    JSONB NOT NULL DEFAULT '{"type":"doc","content":[]}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS manual_image (
  id         UUID PRIMARY KEY,
  manual_id  UUID NOT NULL REFERENCES manual(id) ON DELETE CASCADE,
  filename   TEXT NOT NULL,
  mime       TEXT NOT NULL,
  size       BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_manual_image_manual ON manual_image (manual_id);

-- Non-destructive crop: a cropped image points at the upload it was cut from, so it can be re-cropped from
-- the original later. No FK on purpose: ADD COLUMN IF NOT EXISTS with an inline REFERENCES re-adds the
-- constraint on some Postgres versions even when the column exists; both rows share manual_id (checked by
-- the upload route) and go away together through the manual's ON DELETE CASCADE.
ALTER TABLE manual_image ADD COLUMN IF NOT EXISTS original_image_id UUID;

CREATE TABLE IF NOT EXISTS share_link (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  manual_id    UUID NOT NULL REFERENCES manual(id) ON DELETE CASCADE,
  token_hash   CHAR(64) NOT NULL UNIQUE,
  label        TEXT NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at   TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_share_link_manual ON share_link (manual_id);

CREATE TABLE IF NOT EXISTS font (
  id         UUID PRIMARY KEY,
  family     TEXT NOT NULL,
  weight     SMALLINT NOT NULL DEFAULT 400 CHECK (weight BETWEEN 100 AND 900),
  style      TEXT NOT NULL DEFAULT 'normal' CHECK (style IN ('normal', 'italic')),
  format     TEXT NOT NULL CHECK (format IN ('truetype', 'opentype', 'woff', 'woff2')),
  filename   TEXT NOT NULL,
  size       BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (family, weight, style)
);
`;

export async function ensureSchema(): Promise<void> {
  await pool.query(SCHEMA_SQL);
}
