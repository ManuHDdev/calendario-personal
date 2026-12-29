import type { ContenidoFilter, EstadoFilter, Selection } from '../types';

/**
 * URL query parameters of the list: `/vine-resenas/?estado=pendiente&contenido=completo&q=cable`.
 * The API takes the same names.
 */
export const ESTADO_PARAM = 'estado';
export const CONTENIDO_PARAM = 'contenido';
export const SEARCH_PARAM = 'q';
/** Single-tab parameter of older URLs, only read to keep bookmarks working. */
export const LEGACY_PARAM = 'filtro';

const ESTADOS: readonly EstadoFilter[] = ['activos', 'pendiente', 'listo', 'resena_generada', 'en_espera', 'publicado'];
const CONTENIDOS: readonly ContenidoFilter[] = ['cualquiera', 'sin_multimedia', 'sin_feedback', 'completo'];

const DEFAULT_SELECTION: Selection = { estado: 'activos', contenido: 'cualquiera' };

/** Every old `?filtro=` value, mapped to the combination that replaced it. */
const LEGACY_FILTROS: Record<string, Partial<Selection>> = {
  todos: {},
  pendientes: { estado: 'pendiente' },
  falta_multimedia: { contenido: 'sin_multimedia' },
  faltan_fotos: { contenido: 'sin_multimedia' },
  falta_feedback: { contenido: 'sin_feedback' },
  casi_listos: { estado: 'pendiente', contenido: 'completo' },
  listos: { estado: 'listo' },
  resena_generada: { estado: 'resena_generada' },
  en_espera: { estado: 'en_espera' },
};

/** Unknown / missing values fall back to the default of their row; the current parameters win over `filtro`. */
export function parseSelection(params: URLSearchParams): Selection {
  const filtro = params.get(LEGACY_PARAM) ?? '';
  const legacy = Object.prototype.hasOwnProperty.call(LEGACY_FILTROS, filtro) ? LEGACY_FILTROS[filtro] : {};
  return {
    estado: ESTADOS.find((e) => e === params.get(ESTADO_PARAM)) ?? legacy.estado ?? DEFAULT_SELECTION.estado,
    contenido:
      CONTENIDOS.find((c) => c === params.get(CONTENIDO_PARAM)) ?? legacy.contenido ?? DEFAULT_SELECTION.contenido,
  };
}

/** Next query string for a chip change; defaults stay out of the URL. Keeps the search. */
export function withSelection(params: URLSearchParams, { estado, contenido }: Selection): URLSearchParams {
  const next = new URLSearchParams(params);
  next.delete(LEGACY_PARAM);
  if (estado === DEFAULT_SELECTION.estado) next.delete(ESTADO_PARAM);
  else next.set(ESTADO_PARAM, estado);
  if (contenido === DEFAULT_SELECTION.contenido) next.delete(CONTENIDO_PARAM);
  else next.set(CONTENIDO_PARAM, contenido);
  return next;
}

/** `/publicados` used to be its own screen; it is now the Publicado state of the list. */
export function archiveTarget(search: string): string {
  const params = new URLSearchParams(search);
  const next = withSelection(params, { ...parseSelection(params), estado: 'publicado' });
  return `/?${next.toString()}`;
}

/** Only same-app absolute paths are valid return targets (the value comes from router state). */
export function safeFrom(raw: unknown): string | null {
  return typeof raw === 'string' && raw.startsWith('/') && !raw.startsWith('//') ? raw : null;
}

const SCROLL_KEY = 'vine-list-scroll';

// sessionStorage can throw (private mode, blocked storage): scroll restore is a nicety, never a requirement.
export function saveScroll(key: string, y: number): void {
  try {
    sessionStorage.setItem(SCROLL_KEY, JSON.stringify({ key, y }));
  } catch {
    /* ignore */
  }
}

/** Returns the saved scroll position for this exact list URL once, then forgets it. */
export function takeScroll(key: string): number | null {
  try {
    const raw = sessionStorage.getItem(SCROLL_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(SCROLL_KEY);
    const v = JSON.parse(raw) as { key?: string; y?: number };
    return v.key === key && typeof v.y === 'number' ? v.y : null;
  } catch {
    return null;
  }
}
