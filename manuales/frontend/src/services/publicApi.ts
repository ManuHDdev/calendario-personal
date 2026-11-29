// Public API for the shared-manual page. It must NEVER import keycloak: the viewer has no account and the
// page must not trigger a login. The secret is the token in the path.
import type { SharedManual } from '../types';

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
