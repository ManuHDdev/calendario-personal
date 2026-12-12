import { randomUUID } from 'crypto';
import type { ManualRepository, NewImage, UpdateManualResult } from '../db/repository';
import { referencedImageIds, remapImageIds } from '../domain/content';
import type { DocNode, ImageRow } from '../domain/types';
import { imagePath } from '../routes/files';
import type { FileStore } from './fileStore';

/**
 * Images belong to one manual (manual_image.manual_id): the public route only serves a link's own images and
 * deleting a manual cascades to its images. Copy/paste between two open manuals, though, carries image nodes
 * that still point at the SOURCE manual's image. Those references are "adopted" whenever content is persisted:
 * the image is duplicated into the target manual (file under a new server-generated id + new row) and the
 * content is rewritten to the copy, so the manual never depends on another one.
 *
 * Crops: when the adopted image is a crop, its original is copied too and the copy points at that copied
 * original, so re-cropping keeps starting from the full upload and every row involved belongs to this manual
 * (the upload route requires originalImageId to be an image of the same manual). An original that is gone
 * (row or file) leaves the copy without one: re-cropping then simply starts from the copy itself.
 *
 * Ids that exist in no manual are left untouched (the save behaves as before), and so is an adopted image
 * whose file is missing on disk: there is nothing to copy, and failing the save for it would lose the edit.
 */
export interface AdoptionPlan {
  /** Content with the adopted references rewritten to the copies. */
  content: DocNode;
  /** Rows to insert together with the content update. */
  newImages: NewImage[];
  /** old id -> new id, only for ids referenced by the content. */
  idMap: Record<string, string>;
  /** Deletes the copied files: call it when the rows are not persisted (conflict, error). */
  discard(): Promise<void>;
}

const extOf = (filename: string) => filename.slice(filename.lastIndexOf('.') + 1);

/** Returns null when the content references no image of another manual (the common case: one query). */
export async function planImageAdoption(
  repo: ManualRepository,
  store: FileStore,
  manualId: string,
  content: DocNode,
): Promise<AdoptionPlan | null> {
  const referenced = [...referencedImageIds(content)];
  if (referenced.length === 0) return null;
  const foreign = (await repo.getImages(referenced)).filter((img) => img.manual_id !== manualId);
  if (foreign.length === 0) return null;

  const originalIds = [...new Set(foreign.map((f) => f.original_image_id).filter((id): id is string => !!id))];
  const originals = new Map<string, ImageRow>((await repo.getImages(originalIds)).map((o) => [o.id, o]));
  const sources = new Map<string, ImageRow>(foreign.map((f) => [f.id, f]));

  const copied: string[] = [];
  const discard = async () => {
    await Promise.all(copied.map((p) => store.remove(p).catch(() => undefined)));
  };
  const newIdOf = new Map<string, string>();
  const created = new Map<string, NewImage>();
  const copyOne = async (src: ImageRow) => {
    if (newIdOf.has(src.id)) return;
    const from = imagePath(src.manual_id, src.filename);
    if ((await store.size(from)) == null) return; // missing on disk: not adoptable
    const id = randomUUID();
    const filename = `${id}.${extOf(src.filename)}`;
    const to = imagePath(manualId, filename);
    await store.copy(from, to);
    copied.push(to);
    newIdOf.set(src.id, id);
    created.set(src.id, { id, manualId, filename, mime: src.mime, size: src.size, originalImageId: null });
  };
  try {
    for (const f of foreign) await copyOne(f);
    // Then the originals of the crops actually copied (never one whose crop could not be adopted).
    for (const f of foreign) {
      const orig = f.original_image_id ? originals.get(f.original_image_id) : undefined;
      if (newIdOf.has(f.id) && orig && orig.manual_id !== manualId) {
        sources.set(orig.id, orig);
        await copyOne(orig);
      }
    }
  } catch (err) {
    await discard();
    throw err;
  }

  for (const [srcId, img] of created) {
    const origId = sources.get(srcId)!.original_image_id;
    if (!origId) continue;
    const orig = originals.get(origId);
    if (orig?.manual_id === manualId) img.originalImageId = orig.id;
    else if (newIdOf.has(origId)) img.originalImageId = newIdOf.get(origId)!;
  }

  const idMap: Record<string, string> = {};
  for (const f of foreign) if (newIdOf.has(f.id)) idMap[f.id] = newIdOf.get(f.id)!;
  if (Object.keys(idMap).length === 0) {
    await discard();
    return null;
  }
  return {
    content: remapImageIds(content, new Map(Object.entries(idMap))),
    newImages: [...created.values()],
    idMap,
    discard,
  };
}

/**
 * updateManual with image adoption: the copied rows go in with the content, in one transaction, or not at
 * all; on a conflict, a missing manual or an error the copied files are removed again.
 */
export async function saveManualContent(
  repo: ManualRepository,
  store: FileStore,
  id: string,
  patch: { title?: string; content?: DocNode },
  baseUpdatedAt?: string,
): Promise<{ result: UpdateManualResult; imageIdMap: Record<string, string> }> {
  const plan = patch.content ? await planImageAdoption(repo, store, id, patch.content) : null;
  let result: UpdateManualResult;
  try {
    result = await repo.updateManual(
      id,
      { title: patch.title, content: plan?.content ?? patch.content },
      baseUpdatedAt,
      plan?.newImages,
    );
  } catch (err) {
    await plan?.discard();
    throw err;
  }
  if (result.status !== 'ok') {
    await plan?.discard();
    return { result, imageIdMap: {} };
  }
  return { result, imageIdMap: plan?.idMap ?? {} };
}

export interface RepairSummary {
  manuals: number;
  images: number;
}

/**
 * Startup repair for content saved before adoption existed: adopts every foreign image reference of every
 * manual. Idempotent (a repaired manual has no foreign reference left, so a second run changes nothing and
 * bumps no updated_at). Each manual is updated against the updated_at it was read with, so a save racing the
 * repair wins and that manual is simply retried on the next start (or adopted by that very save).
 */
export async function repairForeignImageReferences(
  repo: ManualRepository,
  store: FileStore,
  onError: (manualId: string, err: unknown) => void = () => undefined,
): Promise<RepairSummary> {
  const summary: RepairSummary = { manuals: 0, images: 0 };
  for (const { id } of await repo.listManuals()) {
    try {
      const manual = await repo.getManual(id);
      if (!manual) continue;
      const { result, imageIdMap } = await saveManualContentIfForeign(repo, store, manual.id, manual.content, manual.updated_at);
      if (result === 'ok') {
        summary.manuals++;
        summary.images += Object.keys(imageIdMap).length;
      }
    } catch (err) {
      onError(id, err);
    }
  }
  return summary;
}

/** Like saveManualContent, but writes nothing at all when there is nothing to adopt. */
async function saveManualContentIfForeign(
  repo: ManualRepository,
  store: FileStore,
  id: string,
  content: DocNode,
  baseUpdatedAt: string,
): Promise<{ result: 'ok' | 'skipped'; imageIdMap: Record<string, string> }> {
  const plan = await planImageAdoption(repo, store, id, content);
  if (!plan) return { result: 'skipped', imageIdMap: {} };
  try {
    const r = await repo.updateManual(id, { content: plan.content }, baseUpdatedAt, plan.newImages);
    if (r.status === 'ok') return { result: 'ok', imageIdMap: plan.idMap };
  } catch (err) {
    await plan.discard();
    throw err;
  }
  await plan.discard();
  return { result: 'skipped', imageIdMap: {} };
}
