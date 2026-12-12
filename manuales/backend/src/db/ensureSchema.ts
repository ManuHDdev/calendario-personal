import type { Pool } from 'pg';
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

-- Manual kind: a plain manual, a gift list (item cards reserved by link holders, hidden from the owner) or a
-- checklist (item cards ticked off). Existing rows become 'manual' through the column default. The CHECK is
-- added separately and only once (named, looked up in pg_constraint): an inline constraint on ADD COLUMN IF
-- NOT EXISTS can be re-added on every start by some Postgres versions.
ALTER TABLE manual ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'manual';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'manual_kind_check' AND conrelid = 'manual'::regclass
  ) THEN
    ALTER TABLE manual ADD CONSTRAINT manual_kind_check CHECK (kind IN ('manual', 'gift_list', 'checklist'));
  END IF;
END
$$;

-- Per-link permission for checklists: link holders may tick items only when the owner allowed it.
ALTER TABLE share_link ADD COLUMN IF NOT EXISTS allow_check BOOLEAN NOT NULL DEFAULT FALSE;

-- Gift reservations, shared by every share link of the manual. Only the SHA-256 of the secret handed to the
-- browser that reserved is kept (so only that browser can release it). Hidden from the owner until they are
-- old enough (see claimer_name below). Claims of items later removed from the content are ignored (the API
-- filters by the current content).
CREATE TABLE IF NOT EXISTS item_claim (
  manual_id         UUID NOT NULL REFERENCES manual(id) ON DELETE CASCADE,
  item_id           UUID NOT NULL,
  claim_secret_hash TEXT NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (manual_id, item_id)
);

-- Optional name the reserver gave (trimmed, up to 60 chars, validated by the API). NULL when not given or for
-- reservations made before names were asked. Never returned by a public route: the owner sees it only for
-- reservations at least CLAIM_REVEAL_AFTER_DAYS (domain/claims.ts) old, filtered in SQL with the DB clock.
ALTER TABLE item_claim ADD COLUMN IF NOT EXISTS claimer_name TEXT;

-- The share link a reservation was made through: anyone using that same link may cancel it (the same person
-- on another device), and the owner sees the link's label once the reservation is revealed. NULL for
-- reservations made before this was recorded (those can only be cancelled with their secret). Revoking a link
-- keeps its reservations (links are never deleted, only revoked). The FK is added once, by name, like
-- manual_kind_check: an inline FK on ADD COLUMN IF NOT EXISTS can be re-added on every start.
ALTER TABLE item_claim ADD COLUMN IF NOT EXISTS share_link_id UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'item_claim_share_link_fk' AND conrelid = 'item_claim'::regclass
  ) THEN
    ALTER TABLE item_claim ADD CONSTRAINT item_claim_share_link_fk
      FOREIGN KEY (share_link_id) REFERENCES share_link(id) ON DELETE SET NULL;
  END IF;
END
$$;

-- Checklist ticks. Kept out of the TipTap content so ticking never conflicts with content saves.
CREATE TABLE IF NOT EXISTS item_check (
  manual_id  UUID NOT NULL REFERENCES manual(id) ON DELETE CASCADE,
  item_id    UUID NOT NULL,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (manual_id, item_id)
);
`;

/** `db` defaults to the app pool; the real-Postgres integration test passes its own. */
export async function ensureSchema(db: Pick<Pool, 'query'> = pool): Promise<void> {
  await db.query(SCHEMA_SQL);
}
