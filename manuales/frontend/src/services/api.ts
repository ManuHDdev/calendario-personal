import type { RevealedClaim } from '../items/claimReveal';
import keycloak from './keycloak';
import type { CreatedShareLink, FontInfo, ItemFlags, Manual, ManualKind, ManualSummary, ShareLinkInfo } from '../types';

const BASE = '/manuales/api/ui';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function freshToken(): Promise<string> {
  try {
    await keycloak.updateToken(30);
  } catch {
    /* use the current token; the request will 401 if it is really expired */
  }
  if (!keycloak.token) throw new ApiError(401, 'Sesión no válida');
  return keycloak.token;
}

async function toError(res: Response): Promise<ApiError> {
  let msg = `Error ${res.status}`;
  try {
    const body = (await res.json()) as { message?: string; error?: string };
    msg = body.message || body.error || msg;
  } catch {
    /* keep default */
  }
  if (res.status === 413) msg = 'El archivo supera el límite de 10 MB';
  return new ApiError(res.status, msg);
}

/** Browsers cap the total body of in-flight keepalive requests at 64 KiB; stay under it with some margin. */
export const KEEPALIVE_MAX_BYTES = 60 * 1024;

function currentToken(): string {
  if (!keycloak.token) throw new ApiError(401, 'Sesión no válida');
  return keycloak.token;
}

/**
 * fetch with `keepalive` so the request survives the page being closed. Bodies over the keepalive limit,
 * or a browser that refuses the keepalive request (quota already used), fall back to a plain fetch, which
 * may be cancelled by the unload: that is why the editor still shows the "leave page?" prompt.
 */
function sendKeepalive(url: string, init: RequestInit): Promise<Response> {
  const size = typeof init.body === 'string' ? new Blob([init.body]).size : Infinity;
  if (size > KEEPALIVE_MAX_BYTES) return fetch(url, init);
  try {
    return fetch(url, { ...init, keepalive: true }).catch((err: unknown) => {
      if (err instanceof TypeError) return fetch(url, init);
      throw err;
    });
  } catch (err) {
    if (err instanceof TypeError) return fetch(url, init);
    throw err;
  }
}

async function request<T>(path: string, init: RequestInit = {}, opts: { keepalive?: boolean } = {}): Promise<T> {
  // On page unload nothing may be awaited before fetch() is called, so the keepalive path uses the current
  // token instead of refreshing it first.
  const token = opts.keepalive ? currentToken() : await freshToken();
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  const isForm = init.body instanceof FormData;
  // Only declare JSON when there is a JSON body: Fastify rejects an empty JSON body.
  if (init.body && !isForm) headers['Content-Type'] = 'application/json';
  const url = `${BASE}${path}`;
  const res = await (opts.keepalive ? sendKeepalive(url, { ...init, headers }) : fetch(url, { ...init, headers }));
  if (!res.ok) throw await toError(res);
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

/** Editor image src: <img> cannot send headers, so the backend accepts ?token= on this route. */
export function imageSrc(imageId: string): string {
  return `${BASE}/images/${imageId}?token=${encodeURIComponent(keycloak.token ?? '')}`;
}

export const listManuals = () => request<ManualSummary[]>('/manuals');
export const getManual = (id: string) => request<Manual>(`/manuals/${id}`);
export const createManual = (title: string, kind: ManualKind = 'manual') =>
  request<Manual>('/manuals', { method: 'POST', body: JSON.stringify({ title, kind }) });
/** Kind is a setting: it does not bump updated_at, so it never conflicts with content saves. */
export const setManualKind = (id: string, kind: ManualKind) =>
  request<{ id: string; kind: ManualKind }>(`/manuals/${id}/kind`, { method: 'PUT', body: JSON.stringify({ kind }) });
/** Checklist ticks (gift reservations are never available to the owner). */
export const getChecks = (id: string) => request<{ checks: ItemFlags }>(`/manuals/${id}/checks`);
export const setItemCheck = (id: string, itemId: string, checked: boolean) =>
  request<{ checks: ItemFlags }>(`/manuals/${id}/items/${itemId}/check`, {
    method: 'PUT',
    body: JSON.stringify({ checked }),
  });
/** Gift reservations at least 2 weeks old, with name and link (writers only). Younger ones never come back. */
export const getRevealedClaims = (id: string) => request<RevealedClaim[]>(`/manuals/${id}/revealed-claims`);
/** Wipes every gift reservation without revealing which there were. */
export const clearClaims = (id: string) => request<void>(`/manuals/${id}/claims`, { method: 'DELETE' });
/**
 * `baseUpdatedAt` is the updated_at this client last saw: a stale one makes the server answer 409.
 * `imageIdMap` (old -> new): images of another manual referenced by the content were copied into this one and
 * the stored content points at the copies; the editor must do the same with its live document.
 */
export const saveManual = (
  id: string,
  patch: { title?: string; content?: unknown; baseUpdatedAt?: string },
  opts: { keepalive?: boolean } = {},
) =>
  request<{ id: string; title: string; updated_at: string; imageIdMap?: Record<string, string> }>(
    `/manuals/${id}`,
    { method: 'PUT', body: JSON.stringify(patch) },
    opts,
  );
export const deleteManual = (id: string) => request<void>(`/manuals/${id}`, { method: 'DELETE' });

export interface UploadedImage {
  id: string;
  url: string;
  originalImageId: string | null;
}

/** `originalImageId`: this upload is a crop of that image (kept so it can be re-cropped from it later). */
export function uploadImage(manualId: string, file: Blob, opts: { name?: string; originalImageId?: string } = {}) {
  const form = new FormData();
  if (opts.originalImageId) form.append('originalImageId', opts.originalImageId);
  form.append('file', file, opts.name ?? (file instanceof File ? file.name : 'imagen'));
  return request<UploadedImage>(`/manuals/${manualId}/images`, { method: 'POST', body: form });
}

export const getImageInfo = (imageId: string) =>
  request<{ id: string; mime: string; size: number; originalImageId: string | null }>(`/images/${imageId}/info`);

export const listShareLinks = (manualId: string) => request<ShareLinkInfo[]>(`/manuals/${manualId}/share-links`);
export const createShareLink = (manualId: string, label: string, allowCheck = false) =>
  request<CreatedShareLink>(`/manuals/${manualId}/share-links`, {
    method: 'POST',
    body: JSON.stringify({ label, allowCheck }),
  });
export const setShareLinkAllowCheck = (id: string, allowCheck: boolean) =>
  request<ShareLinkInfo>(`/share-links/${id}`, { method: 'PATCH', body: JSON.stringify({ allowCheck }) });
export const revokeShareLink = (id: string) => request<void>(`/share-links/${id}`, { method: 'DELETE' });

export const listFonts = () => request<FontInfo[]>('/fonts');
export function uploadFont(file: File, meta: { family: string; weight: number; style: 'normal' | 'italic' }) {
  const form = new FormData();
  // Text fields first, then the file.
  form.append('family', meta.family);
  form.append('weight', String(meta.weight));
  form.append('style', meta.style);
  form.append('file', file, file.name);
  return request<FontInfo>('/fonts', { method: 'POST', body: form });
}
export const deleteFont = (id: string) => request<void>(`/fonts/${id}`, { method: 'DELETE' });
