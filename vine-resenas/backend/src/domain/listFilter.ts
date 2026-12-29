import type { ProductWithMedia } from './types';

export const UI_FILTERS = [
  'todos',
  'pendientes',
  'falta_multimedia',
  'falta_feedback',
  'casi_listos',
  'listos',
  'resena_generada',
  'en_espera',
] as const;
export type UiFilter = (typeof UI_FILTERS)[number];

/** Legacy filter values still accepted (old bookmarks / API clients), mapped to their current name. */
const FILTER_ALIASES: Record<string, UiFilter> = { faltan_fotos: 'falta_multimedia' };

export function normalizeFilter(raw: unknown): unknown {
  return typeof raw === 'string' && raw in FILTER_ALIASES ? FILTER_ALIASES[raw] : raw;
}

export interface ListQuery {
  q?: string;
  filter?: UiFilter;
  /**
   * When 'publicado' only published products are returned. Otherwise published and en_espera
   * products are excluded, except under filter 'en_espera' (its own section).
   */
  estado?: string;
}

/** Any multimedia counts: photos and video alike. */
function hasMedia(p: ProductWithMedia): boolean {
  return p.media.length > 0;
}

/** Pure list filtering so it can be tested without a database. */
export function filterProducts(products: ProductWithMedia[], query: ListQuery): ProductWithMedia[] {
  const q = query.q?.trim().toLowerCase();
  const wantPublished = query.estado === 'publicado';
  const wantEspera = !wantPublished && query.filter === 'en_espera';
  return products.filter((p) => {
    if (wantPublished) {
      if (p.estado !== 'publicado') return false;
    } else if (wantEspera) {
      if (p.estado !== 'en_espera') return false;
    } else if (p.estado === 'publicado' || p.estado === 'en_espera') {
      return false;
    }
    if (q && !p.asin.toLowerCase().includes(q) && !p.titulo.toLowerCase().includes(q)) return false;
    switch (query.filter ?? 'todos') {
      case 'pendientes':
        return p.estado === 'pendiente';
      case 'falta_multimedia':
        return !hasMedia(p);
      case 'falta_feedback':
        return p.feedback.trim() === '' || p.estrellas === null;
      case 'casi_listos':
        return p.estado === 'pendiente' && p.feedback.trim() !== '' && hasMedia(p);
      case 'listos':
        return p.estado === 'listo';
      case 'resena_generada':
        return p.estado === 'resena_generada';
      default:
        return true;
    }
  });
}

/**
 * Number of products in every tab, from the very same filter that builds the list, so a tab's number always
 * equals the cards shown when it is selected. Honors the search text like the list does.
 */
export function countByFilter(products: ProductWithMedia[], q?: string): Record<UiFilter, number> {
  const out = {} as Record<UiFilter, number>;
  for (const f of UI_FILTERS) out[f] = filterProducts(products, { q, filter: f }).length;
  return out;
}
