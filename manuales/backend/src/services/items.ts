import { createHash, randomBytes } from 'crypto';
import type { ManualRepository } from '../db/repository';
import { isItemId, itemIds } from '../domain/content';
import type { Manual } from '../domain/types';
import { HttpError } from '../errors';

/** `{ [itemId]: true }` — the wire shape for both gift reservations and checklist ticks. */
export type ItemFlags = Record<string, true>;

// 32 random bytes -> 43 base64url chars, like share tokens.
const SECRET_RE = /^[A-Za-z0-9_-]{43}$/;

/** 256 random bits handed to the browser that reserved; only its SHA-256 is stored. */
export const generateClaimSecret = () => randomBytes(32).toString('base64url');
export const hashClaimSecret = (secret: string) => createHash('sha256').update(secret, 'utf8').digest('hex');
export const isClaimSecretShaped = (v: unknown): v is string => typeof v === 'string' && SECRET_RE.test(v);

/** Keeps only the ids of items still present in the manual's content (removed items orphan their rows). */
export function flagsForContent(manual: Manual, ids: string[]): ItemFlags {
  const present = itemIds(manual.content);
  const out: ItemFlags = {};
  for (const id of ids) if (present.has(id)) out[id] = true;
  return out;
}

/** 404 unless `raw` is the id of an item card in the manual's current content. */
export function requireItem(manual: Manual, raw: unknown): string {
  if (!isItemId(raw) || !itemIds(manual.content).has(raw)) throw new HttpError(404, 'NotFound', 'Item not found');
  return raw;
}

/** Ticks of a checklist (empty for any other kind: stored ticks stay but are not shown). */
export async function checklistState(repo: ManualRepository, manual: Manual): Promise<ItemFlags> {
  if (manual.kind !== 'checklist') return {};
  return flagsForContent(manual, await repo.listCheckedItemIds(manual.id));
}

/**
 * Gift reservations. Called ONLY from the public routes: the owner must never learn what was reserved.
 * Empty for any kind other than gift_list, so switching a list's kind back and forth leaks nothing.
 */
export async function giftClaimState(repo: ManualRepository, manual: Manual): Promise<ItemFlags> {
  if (manual.kind !== 'gift_list') return {};
  return flagsForContent(manual, await repo.listClaimedItemIds(manual.id));
}
