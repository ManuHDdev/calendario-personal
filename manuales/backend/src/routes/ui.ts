import { randomUUID } from 'crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { isUuid, validateContent } from '../domain/content';
import { FONT_EXT, assertFont, assertImage, parseFamily, parseStyle, parseWeight } from '../domain/fileTypes';
import { MANUAL_KINDS, type FontRow, type ShareLink } from '../domain/types';
import { HttpError } from '../errors';
import { saveManualContent } from '../services/imageAdoption';
import { checklistState, requireItem, revealedClaims } from '../services/items';
import { createShareLink, shareUrl } from '../services/shareLinks';
import type { AppDeps } from './deps';
import { API_PREFIX } from './deps';
import { fontPath, imagePath, readSingleUpload, sendStored } from './files';

const titleSchema = z.string().trim().max(200);
const kindSchema = z.enum(MANUAL_KINDS);
const createSchema = z.object({ title: titleSchema.optional(), kind: kindSchema.optional() }).strict();
const setKindSchema = z.object({ kind: kindSchema }).strict();
const checkSchema = z.object({ checked: z.boolean() }).strict();
const updateSchema = z
  .object({
    title: titleSchema.optional(),
    content: z.unknown().optional(),
    /** The updated_at the client last saw; when sent, the save is rejected with 409 if it is stale. */
    baseUpdatedAt: z.string().datetime({ offset: true }).optional(),
  })
  .strict()
  .refine((b) => b.title !== undefined || b.content !== undefined, { message: 'Nothing to update' });
const shareSchema = z
  .object({ label: z.string().trim().max(100).optional(), allowCheck: z.boolean().optional() })
  .strict();
const shareUpdateSchema = z.object({ allowCheck: z.boolean() }).strict();

/** Route params that must be UUIDs: anything else is simply "not found". */
function uuidParam(params: unknown, key: string): string {
  const v = (params as Record<string, unknown>)[key];
  if (!isUuid(v)) throw new HttpError(404, 'NotFound', 'Not found');
  return v;
}

export const imageUiUrl = (id: string) => `${API_PREFIX}/ui/images/${id}`;

function presentLink(l: ShareLink) {
  return {
    id: l.id,
    label: l.label,
    createdAt: l.created_at,
    revokedAt: l.revoked_at,
    lastUsedAt: l.last_used_at,
    active: !l.revoked_at,
    allowCheck: l.allow_check,
  };
}

export function presentFont(f: FontRow) {
  return {
    id: f.id,
    family: f.family,
    weight: f.weight,
    style: f.style,
    format: f.format,
    size: f.size,
    createdAt: f.created_at,
    url: `${API_PREFIX}/fonts/${f.id}`,
  };
}

/** Keycloak-protected routes for the owner's UI, mounted under /manuales/api/ui. */
export function uiRoutes(deps: AppDeps) {
  const { repo, store, auth } = deps;

  /**
   * Validates the optional `originalImageId` multipart field of an upload: it must be an image of the SAME
   * manual. A crop of a crop points at the root original, so re-cropping always starts from the full image.
   * The original row never becomes publicly reachable through this link: the public route only serves ids
   * referenced by the current content.
   */
  async function resolveOriginal(manualId: string, raw: string | undefined): Promise<string | null> {
    if (raw === undefined || raw === '') return null;
    const original = isUuid(raw) ? await repo.getImage(raw) : null;
    if (!original || original.manual_id !== manualId) {
      throw new HttpError(400, 'InvalidOriginal', 'originalImageId must be an image of this manual');
    }
    return original.original_image_id ?? original.id;
  }

  return async function (app: FastifyInstance): Promise<void> {
    // ── Manuals ────────────────────────────────────────────────────────────
    app.get('/manuals', { onRequest: auth.read }, async () => repo.listManuals());

    app.post('/manuals', { onRequest: auth.write }, async (request, reply) => {
      const { title, kind } = createSchema.parse(request.body ?? {});
      const manual = await repo.createManual(title || 'Sin título', kind ?? 'manual');
      return reply.code(201).send(manual);
    });

    app.get('/manuals/:id', { onRequest: auth.read }, async (request) => {
      const manual = await repo.getManual(uuidParam(request.params, 'id'));
      if (!manual) throw new HttpError(404, 'NotFound', 'Manual not found');
      return manual;
    });

    app.put('/manuals/:id', { onRequest: auth.write }, async (request, reply) => {
      const id = uuidParam(request.params, 'id');
      const body = updateSchema.parse(request.body ?? {});
      const content = body.content === undefined ? undefined : validateContent(body.content);
      // Image nodes pasted from another manual are copied into this one (see services/imageAdoption.ts).
      const { result, imageIdMap } = await saveManualContent(repo, store, id, { title: body.title, content }, body.baseUpdatedAt);
      if (result.status === 'not_found') throw new HttpError(404, 'NotFound', 'Manual not found');
      if (result.status === 'conflict') {
        return reply.code(409).send({
          error: 'Conflict',
          message: 'The manual was modified since it was loaded',
          updated_at: result.updatedAt,
        });
      }
      const { manual } = result;
      // imageIdMap (old -> new) lets the editor point its live document at the copies.
      return { id: manual.id, title: manual.title, updated_at: manual.updated_at, imageIdMap };
    });

    // A setting, not an edit: does not bump updated_at, so it never races the editor's content saves.
    // Stored reservations/ticks are kept; they are simply not shown under another kind.
    app.put('/manuals/:id/kind', { onRequest: auth.write }, async (request) => {
      const id = uuidParam(request.params, 'id');
      const { kind } = setKindSchema.parse(request.body ?? {});
      if (!(await repo.setManualKind(id, kind))) throw new HttpError(404, 'NotFound', 'Manual not found');
      return { id, kind };
    });

    // ── Item state (owner). Gift reservations reach the owner ONLY through /revealed-claims. ──
    app.get('/manuals/:id/checks', { onRequest: auth.read }, async (request) => {
      const manual = await repo.getManual(uuidParam(request.params, 'id'));
      if (!manual) throw new HttpError(404, 'NotFound', 'Manual not found');
      return { checks: await checklistState(repo, manual) };
    });

    // Reservations at least CLAIM_REVEAL_AFTER_DAYS old, with the reserver's name (writers only). Younger ones
    // are excluded in SQL and leave no trace in the response (no count, no hint).
    app.get('/manuals/:id/revealed-claims', { onRequest: auth.write }, async (request, reply) => {
      const manual = await repo.getManual(uuidParam(request.params, 'id'));
      if (!manual) throw new HttpError(404, 'NotFound', 'Manual not found');
      reply.header('Cache-Control', 'no-store');
      return revealedClaims(repo, manual);
    });

    app.put('/manuals/:id/items/:itemId/check', { onRequest: auth.write }, async (request) => {
      const manual = await repo.getManual(uuidParam(request.params, 'id'));
      if (!manual || manual.kind !== 'checklist') throw new HttpError(404, 'NotFound', 'Item not found');
      const itemId = requireItem(manual, (request.params as { itemId: string }).itemId);
      const { checked } = checkSchema.parse(request.body ?? {});
      await repo.setItemChecked(manual.id, itemId, checked);
      return { checks: await checklistState(repo, manual) };
    });

    // Wipes every gift reservation of the manual without saying which (or how many) there were.
    app.delete('/manuals/:id/claims', { onRequest: auth.write }, async (request, reply) => {
      const id = uuidParam(request.params, 'id');
      if (!(await repo.getManual(id))) throw new HttpError(404, 'NotFound', 'Manual not found');
      await repo.clearClaims(id);
      return reply.code(204).send();
    });

    app.delete('/manuals/:id', { onRequest: auth.write }, async (request, reply) => {
      const id = uuidParam(request.params, 'id');
      if (!(await repo.deleteManual(id))) throw new HttpError(404, 'NotFound', 'Manual not found');
      // Rows are gone (ON DELETE CASCADE); now the files. A failure here only leaves orphans on disk.
      await store.removeDir(`images/${id}`).catch((err) => request.log.warn({ err }, 'could not remove images'));
      return reply.code(204).send();
    });

    // ── Images ─────────────────────────────────────────────────────────────
    app.post('/manuals/:id/images', { onRequest: auth.write }, async (request, reply) => {
      const manualId = uuidParam(request.params, 'id');
      if (!(await repo.getManual(manualId))) throw new HttpError(404, 'NotFound', 'Manual not found');
      const upload = await readSingleUpload(request);
      const type = assertImage(upload.data);
      const originalImageId = await resolveOriginal(manualId, upload.fields.originalImageId);
      const id = randomUUID();
      const filename = `${id}.${type.ext}`;
      await store.write(imagePath(manualId, filename), upload.data);
      try {
        await repo.addImage({ id, manualId, filename, mime: type.mime, size: upload.data.length, originalImageId });
      } catch (err) {
        // Includes the manual being deleted mid-upload (the repo maps that FK violation to a 404): the file
        // just written would otherwise be an orphan, since the manual's image dir is already gone.
        await store.remove(imagePath(manualId, filename)).catch(() => undefined);
        throw err;
      }
      return reply
        .code(201)
        .send({ id, url: imageUiUrl(id), mime: type.mime, size: upload.data.length, originalImageId });
    });

    // Where to re-crop an image from: its original when it is a crop, itself otherwise.
    app.get('/images/:id/info', { onRequest: auth.write }, async (request) => {
      const img = await repo.getImage(uuidParam(request.params, 'id'));
      if (!img) throw new HttpError(404, 'NotFound', 'Image not found');
      return { id: img.id, mime: img.mime, size: img.size, originalImageId: img.original_image_id };
    });

    app.get('/images/:id', { onRequest: auth.readMedia }, async (request, reply) => {
      const img = await repo.getImage(uuidParam(request.params, 'id'));
      if (!img) throw new HttpError(404, 'NotFound', 'Image not found');
      // Image ids are immutable (a new upload gets a new id), so the bytes never change.
      return sendStored(reply, store, imagePath(img.manual_id, img.filename), img.mime, 'private, max-age=86400');
    });

    // ── Share links (management is write-only) ─────────────────────────────
    app.get('/manuals/:id/share-links', { onRequest: auth.write }, async (request) => {
      const id = uuidParam(request.params, 'id');
      if (!(await repo.getManual(id))) throw new HttpError(404, 'NotFound', 'Manual not found');
      return (await repo.listShareLinks(id)).map(presentLink);
    });

    app.post('/manuals/:id/share-links', { onRequest: auth.write }, async (request, reply) => {
      const id = uuidParam(request.params, 'id');
      const { label, allowCheck } = shareSchema.parse(request.body ?? {});
      const { link, token } = await createShareLink(repo, id, label ?? '', allowCheck ?? false);
      // The raw token is returned exactly once; the server keeps only its hash.
      return reply.code(201).send({ ...presentLink(link), token, url: shareUrl(token) });
    });

    app.patch('/share-links/:id', { onRequest: auth.write }, async (request) => {
      const { allowCheck } = shareUpdateSchema.parse(request.body ?? {});
      const link = await repo.setShareLinkAllowCheck(uuidParam(request.params, 'id'), allowCheck);
      if (!link) throw new HttpError(404, 'NotFound', 'Link not found');
      return presentLink(link);
    });

    app.delete('/share-links/:id', { onRequest: auth.write }, async (request, reply) => {
      const link = await repo.revokeShareLink(uuidParam(request.params, 'id'));
      if (!link) throw new HttpError(404, 'NotFound', 'Link not found');
      return reply.code(204).send();
    });

    // ── Fonts ──────────────────────────────────────────────────────────────
    app.get('/fonts', { onRequest: auth.read }, async () => (await repo.listFonts()).map(presentFont));

    app.post('/fonts', { onRequest: auth.write }, async (request, reply) => {
      const upload = await readSingleUpload(request);
      const format = assertFont(upload.data, upload.filename);
      const family = parseFamily(upload.fields.family, upload.filename);
      const weight = parseWeight(upload.fields.weight);
      const style = parseStyle(upload.fields.style);
      const id = randomUUID();
      const filename = `${id}.${FONT_EXT[format]}`;
      await store.write(fontPath(filename), upload.data);
      try {
        const font = await repo.addFont({ id, family, weight, style, format, filename, size: upload.data.length });
        return reply.code(201).send(presentFont(font));
      } catch (err) {
        await store.remove(fontPath(filename)).catch(() => undefined);
        throw err;
      }
    });

    app.delete('/fonts/:id', { onRequest: auth.write }, async (request, reply) => {
      const font = await repo.deleteFont(uuidParam(request.params, 'id'));
      if (!font) throw new HttpError(404, 'NotFound', 'Font not found');
      await store.remove(fontPath(font.filename)).catch((err) => request.log.warn({ err }, 'could not remove font'));
      return reply.code(204).send();
    });
  };
}
