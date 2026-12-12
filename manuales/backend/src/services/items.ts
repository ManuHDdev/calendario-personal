import { createHash, randomBytes } from 'crypto';
import type { ManualRepository, RevealedClaimRow } from '../db/repository';
import { CLAIM_REVEAL_AFTER_DAYS } from '../domain/claims';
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
 * Gift reservations old enough for the owner to see (CLAIM_REVEAL_AFTER_DAYS, compared in SQL with the DB
 * clock), only for gift lists and only for items still in the content. Younger claims are filtered out by the
 * repository query, so they cannot influence this result in any way.
 */
export async function revealedClaims(repo: ManualRepository, manual: Manual): Promise<RevealedClaimRow[]> {
  if (manual.kind !== 'gift_list') return [];
  const present = itemIds(manual.content);
  return (await repo.listRevealedClaims(manual.id, CLAIM_REVEAL_AFTER_DAYS)).filter((c) => present.has(c.itemId));
}

/**
 * Gift reservations as a link holder sees them (any age): which items are reserved, and which of those were
 * reserved through THIS link (so the same person can cancel from another device). Never names, dates or other
 * links. Called ONLY from the public routes. Empty for any kind other than gift_list, so switching a list's
 * kind back and forth leaks nothing.
 */
export async function giftClaimState(
  repo: ManualRepository,
  manual: Manual,
  shareLinkId: string,
): Promise<{ claims: ItemFlags; ownLinkClaims: ItemFlags }> {
  if (manual.kind !== 'gift_list') return { claims: {}, ownLinkClaims: {} };
  const all = await repo.listClaims(manual.id);
  return {
    claims: flagsForContent(manual, all.map((c) => c.itemId)),
    ownLinkClaims: flagsForContent(manual, all.filter((c) => c.shareLinkId === shareLinkId).map((c) => c.itemId)),
  };
}
