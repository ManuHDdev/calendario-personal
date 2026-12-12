import { createHash, randomBytes } from 'crypto';
import type { ManualRepository } from '../db/repository';
import type { Manual, ShareLink } from '../domain/types';
import { HttpError } from '../errors';

// 32 random bytes -> 43 base64url chars. Anything else cannot be a token, so it is rejected before the DB.
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/** 256 random bits, base64url. Shown to the owner once; only its SHA-256 is stored. */
export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export const isTokenShaped = (t: unknown): t is string => typeof t === 'string' && TOKEN_RE.test(t);

export const shareUrl = (token: string) => `/manuales/p/${token}`;

export async function createShareLink(
  repo: ManualRepository,
  manualId: string,
  label: string,
  allowCheck = false,
): Promise<{ link: ShareLink; token: string }> {
  const manual = await repo.getManual(manualId);
  if (!manual) throw new HttpError(404, 'NotFound', 'Manual not found');
  const token = generateToken();
  const link = await repo.createShareLink({ manualId, tokenHash: hashToken(token), label, allowCheck });
  return { link, token };
}

const notFound = () => new HttpError(404, 'NotFound', 'Link not found');

/**
 * Resolves a raw token to its active link and manual. Malformed, unknown and revoked tokens (and a link whose
 * manual is gone) all yield the SAME 404, so the response never tells which tokens exist.
 */
export async function resolveShareLink(
  repo: ManualRepository,
  rawToken: unknown,
): Promise<{ link: ShareLink; manual: Manual }> {
  if (!isTokenShaped(rawToken)) throw notFound();
  const link = await repo.findShareLinkByHash(hashToken(rawToken));
  if (!link || link.revoked_at) throw notFound();
  const manual = await repo.getManual(link.manual_id);
  if (!manual) throw notFound();
  return { link, manual };
}
