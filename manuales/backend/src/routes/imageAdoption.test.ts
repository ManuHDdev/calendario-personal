import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app';
import type { DocNode } from '../domain/types';
import { repairForeignImageReferences } from '../services/imageAdoption';
import { FakeRepo, FakeStore } from '../testing/fakes';
import type { Hook } from './deps';

const UI = '/manuales/api/ui';
const PUB = '/manuales/api/public';
const admin = { 'x-role': 'manuales_admin' };
const allow: Hook = async () => undefined;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const UNKNOWN = '99999999-9999-4999-8999-999999999999';

let app: FastifyInstance;
let repo: FakeRepo;
let store: FakeStore;

beforeEach(async () => {
  repo = new FakeRepo();
  store = new FakeStore();
  app = await buildApp({ repo, store, auth: { read: allow, readMedia: allow, write: allow } });
});
afterEach(() => app.close());

function multipart(data: Buffer, fields: Record<string, string> = {}) {
  const b = '----adopt';
  const parts = Object.entries(fields).map(
    ([k, v]) => `--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`,
  );
  const payload = Buffer.concat([
    Buffer.from(parts.join('')),
    Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="f.png"\r\nContent-Type: image/png\r\n\r\n`),
    data,
    Buffer.from(`\r\n--${b}--\r\n`),
  ]);
  return { payload, headers: { 'content-type': `multipart/form-data; boundary=${b}` } };
}

async function newManual() {
  return (await app.inject({ method: 'POST', url: `${UI}/manuals`, headers: admin, payload: { title: 'M' } })).json() as {
    id: string;
    updated_at: string;
  };
}
async function upload(manualId: string, originalImageId?: string, data = PNG) {
  const mp = multipart(data, originalImageId ? { originalImageId } : {});
  const res = await app.inject({ method: 'POST', url: `${UI}/manuals/${manualId}/images`, headers: { ...admin, ...mp.headers }, payload: mp.payload });
  expect(res.statusCode).toBe(201);
  return (res.json() as { id: string }).id;
}
const doc = (...imageIds: string[]) => ({
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Hola' }] },
    ...imageIds.map((imageId) => ({ type: 'image', attrs: { imageId, alt: 'x', width: 300 } })),
  ],
});
const save = (id: string, content: unknown, baseUpdatedAt?: string) =>
  app.inject({ method: 'PUT', url: `${UI}/manuals/${id}`, headers: admin, payload: { content, baseUpdatedAt } });
const imageIdsOf = (d: DocNode) => (d.content ?? []).filter((n) => n.type === 'image').map((n) => n.attrs!.imageId);
const filesOf = (manualId: string) => [...store.files.keys()].filter((k) => k.startsWith(`images/${manualId}/`));

async function shareToken(manualId: string) {
  return (
    (await app.inject({ method: 'POST', url: `${UI}/manuals/${manualId}/share-links`, headers: admin, payload: {} })).json() as {
      token: string;
    }
  ).token;
}

describe('saving content with an image of another manual', () => {
  it('copies it into this manual, rewrites the content and returns the id map', async () => {
    const a = await newManual();
    const b = await newManual();
    const img = await upload(a.id);
    const own = await upload(b.id);

    const res = await save(b.id, doc(img, own, img), b.updated_at);
    expect(res.statusCode).toBe(200);
    const { imageIdMap } = res.json() as { imageIdMap: Record<string, string> };
    expect(Object.keys(imageIdMap)).toEqual([img]);
    const copy = imageIdMap[img];
    expect(copy).not.toBe(img);

    const stored = repo.manuals.get(b.id)!.content;
    expect(imageIdsOf(stored)).toEqual([copy, own, copy]);
    // Other attrs survive the rewrite.
    expect(stored.content![1].attrs).toEqual({ imageId: copy, alt: 'x', width: 300 });
    const row = repo.images.get(copy)!;
    expect(row).toMatchObject({ manual_id: b.id, mime: 'image/png', size: PNG.length, original_image_id: null });
    expect(store.files.get(`images/${b.id}/${row.filename}`)).toEqual(PNG);
    // The source is untouched.
    expect(repo.images.get(img)!.manual_id).toBe(a.id);

    const token = await shareToken(b.id);
    const pub = await app.inject({ method: 'GET', url: `${PUB}/${token}/images/${copy}` });
    expect(pub.statusCode).toBe(200);
    // The public ownership check is unchanged: the source id is still not servable through B's link.
    expect((await app.inject({ method: 'GET', url: `${PUB}/${token}/images/${img}` })).statusCode).toBe(404);
  });

  it('a second save of the rewritten content copies nothing more', async () => {
    const a = await newManual();
    const b = await newManual();
    const img = await upload(a.id);
    const first = (await save(b.id, doc(img))).json() as { imageIdMap: Record<string, string> };
    const imagesBefore = repo.images.size;
    const second = await save(b.id, repo.manuals.get(b.id)!.content);
    expect(second.json()).toMatchObject({ imageIdMap: {} });
    expect(repo.images.size).toBe(imagesBefore);
    expect(imageIdsOf(repo.manuals.get(b.id)!.content)).toEqual([first.imageIdMap[img]]);
  });

  it('deleting the source manual does not affect the copy', async () => {
    const a = await newManual();
    const b = await newManual();
    const img = await upload(a.id);
    const copy = ((await save(b.id, doc(img))).json() as { imageIdMap: Record<string, string> }).imageIdMap[img];
    expect((await app.inject({ method: 'DELETE', url: `${UI}/manuals/${a.id}`, headers: admin })).statusCode).toBe(204);
    expect((await app.inject({ method: 'GET', url: `${UI}/images/${copy}`, headers: admin })).statusCode).toBe(200);
    const token = await shareToken(b.id);
    expect((await app.inject({ method: 'GET', url: `${PUB}/${token}/images/${copy}` })).statusCode).toBe(200);
  });

  it('keeps unknown image ids as they are (and the save succeeds)', async () => {
    const b = await newManual();
    const res = await save(b.id, doc(UNKNOWN));
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ imageIdMap: {} });
    expect(imageIdsOf(repo.manuals.get(b.id)!.content)).toEqual([UNKNOWN]);
  });

  it('copies the original of a crop too, so re-cropping works from the copy', async () => {
    const a = await newManual();
    const b = await newManual();
    const original = await upload(a.id, undefined, Buffer.concat([PNG, Buffer.from('original')]));
    const crop = await upload(a.id, original);
    const map = ((await save(b.id, doc(crop))).json() as { imageIdMap: Record<string, string> }).imageIdMap;
    // Only the referenced id is reported; the original is copied but not referenced.
    expect(Object.keys(map)).toEqual([crop]);
    const info = (await app.inject({ method: 'GET', url: `${UI}/images/${map[crop]}/info`, headers: admin })).json() as {
      originalImageId: string;
    };
    expect(info.originalImageId).not.toBe(original);
    const copiedOriginal = repo.images.get(info.originalImageId)!;
    expect(copiedOriginal.manual_id).toBe(b.id);
    expect(store.files.get(`images/${b.id}/${copiedOriginal.filename}`)).toEqual(Buffer.concat([PNG, Buffer.from('original')]));
    // A re-crop of the copy uploads against the copied original: accepted (same manual).
    await upload(b.id, info.originalImageId);
  });

  it('keeps a crop original that already belongs to this manual', async () => {
    const a = await newManual();
    const b = await newManual();
    const original = await upload(b.id);
    const crop = await upload(b.id, original);
    // Simulate the crop having ended up in A (the original stays in B).
    repo.images.get(crop)!.manual_id = a.id;
    store.files.set(`images/${a.id}/${repo.images.get(crop)!.filename}`, PNG);
    const map = ((await save(b.id, doc(crop))).json() as { imageIdMap: Record<string, string> }).imageIdMap;
    expect(repo.images.get(map[crop])!.original_image_id).toBe(original);
  });

  it('a stale save (409) copies nothing and leaves no file behind', async () => {
    const a = await newManual();
    const b = await newManual();
    const img = await upload(a.id);
    const filesBefore = store.files.size;
    const res = await save(b.id, doc(img), '2020-01-01T00:00:00.000Z');
    expect(res.statusCode).toBe(409);
    expect(store.files.size).toBe(filesBefore);
    expect([...repo.images.values()].filter((i) => i.manual_id === b.id)).toEqual([]);
  });

  it('a failure mid-copy leaves no orphan file or row, and nothing is saved', async () => {
    const a = await newManual();
    const b = await newManual();
    const one = await upload(a.id);
    const two = await upload(a.id);
    store.failCopyAt = 2;
    const res = await save(b.id, doc(one, two));
    expect(res.statusCode).toBe(500);
    expect(filesOf(b.id)).toEqual([]);
    expect([...repo.images.values()].filter((i) => i.manual_id === b.id)).toEqual([]);
    expect(imageIdsOf(repo.manuals.get(b.id)!.content)).toEqual([]);
  });

  it('a failure persisting the rows removes the copied files', async () => {
    const a = await newManual();
    const b = await newManual();
    const img = await upload(a.id);
    repo.failNextImageInsert = true;
    expect((await save(b.id, doc(img))).statusCode).toBe(500);
    expect(filesOf(b.id)).toEqual([]);
    expect([...repo.images.values()].filter((i) => i.manual_id === b.id)).toEqual([]);
  });

  it('leaves a foreign reference whose file is missing on disk as it is', async () => {
    const a = await newManual();
    const b = await newManual();
    const img = await upload(a.id);
    await store.removeDir(`images/${a.id}`);
    const res = await save(b.id, doc(img));
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ imageIdMap: {} });
    expect(imageIdsOf(repo.manuals.get(b.id)!.content)).toEqual([img]);
  });
});

describe('startup repair of foreign image references', () => {
  it('adopts pre-existing foreign references once, then is a no-op', async () => {
    const a = await newManual();
    const b = await newManual();
    const c = await newManual();
    const img = await upload(a.id);
    const own = await upload(c.id);
    // Content stored before adoption existed (written straight through the repo).
    await repo.updateManual(b.id, { content: doc(img, UNKNOWN) as DocNode });
    await repo.updateManual(c.id, { content: doc(own) as DocNode });
    const cUpdatedAt = repo.manuals.get(c.id)!.updated_at;

    expect(await repairForeignImageReferences(repo, store)).toEqual({ manuals: 1, images: 1 });
    const [copy, unknown] = imageIdsOf(repo.manuals.get(b.id)!.content);
    expect(unknown).toBe(UNKNOWN);
    expect(repo.images.get(copy as string)!.manual_id).toBe(b.id);
    expect(repo.manuals.get(c.id)!.updated_at).toBe(cUpdatedAt);

    const bUpdatedAt = repo.manuals.get(b.id)!.updated_at;
    const imagesBefore = repo.images.size;
    expect(await repairForeignImageReferences(repo, store)).toEqual({ manuals: 0, images: 0 });
    expect(repo.manuals.get(b.id)!.updated_at).toBe(bUpdatedAt);
    expect(repo.images.size).toBe(imagesBefore);
  });

  it('a failing manual is reported and the others are still repaired', async () => {
    const a = await newManual();
    const b = await newManual();
    const c = await newManual();
    const one = await upload(a.id);
    await repo.updateManual(b.id, { content: doc(one) as DocNode });
    await repo.updateManual(c.id, { content: doc(one) as DocNode });
    store.failCopyAt = 1;
    const errors: string[] = [];
    const summary = await repairForeignImageReferences(repo, store, (id) => errors.push(id));
    expect(summary).toEqual({ manuals: 1, images: 1 });
    expect(errors).toHaveLength(1);
  });
});
