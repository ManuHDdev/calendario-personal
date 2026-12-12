import type { Pool } from 'pg';
import { EMPTY_DOC } from '../domain/content';
import type { DocNode, FontRow, ImageRow, Manual, ManualKind, ManualSummary, ShareLink } from '../domain/types';
import { HttpError } from '../errors';

export interface NewImage {
  id: string;
  manualId: string;
  filename: string;
  mime: string;
  size: number;
  /** Set when this upload is a crop of another image of the same manual. */
  originalImageId?: string | null;
}

export interface NewFont {
  id: string;
  family: string;
  weight: number;
  style: FontRow['style'];
  format: FontRow['format'];
  filename: string;
  size: number;
}

export type UpdateManualResult =
  | { status: 'ok'; manual: Manual }
  | { status: 'not_found' }
  /** `baseUpdatedAt` did not match: someone saved in between. Carries the stored updated_at. */
  | { status: 'conflict'; updatedAt: string };

export type ReleaseClaimResult = 'released' | 'not_found' | 'forbidden';

/** A gift reservation as link holders may learn about it: the item and the link it was made through. */
export interface ClaimRef {
  itemId: string;
  /** null for reservations made before links were recorded. */
  shareLinkId: string | null;
}

/** What a request releasing a reservation can prove: the browser's secret and/or the link it comes through. */
export interface ReleaseProof {
  secretHash: string | null;
  shareLinkId: string;
}

/** A gift reservation old enough to be shown to the owner. */
export interface RevealedClaimRow {
  itemId: string;
  /** null: no name given, or a reservation made before names were asked. */
  name: string | null;
  /** Label of the share link it was made through; null when unknown or the label is empty. */
  linkLabel: string | null;
  linkRevoked: boolean;
  reservedAt: string;
}

/** Persistence port. `PgManualRepository` in production, an in-memory fake in tests. */
export interface ManualRepository {
  listManuals(): Promise<ManualSummary[]>;
  getManual(id: string): Promise<Manual | null>;
  createManual(title: string, kind?: ManualKind): Promise<Manual>;
  /** Changes the kind without touching updated_at (it is a setting, not an edit that races content saves). */
  setManualKind(id: string, kind: ManualKind): Promise<boolean>;
  /**
   * Optimistic concurrency: with `baseUpdatedAt` the write only applies if the stored updated_at still equals
   * it (compared at millisecond precision, the precision the API exposes). Without it, it always applies.
   * `newImages` (copies of images adopted from other manuals, see services/imageAdoption.ts) are inserted in
   * the same transaction, and only when the update itself applies: a conflict or a failure inserts none.
   */
  updateManual(
    id: string,
    patch: { title?: string; content?: DocNode },
    baseUpdatedAt?: string,
    newImages?: NewImage[],
  ): Promise<UpdateManualResult>;
  deleteManual(id: string): Promise<boolean>;

  /** Throws a 404 HttpError when the manual no longer exists (deleted while the upload was in progress). */
  addImage(img: NewImage): Promise<ImageRow>;
  getImage(id: string): Promise<ImageRow | null>;
  /** Rows for the ids that exist (any manual); unknown ids are simply absent. */
  getImages(ids: string[]): Promise<ImageRow[]>;

  createShareLink(input: { manualId: string; tokenHash: string; label: string; allowCheck?: boolean }): Promise<ShareLink>;
  /** Returns null when the link does not exist. */
  setShareLinkAllowCheck(id: string, allowCheck: boolean): Promise<ShareLink | null>;
  listShareLinks(manualId: string): Promise<ShareLink[]>;
  findShareLinkByHash(tokenHash: string): Promise<ShareLink | null>;
  /** Sets revoked_at once. Returns the link (already revoked or not) or null when it does not exist. */
  revokeShareLink(id: string): Promise<ShareLink | null>;
  touchShareLink(id: string): Promise<void>;

  /** Gift reservations of any age, with their link. Public API only: never reachable from an owner route. */
  listClaims(manualId: string): Promise<ClaimRef[]>;
  /**
   * Reservations made at least `afterDays` days ago, by the database clock. Younger ones are filtered in the
   * query itself, so they never reach the caller. The only claim data an owner route may read.
   */
  listRevealedClaims(manualId: string, afterDays: number): Promise<RevealedClaimRow[]>;
  /** Atomic: false when the item is already reserved. Throws 404 when the manual is gone. */
  claimItem(input: { manualId: string; itemId: string; secretHash: string; claimerName: string | null; shareLinkId: string }): Promise<boolean>;
  /**
   * Releases when the secret hash matches OR the request comes through the link the claim was made with
   * (a claim with no recorded link can only be released with its secret).
   */
  releaseClaim(manualId: string, itemId: string, proof: ReleaseProof): Promise<ReleaseClaimResult>;
  clearClaims(manualId: string): Promise<void>;

  listCheckedItemIds(manualId: string): Promise<string[]>;
  /** Idempotent. Throws 404 when the manual is gone. */
  setItemChecked(manualId: string, itemId: string, checked: boolean): Promise<void>;

  listFonts(): Promise<FontRow[]>;
  getFont(id: string): Promise<FontRow | null>;
  /** Throws a 409 HttpError when (family, weight, style) already exists. */
  addFont(font: NewFont): Promise<FontRow>;
  deleteFont(id: string): Promise<FontRow | null>;
}

const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));
const isoOrNull = (v: unknown): string | null => (v == null ? null : iso(v));

function toSummary(r: Record<string, unknown>): ManualSummary {
  return { id: String(r.id), title: String(r.title), kind: (r.kind as ManualKind) ?? 'manual', created_at: iso(r.created_at), updated_at: iso(r.updated_at) };
}
function toManual(r: Record<string, unknown>): Manual {
  return { ...toSummary(r), content: (r.content as DocNode) ?? EMPTY_DOC };
}
function toImage(r: Record<string, unknown>): ImageRow {
  return {
    id: String(r.id),
    manual_id: String(r.manual_id),
    filename: String(r.filename),
    mime: String(r.mime),
    size: Number(r.size),
    created_at: iso(r.created_at),
    original_image_id: r.original_image_id == null ? null : String(r.original_image_id),
  };
}
function toLink(r: Record<string, unknown>): ShareLink {
  return {
    id: String(r.id),
    manual_id: String(r.manual_id),
    token_hash: String(r.token_hash),
    label: String(r.label),
    created_at: iso(r.created_at),
    revoked_at: isoOrNull(r.revoked_at),
    last_used_at: isoOrNull(r.last_used_at),
    allow_check: r.allow_check === true,
  };
}
function toFont(r: Record<string, unknown>): FontRow {
  return {
    id: String(r.id),
    family: String(r.family),
    weight: Number(r.weight),
    style: r.style as FontRow['style'],
    format: r.format as FontRow['format'],
    filename: String(r.filename),
    size: Number(r.size),
    created_at: iso(r.created_at),
  };
}

export class PgManualRepository implements ManualRepository {
  constructor(private readonly pool: Pool) {}

  async listManuals() {
    const { rows } = await this.pool.query(
      'SELECT id, title, kind, created_at, updated_at FROM manual ORDER BY updated_at DESC',
    );
    return rows.map(toSummary);
  }

  async getManual(id: string) {
    const { rows } = await this.pool.query('SELECT * FROM manual WHERE id = $1', [id]);
    return rows[0] ? toManual(rows[0]) : null;
  }

  async createManual(title: string, kind: ManualKind = 'manual') {
    const { rows } = await this.pool.query(
      'INSERT INTO manual (title, content, kind) VALUES ($1, $2, $3) RETURNING *',
      [title, JSON.stringify(EMPTY_DOC), kind],
    );
    return toManual(rows[0]);
  }

  async setManualKind(id: string, kind: ManualKind) {
    const r = await this.pool.query('UPDATE manual SET kind = $2 WHERE id = $1', [id, kind]);
    return (r.rowCount ?? 0) > 0;
  }

  async updateManual(
    id: string,
    patch: { title?: string; content?: DocNode },
    baseUpdatedAt?: string,
    newImages: NewImage[] = [],
  ): Promise<UpdateManualResult> {
    if (newImages.length === 0) return this.applyUpdate(this.pool, id, patch, baseUpdatedAt);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await this.applyUpdate(client, id, patch, baseUpdatedAt);
      if (result.status !== 'ok') {
        await client.query('ROLLBACK');
        return result;
      }
      for (const img of newImages) {
        await client.query(
          `INSERT INTO manual_image (id, manual_id, filename, mime, size, original_image_id)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [img.id, img.manualId, img.filename, img.mime, img.size, img.originalImageId ?? null],
        );
      }
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  private async applyUpdate(
    db: Pick<Pool, 'query'>,
    id: string,
    patch: { title?: string; content?: DocNode },
    baseUpdatedAt?: string,
  ): Promise<UpdateManualResult> {
    // The check and the write are one statement, so two concurrent saves from the same base cannot both win.
    // updated_at is microsecond-precise in Postgres but reaches the client truncated to milliseconds.
    const { rows } = await db.query(
      `UPDATE manual SET
         title = COALESCE($2, title),
         content = COALESCE($3::jsonb, content),
         updated_at = NOW()
       WHERE id = $1
         AND ($4::timestamptz IS NULL
              OR date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', $4::timestamptz))
       RETURNING *`,
      [id, patch.title ?? null, patch.content ? JSON.stringify(patch.content) : null, baseUpdatedAt ?? null],
    );
    if (rows[0]) return { status: 'ok', manual: toManual(rows[0]) };
    const current = await db.query('SELECT updated_at FROM manual WHERE id = $1', [id]);
    return current.rows[0] ? { status: 'conflict', updatedAt: iso(current.rows[0].updated_at) } : { status: 'not_found' };
  }

  async deleteManual(id: string) {
    const r = await this.pool.query('DELETE FROM manual WHERE id = $1', [id]);
    return (r.rowCount ?? 0) > 0;
  }

  async addImage(img: NewImage) {
    try {
      const { rows } = await this.pool.query(
        `INSERT INTO manual_image (id, manual_id, filename, mime, size, original_image_id)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [img.id, img.manualId, img.filename, img.mime, img.size, img.originalImageId ?? null],
      );
      return toImage(rows[0]);
    } catch (err) {
      // foreign_key_violation: the manual was deleted between the route's existence check and this insert.
      if ((err as { code?: string }).code === '23503') throw new HttpError(404, 'NotFound', 'Manual not found');
      throw err;
    }
  }

  async getImage(id: string) {
    const { rows } = await this.pool.query('SELECT * FROM manual_image WHERE id = $1', [id]);
    return rows[0] ? toImage(rows[0]) : null;
  }

  async getImages(ids: string[]) {
    if (ids.length === 0) return [];
    const { rows } = await this.pool.query('SELECT * FROM manual_image WHERE id = ANY($1::uuid[])', [ids]);
    return rows.map(toImage);
  }

  async createShareLink(input: { manualId: string; tokenHash: string; label: string; allowCheck?: boolean }) {
    const { rows } = await this.pool.query(
      'INSERT INTO share_link (manual_id, token_hash, label, allow_check) VALUES ($1, $2, $3, $4) RETURNING *',
      [input.manualId, input.tokenHash, input.label, input.allowCheck ?? false],
    );
    return toLink(rows[0]);
  }

  async setShareLinkAllowCheck(id: string, allowCheck: boolean) {
    const { rows } = await this.pool.query('UPDATE share_link SET allow_check = $2 WHERE id = $1 RETURNING *', [
      id,
      allowCheck,
    ]);
    return rows[0] ? toLink(rows[0]) : null;
  }

  async listShareLinks(manualId: string) {
    const { rows } = await this.pool.query(
      'SELECT * FROM share_link WHERE manual_id = $1 ORDER BY created_at DESC',
      [manualId],
    );
    return rows.map(toLink);
  }

  async findShareLinkByHash(tokenHash: string) {
    const { rows } = await this.pool.query('SELECT * FROM share_link WHERE token_hash = $1', [tokenHash]);
    return rows[0] ? toLink(rows[0]) : null;
  }

  async revokeShareLink(id: string) {
    const { rows } = await this.pool.query(
      'UPDATE share_link SET revoked_at = COALESCE(revoked_at, NOW()) WHERE id = $1 RETURNING *',
      [id],
    );
    return rows[0] ? toLink(rows[0]) : null;
  }

  async touchShareLink(id: string) {
    await this.pool.query('UPDATE share_link SET last_used_at = NOW() WHERE id = $1', [id]);
  }

  async listClaims(manualId: string) {
    const { rows } = await this.pool.query('SELECT item_id, share_link_id FROM item_claim WHERE manual_id = $1', [manualId]);
    return rows.map((r) => ({ itemId: String(r.item_id), shareLinkId: r.share_link_id == null ? null : String(r.share_link_id) }));
  }

  async listRevealedClaims(manualId: string, afterDays: number) {
    const { rows } = await this.pool.query(
      `SELECT c.item_id, c.claimer_name, c.created_at, l.label, l.revoked_at
       FROM item_claim c LEFT JOIN share_link l ON l.id = c.share_link_id AND l.manual_id = c.manual_id
       WHERE c.manual_id = $1 AND c.created_at <= NOW() - make_interval(days => $2::int)
       ORDER BY c.created_at, c.item_id`,
      [manualId, afterDays],
    );
    return rows.map((r) => ({
      itemId: String(r.item_id),
      name: r.claimer_name == null ? null : String(r.claimer_name),
      linkLabel: r.label ? String(r.label) : null,
      linkRevoked: r.revoked_at != null,
      reservedAt: iso(r.created_at),
    }));
  }

  async claimItem(input: { manualId: string; itemId: string; secretHash: string; claimerName: string | null; shareLinkId: string }) {
    try {
      // One statement: of two concurrent claims exactly one inserts, the other hits the primary key.
      const { rows } = await this.pool.query(
        `INSERT INTO item_claim (manual_id, item_id, claim_secret_hash, claimer_name, share_link_id)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (manual_id, item_id) DO NOTHING RETURNING item_id`,
        [input.manualId, input.itemId, input.secretHash, input.claimerName, input.shareLinkId],
      );
      return rows.length > 0;
    } catch (err) {
      if ((err as { code?: string }).code === '23503') throw new HttpError(404, 'NotFound', 'Not found');
      throw err;
    }
  }

  async releaseClaim(manualId: string, itemId: string, proof: ReleaseProof): Promise<ReleaseClaimResult> {
    // NULL = NULL is never true, so a missing secret or a legacy claim without a link never matches by accident.
    const r = await this.pool.query(
      `DELETE FROM item_claim WHERE manual_id = $1 AND item_id = $2
         AND (claim_secret_hash = $3 OR share_link_id = $4)`,
      [manualId, itemId, proof.secretHash, proof.shareLinkId],
    );
    if ((r.rowCount ?? 0) > 0) return 'released';
    const { rows } = await this.pool.query('SELECT 1 FROM item_claim WHERE manual_id = $1 AND item_id = $2', [
      manualId,
      itemId,
    ]);
    return rows.length > 0 ? 'forbidden' : 'not_found';
  }

  async clearClaims(manualId: string) {
    await this.pool.query('DELETE FROM item_claim WHERE manual_id = $1', [manualId]);
  }

  async listCheckedItemIds(manualId: string) {
    const { rows } = await this.pool.query('SELECT item_id FROM item_check WHERE manual_id = $1', [manualId]);
    return rows.map((r) => String(r.item_id));
  }

  async setItemChecked(manualId: string, itemId: string, checked: boolean) {
    if (!checked) {
      await this.pool.query('DELETE FROM item_check WHERE manual_id = $1 AND item_id = $2', [manualId, itemId]);
      return;
    }
    try {
      await this.pool.query(
        'INSERT INTO item_check (manual_id, item_id) VALUES ($1, $2) ON CONFLICT (manual_id, item_id) DO NOTHING',
        [manualId, itemId],
      );
    } catch (err) {
      if ((err as { code?: string }).code === '23503') throw new HttpError(404, 'NotFound', 'Not found');
      throw err;
    }
  }

  async listFonts() {
    const { rows } = await this.pool.query('SELECT * FROM font ORDER BY family, weight, style');
    return rows.map(toFont);
  }

  async getFont(id: string) {
    const { rows } = await this.pool.query('SELECT * FROM font WHERE id = $1', [id]);
    return rows[0] ? toFont(rows[0]) : null;
  }

  async addFont(f: NewFont) {
    try {
      const { rows } = await this.pool.query(
        `INSERT INTO font (id, family, weight, style, format, filename, size)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [f.id, f.family, f.weight, f.style, f.format, f.filename, f.size],
      );
      return toFont(rows[0]);
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        throw new HttpError(409, 'FontExists', 'A font with that name, weight and style already exists');
      }
      throw err;
    }
  }

  async deleteFont(id: string) {
    const { rows } = await this.pool.query('DELETE FROM font WHERE id = $1 RETURNING *', [id]);
    return rows[0] ? toFont(rows[0]) : null;
  }
}
