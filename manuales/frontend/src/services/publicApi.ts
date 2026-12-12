// Public API for the shared-manual page. It must NEVER import keycloak: the viewer has no account and the
// page must not trigger a login. The secret is the token in the path.
import type { ItemFlags, SharedItemState, SharedManual } from '../types';

const BASE = '/manuales/api/public';

export class PublicApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const isPublicPath = (pathname: string) => pathname.startsWith('/manuales/p/');

/** Pulls the token out of /manuales/p/<token>. */
export function tokenFromPath(pathname: string): string | null {
  const m = /^\/manuales\/p\/([A-Za-z0-9_-]+)\/?$/.exec(pathname);
  return m ? m[1] : null;
}

export const publicImageSrc = (token: string, imageId: string) => `${BASE}/${token}/images/${imageId}`;

export async function getSharedManual(token: string): Promise<SharedManual> {
  const res = await fetch(`${BASE}/${token}`, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new PublicApiError(res.status, `Error ${res.status}`);
  return res.json() as Promise<SharedManual>;
}

const opts = { credentials: 'omit', referrerPolicy: 'no-referrer' } as const;

async function errorFrom(res: Response): Promise<PublicApiError> {
  let msg = `Error ${res.status}`;
  try {
    const body = (await res.json()) as { message?: string };
    if (body.message) msg = body.message;
  } catch {
    /* keep default */
  }
  return new PublicApiError(res.status, msg);
}

/** Item state only (reservations / ticks), for polling. */
export async function getSharedState(token: string): Promise<SharedItemState> {
  const res = await fetch(`${BASE}/${token}/state`, opts);
  if (!res.ok) throw await errorFrom(res);
  return res.json() as Promise<SharedItemState>;
}

/**
 * Reserves a gift with an optional name (seen by the owner only after 2 weeks). 409 = someone else got there
 * first. Returns the secret that lets this browser release it even through another link.
 */
export async function claimItem(token: string, itemId: string, name: string | null): Promise<string> {
  const res = await fetch(`${BASE}/${token}/items/${itemId}/claim`, {
    ...opts,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(name ? { name } : {}),
  });
  if (!res.ok) throw await errorFrom(res);
  return ((await res.json()) as { claimSecret: string }).claimSecret;
}

/**
 * Releases a reservation: with this browser's secret (in a header, never in the URL) or, without one, because
 * it was made through this same link.
 */
export async function releaseItem(token: string, itemId: string, secret?: string): Promise<void> {
  const res = await fetch(`${BASE}/${token}/items/${itemId}/claim`, {
    ...opts,
    method: 'DELETE',
    ...(secret && { headers: { 'X-Claim-Secret': secret } }),
  });
  if (!res.ok) throw await errorFrom(res);
}

export async function setSharedCheck(token: string, itemId: string, checked: boolean): Promise<ItemFlags> {
  const res = await fetch(`${BASE}/${token}/items/${itemId}/check`, {
    ...opts,
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ checked }),
  });
  if (!res.ok) throw await errorFrom(res);
  return ((await res.json()) as { checks: ItemFlags }).checks;
}
