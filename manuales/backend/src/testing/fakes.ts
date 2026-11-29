import { randomUUID } from 'crypto';
import { Readable } from 'stream';
import type { ManualRepository, NewFont, NewImage, UpdateManualResult } from '../db/repository';
import { EMPTY_DOC } from '../domain/content';
import type { DocNode, FontRow, ImageRow, Manual, ShareLink } from '../domain/types';
import { HttpError } from '../errors';
import type { FileStore } from '../services/fileStore';

/** In-memory ManualRepository with the same semantics as the Pg one (cascade, revoke once, unique fonts). */
export class FakeRepo implements ManualRepository {
  manuals = new Map<string, Manual>();
  images = new Map<string, ImageRow>();
  links = new Map<string, ShareLink>();
  fonts = new Map<string, FontRow>();
  private tick = 0;

  private now(): string {
    return new Date(Date.UTC(2026, 0, 1) + ++this.tick * 1000).toISOString();
  }

  async listManuals() {
    return [...this.manuals.values()]
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .map(({ id, title, created_at, updated_at }) => ({ id, title, created_at, updated_at }));
  }
  async getManual(id: string) {
    return this.manuals.get(id) ?? null;
  }
  async createManual(title: string) {
    const t = this.now();
    const m: Manual = { id: randomUUID(), title, content: EMPTY_DOC, created_at: t, updated_at: t };
    this.manuals.set(m.id, m);
    return m;
  }
  async updateManual(id: string, patch: { title?: string; content?: DocNode }, baseUpdatedAt?: string): Promise<UpdateManualResult> {
    const m = this.manuals.get(id);
    if (!m) return { status: 'not_found' };
    if (baseUpdatedAt !== undefined && Date.parse(baseUpdatedAt) !== Date.parse(m.updated_at)) {
      return { status: 'conflict', updatedAt: m.updated_at };
    }
    const next = { ...m, ...(patch.title !== undefined && { title: patch.title }), ...(patch.content && { content: patch.content }), updated_at: this.now() };
    this.manuals.set(id, next);
    return { status: 'ok', manual: next };
  }
  async deleteManual(id: string) {
    if (!this.manuals.delete(id)) return false;
    for (const [k, v] of this.images) if (v.manual_id === id) this.images.delete(k);
    for (const [k, v] of this.links) if (v.manual_id === id) this.links.delete(k);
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

  async createShareLink(input: { manualId: string; tokenHash: string; label: string }) {
    const l: ShareLink = {
      id: randomUUID(),
      manual_id: input.manualId,
      token_hash: input.tokenHash,
      label: input.label,
      created_at: this.now(),
      revoked_at: null,
      last_used_at: null,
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
  async remove(relPath: string) {
    this.files.delete(relPath);
  }
  async removeDir(relDir: string) {
    for (const k of [...this.files.keys()]) if (k.startsWith(`${relDir}/`)) this.files.delete(k);
  }
}
