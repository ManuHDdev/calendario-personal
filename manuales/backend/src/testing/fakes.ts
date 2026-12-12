import { randomUUID } from 'crypto';
import { Readable } from 'stream';
import type { ManualRepository, NewFont, NewImage, ReleaseClaimResult, ReleaseProof, RevealedClaimRow, UpdateManualResult } from '../db/repository';
import { EMPTY_DOC } from '../domain/content';
import type { DocNode, FontRow, ImageRow, Manual, ManualKind, ShareLink } from '../domain/types';
import { HttpError } from '../errors';
import type { FileStore } from '../services/fileStore';

export interface FakeClaim {
  hash: string;
  /** null = no name given, or a legacy claim made before names were asked. */
  name: string | null;
  /** null = legacy claim made before links were recorded. Revoking the link keeps it (like the DB). */
  shareLinkId: string | null;
  createdAt: number;
}

/** In-memory ManualRepository with the same semantics as the Pg one (cascade, revoke once, unique fonts). */
export class FakeRepo implements ManualRepository {
  manuals = new Map<string, Manual>();
  images = new Map<string, ImageRow>();
  links = new Map<string, ShareLink>();
  fonts = new Map<string, FontRow>();
  /**
   * `${manualId}:${itemId}` -> claim. `createdAt` is real epoch ms (like the DB's NOW()); tests backdate it to
   * simulate an old reservation.
   */
  claims = new Map<string, FakeClaim>();
  /** `${manualId}:${itemId}` */
  checks = new Set<string>();
  private tick = 0;

  private now(): string {
    return new Date(Date.UTC(2026, 0, 1) + ++this.tick * 1000).toISOString();
  }

  async listManuals() {
    return [...this.manuals.values()]
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .map(({ id, title, kind, created_at, updated_at }) => ({ id, title, kind, created_at, updated_at }));
  }
  async getManual(id: string) {
    return this.manuals.get(id) ?? null;
  }
  async createManual(title: string, kind: ManualKind = 'manual') {
    const t = this.now();
    const m: Manual = { id: randomUUID(), title, kind, content: EMPTY_DOC, created_at: t, updated_at: t };
    this.manuals.set(m.id, m);
    return m;
  }
  async setManualKind(id: string, kind: ManualKind) {
    const m = this.manuals.get(id);
    if (!m) return false;
    this.manuals.set(id, { ...m, kind });
    return true;
  }
  /** Test hook: makes the next image insert of an updateManual throw (the whole update must roll back). */
  failNextImageInsert = false;

  async updateManual(
    id: string,
    patch: { title?: string; content?: DocNode },
    baseUpdatedAt?: string,
    newImages: NewImage[] = [],
  ): Promise<UpdateManualResult> {
    const m = this.manuals.get(id);
    if (!m) return { status: 'not_found' };
    if (baseUpdatedAt !== undefined && Date.parse(baseUpdatedAt) !== Date.parse(m.updated_at)) {
      return { status: 'conflict', updatedAt: m.updated_at };
    }
    if (newImages.length > 0 && this.failNextImageInsert) {
      this.failNextImageInsert = false;
      throw new Error('image insert failed');
    }
    for (const img of newImages) {
      this.images.set(img.id, { id: img.id, manual_id: img.manualId, filename: img.filename, mime: img.mime, size: img.size, created_at: this.now(), original_image_id: img.originalImageId ?? null });
    }
    const next = { ...m, ...(patch.title !== undefined && { title: patch.title }), ...(patch.content && { content: patch.content }), updated_at: this.now() };
    this.manuals.set(id, next);
    return { status: 'ok', manual: next };
  }
  async deleteManual(id: string) {
    if (!this.manuals.delete(id)) return false;
    for (const [k, v] of this.images) if (v.manual_id === id) this.images.delete(k);
    for (const [k, v] of this.links) if (v.manual_id === id) this.links.delete(k);
    for (const k of [...this.claims.keys()]) if (k.startsWith(`${id}:`)) this.claims.delete(k);
    for (const k of [...this.checks]) if (k.startsWith(`${id}:`)) this.checks.delete(k);
    return true;
  }

  async addImage(img: NewImage) {
    if (!this.manuals.has(img.manualId)) throw new HttpError(404, 'NotFound', 'Manual not found');
    const row: ImageRow = { id: img.id, manual_id: img.manualId, filename: img.filename, mime: img.mime, size: img.size, created_at: this.now(), original_image_id: img.originalImageId ?? null };
    this.images.set(row.id, row);
    return row;
  }
  async getImage(id: string) {
    return this.images.get(id) ?? null;
  }
  async getImages(ids: string[]) {
    return ids.flatMap((id) => (this.images.has(id) ? [this.images.get(id)!] : []));
  }

  async createShareLink(input: { manualId: string; tokenHash: string; label: string; allowCheck?: boolean }) {
    const l: ShareLink = {
      id: randomUUID(),
      manual_id: input.manualId,
      token_hash: input.tokenHash,
      label: input.label,
      created_at: this.now(),
      revoked_at: null,
      last_used_at: null,
      allow_check: input.allowCheck ?? false,
    };
    this.links.set(l.id, l);
    return l;
  }
  async listShareLinks(manualId: string) {
    return [...this.links.values()].filter((l) => l.manual_id === manualId).reverse();
  }
  async findShareLinkByHash(hash: string) {
    return [...this.links.values()].find((l) => l.token_hash === hash) ?? null;
  }
  async revokeShareLink(id: string) {
    const l = this.links.get(id);
    if (!l) return null;
    if (!l.revoked_at) l.revoked_at = this.now();
    return l;
  }
  async touchShareLink(id: string) {
    const l = this.links.get(id);
    if (l) l.last_used_at = this.now();
  }

  async setShareLinkAllowCheck(id: string, allowCheck: boolean) {
    const l = this.links.get(id);
    if (!l) return null;
    l.allow_check = allowCheck;
    return l;
  }

  async listClaims(manualId: string) {
    return [...this.claims.entries()]
      .filter(([k]) => k.startsWith(`${manualId}:`))
      .map(([k, c]) => ({ itemId: k.slice(manualId.length + 1), shareLinkId: c.shareLinkId }));
  }
  async listRevealedClaims(manualId: string, afterDays: number): Promise<RevealedClaimRow[]> {
    const cutoff = Date.now() - afterDays * 86_400_000;
    return [...this.claims.entries()]
      .filter(([k, c]) => k.startsWith(`${manualId}:`) && c.createdAt <= cutoff)
      .sort(([, a], [, b]) => a.createdAt - b.createdAt)
      .map(([k, c]) => {
        const link = c.shareLinkId ? this.links.get(c.shareLinkId) : undefined;
        return {
          itemId: k.slice(manualId.length + 1),
          name: c.name,
          linkLabel: link?.manual_id === manualId && link.label ? link.label : null,
          linkRevoked: link?.manual_id === manualId && link.revoked_at !== null,
          reservedAt: new Date(c.createdAt).toISOString(),
        };
      });
  }
  async claimItem(input: { manualId: string; itemId: string; secretHash: string; claimerName: string | null; shareLinkId: string }) {
    if (!this.manuals.has(input.manualId)) throw new HttpError(404, 'NotFound', 'Not found');
    const key = `${input.manualId}:${input.itemId}`;
    if (this.claims.has(key)) return false;
    this.claims.set(key, { hash: input.secretHash, name: input.claimerName, shareLinkId: input.shareLinkId, createdAt: Date.now() });
    return true;
  }
  /** Test helper: moves a claim's creation time `ms` into the past. */
  backdateClaim(manualId: string, itemId: string, ms: number) {
    const c = this.claims.get(`${manualId}:${itemId}`);
    if (!c) throw new Error('no such claim');
    c.createdAt -= ms;
  }
  async releaseClaim(manualId: string, itemId: string, proof: ReleaseProof): Promise<ReleaseClaimResult> {
    const key = `${manualId}:${itemId}`;
    const stored = this.claims.get(key);
    if (stored === undefined) return 'not_found';
    const bySecret = proof.secretHash !== null && stored.hash === proof.secretHash;
    const byLink = stored.shareLinkId !== null && stored.shareLinkId === proof.shareLinkId;
    if (!bySecret && !byLink) return 'forbidden';
    this.claims.delete(key);
    return 'released';
  }
  async clearClaims(manualId: string) {
    for (const k of [...this.claims.keys()]) if (k.startsWith(`${manualId}:`)) this.claims.delete(k);
  }
  async listCheckedItemIds(manualId: string) {
    return [...this.checks].filter((k) => k.startsWith(`${manualId}:`)).map((k) => k.slice(manualId.length + 1));
  }
  async setItemChecked(manualId: string, itemId: string, checked: boolean) {
    if (!this.manuals.has(manualId)) throw new HttpError(404, 'NotFound', 'Not found');
    const key = `${manualId}:${itemId}`;
    if (checked) this.checks.add(key);
    else this.checks.delete(key);
  }

  async listFonts() {
    return [...this.fonts.values()];
  }
  async getFont(id: string) {
    return this.fonts.get(id) ?? null;
  }
  async addFont(f: NewFont) {
    if ([...this.fonts.values()].some((x) => x.family === f.family && x.weight === f.weight && x.style === f.style)) {
      throw new HttpError(409, 'FontExists', 'A font with that name, weight and style already exists');
    }
    const row: FontRow = { ...f, created_at: this.now() };
    this.fonts.set(row.id, row);
    return row;
  }
  async deleteFont(id: string) {
    const f = this.fonts.get(id) ?? null;
    this.fonts.delete(id);
    return f;
  }
}

export class FakeStore implements FileStore {
  files = new Map<string, Buffer>();
  /** Test hook: the copy number N (1-based) throws, to exercise cleanup of the copies made before it. */
  failCopyAt: number | null = null;
  private copies = 0;

  async write(relPath: string, data: Buffer) {
    if (this.files.has(relPath)) throw new Error('EEXIST');
    this.files.set(relPath, data);
  }
  async size(relPath: string) {
    return this.files.get(relPath)?.length ?? null;
  }
  open(relPath: string) {
    return Readable.from(this.files.get(relPath) ?? Buffer.alloc(0));
  }
  async copy(fromRelPath: string, toRelPath: string) {
    if (this.failCopyAt !== null && ++this.copies === this.failCopyAt) throw new Error('copy failed');
    const data = this.files.get(fromRelPath);
    if (!data) throw new Error('ENOENT');
    await this.write(toRelPath, Buffer.from(data));
  }
  async remove(relPath: string) {
    this.files.delete(relPath);
  }
  async removeDir(relDir: string) {
    for (const k of [...this.files.keys()]) if (k.startsWith(`${relDir}/`)) this.files.delete(k);
  }
}
