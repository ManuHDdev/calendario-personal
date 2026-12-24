import keycloak from './keycloak';
import type {
  Cambio, CambioInput, Coche, CocheDetalle, CocheInput, CocheResumen, Pieza, PiezaDetalle, PiezaInput,
} from '../types';

const BASE = '/coches/api';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  try {
    await keycloak.updateToken(30);
  } catch {
    /* use the current token; the request will 401 if it is really expired */
  }
  const headers: Record<string, string> = { Authorization: `Bearer ${keycloak.token ?? ''}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'Sin conexión con el servidor. Inténtalo de nuevo.');
  }
  if (!res.ok) {
    const datos = (await res.json().catch(() => ({}))) as { message?: string };
    if (res.status === 401) throw new ApiError(401, 'Tu sesión ha caducado. Recarga la página.');
    throw new ApiError(res.status, (res.status < 500 && datos.message) || 'Algo ha fallado. Inténtalo de nuevo.');
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export const listarCoches = () => request<CocheResumen[]>('GET', '/coches');
export const obtenerCoche = (id: string) => request<CocheDetalle>('GET', `/coches/${encodeURIComponent(id)}`);
export const crearCoche = (d: CocheInput) => request<Coche>('POST', '/coches', d);
export const editarCoche = (id: number, d: Partial<CocheInput>) => request<Coche>('PATCH', `/coches/${id}`, d);
export const borrarCoche = (id: number) => request<void>('DELETE', `/coches/${id}`);

export const obtenerPieza = (id: string) => request<PiezaDetalle>('GET', `/piezas/${encodeURIComponent(id)}`);
export const crearPieza = (cocheId: number, d: PiezaInput) => request<Pieza>('POST', `/coches/${cocheId}/piezas`, d);
export const editarPieza = (id: number, d: Partial<PiezaInput>) => request<Pieza>('PATCH', `/piezas/${id}`, d);
export const borrarPieza = (id: number) => request<void>('DELETE', `/piezas/${id}`);

export const crearCambio = (piezaId: number, d: CambioInput) => request<Cambio>('POST', `/piezas/${piezaId}/cambios`, d);
export const editarCambio = (id: number, d: CambioInput) => request<Cambio>('PUT', `/cambios/${id}`, d);
export const borrarCambio = (id: number) => request<void>('DELETE', `/cambios/${id}`);
