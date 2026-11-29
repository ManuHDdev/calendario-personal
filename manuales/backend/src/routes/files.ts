import type { FastifyReply, FastifyRequest } from 'fastify';
import { HttpError } from '../errors';
import type { FileStore } from '../services/fileStore';

export interface UploadedFile {
  filename: string;
  data: Buffer;
  fields: Record<string, string>;
}

/**
 * Reads ONE file part (plus any text fields, in any order) from a multipart request. The multipart plugin
 * caps each file at UPLOAD_MAX_BYTES and throws FST_REQ_FILE_TOO_LARGE beyond it (mapped to 413 in app.ts).
 */
export async function readSingleUpload(request: FastifyRequest): Promise<UploadedFile> {
  if (!request.isMultipart()) throw new HttpError(400, 'BadRequest', 'Expected multipart/form-data');
  const fields: Record<string, string> = {};
  let file: { filename: string; data: Buffer } | null = null;
  for await (const part of request.parts()) {
    if (part.type === 'file') {
      if (file) {
        part.file.resume();
        continue;
      }
      file = { filename: part.filename || '', data: await part.toBuffer() };
    } else if (typeof part.value === 'string') {
      fields[part.fieldname] = part.value;
    }
  }
  if (!file) throw new HttpError(400, 'BadRequest', 'No file received');
  return { ...file, fields };
}

/** Streams a stored file. A DB row whose file vanished from disk is a 404, not a 500. */
export async function sendStored(
  reply: FastifyReply,
  store: FileStore,
  relPath: string,
  mime: string,
  cacheControl: string,
): Promise<FastifyReply> {
  const size = await store.size(relPath);
  if (size == null) throw new HttpError(404, 'NotFound', 'File is missing on disk');
  return reply
    .header('Content-Type', mime)
    .header('Content-Length', size)
    .header('X-Content-Type-Options', 'nosniff')
    .header('Cache-Control', cacheControl)
    .send(store.open(relPath));
}

export const imagePath = (manualId: string, filename: string) => `images/${manualId}/${filename}`;
export const fontPath = (filename: string) => `fonts/${filename}`;
