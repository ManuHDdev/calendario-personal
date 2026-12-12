import { constants as fsConstants, createReadStream, promises as fsp } from 'fs';
import path from 'path';
import type { Readable } from 'stream';

/**
 * Port over the uploaded files. Paths are relative ("images/<manualId>/<id>.png", "fonts/<id>.woff2") and
 * always built by the server from UUIDs, never from user input. Tests use an in-memory fake.
 */
export interface FileStore {
  write(relPath: string, data: Buffer): Promise<void>;
  /** Size in bytes, or null when the file does not exist. */
  size(relPath: string): Promise<number | null>;
  open(relPath: string): Readable;
  /** Copies a stored file to a new path. Never overwrites: the destination must not exist. */
  copy(fromRelPath: string, toRelPath: string): Promise<void>;
  remove(relPath: string): Promise<void>;
  removeDir(relDir: string): Promise<void>;
}

const SAFE_REL = /^(images\/[0-9a-f-]{36}(\/[0-9a-f-]{36}\.[a-z0-9]{2,5})?|fonts\/[0-9a-f-]{36}\.[a-z0-9]{2,5})$/;

export class FsFileStore implements FileStore {
  readonly root: string;

  constructor(dataDir: string) {
    this.root = path.resolve(dataDir);
  }

  /** Defence in depth: the shape is checked and the resolved path must stay under the root. */
  resolve(relPath: string): string {
    if (!SAFE_REL.test(relPath)) throw new Error(`Refusing unexpected storage path: ${relPath}`);
    const abs = path.resolve(this.root, relPath);
    if (!abs.startsWith(this.root + path.sep)) throw new Error('Path escapes the data directory');
    return abs;
  }

  async write(relPath: string, data: Buffer): Promise<void> {
    const abs = this.resolve(relPath);
    await fsp.mkdir(path.dirname(abs), { recursive: true });
    // 'wx': names are fresh UUIDs, so an existing file means something is wrong; never overwrite it.
    await fsp.writeFile(abs, data, { flag: 'wx' });
  }

  async size(relPath: string): Promise<number | null> {
    try {
      return (await fsp.stat(this.resolve(relPath))).size;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  }

  open(relPath: string): Readable {
    return createReadStream(this.resolve(relPath));
  }

  async copy(fromRelPath: string, toRelPath: string): Promise<void> {
    const from = this.resolve(fromRelPath);
    const to = this.resolve(toRelPath);
    await fsp.mkdir(path.dirname(to), { recursive: true });
    await fsp.copyFile(from, to, fsConstants.COPYFILE_EXCL);
  }

  async remove(relPath: string): Promise<void> {
    await fsp.rm(this.resolve(relPath), { force: true });
  }

  async removeDir(relDir: string): Promise<void> {
    await fsp.rm(this.resolve(relDir), { recursive: true, force: true });
  }
}
