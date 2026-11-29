import keycloak from './keycloak';
import type { CreatedShareLink, FontInfo, Manual, ManualSummary, ShareLinkInfo } from '../types';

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

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await freshToken();
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  const isForm = init.body instanceof FormData;
  // Only declare JSON when there is a JSON body: Fastify rejects an empty JSON body.
  if (init.body && !isForm) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE}${path}`, { ...init, headers });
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
export const createManual = (title: string) =>
  request<Manual>('/manuals', { method: 'POST', body: JSON.stringify({ title }) });
/** `baseUpdatedAt` is the updated_at this client last saw: a stale one makes the server answer 409. */
export const saveManual = (id: string, patch: { title?: string; content?: unknown; baseUpdatedAt?: string }) =>
  request<{ id: string; title: string; updated_at: string }>(`/manuals/${id}`, {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
export const deleteManual = (id: string) => request<void>(`/manuals/${id}`, { method: 'DELETE' });

export function uploadImage(manualId: string, file: File) {
  const form = new FormData();
  form.append('file', file, file.name);
  return request<{ id: string; url: string }>(`/manuals/${manualId}/images`, { method: 'POST', body: form });
}

export const listShareLinks = (manualId: string) => request<ShareLinkInfo[]>(`/manuals/${manualId}/share-links`);
export const createShareLink = (manualId: string, label: string) =>
  request<CreatedShareLink>(`/manuals/${manualId}/share-links`, { method: 'POST', body: JSON.stringify({ label }) });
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
