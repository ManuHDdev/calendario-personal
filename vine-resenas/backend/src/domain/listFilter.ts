import type { ProductWithMedia } from './types';

/** First filter row: the state of the product. `activos` = everything except publicado and en_espera. */
export const ESTADO_FILTERS = ['activos', 'pendiente', 'listo', 'resena_generada', 'en_espera', 'publicado'] as const;
export type EstadoFilter = (typeof ESTADO_FILTERS)[number];

/** Second filter row: what the product has or lacks. It combines with any state. */
export const CONTENIDO_FILTERS = ['cualquiera', 'sin_multimedia', 'sin_feedback', 'completo'] as const;
export type ContenidoFilter = (typeof CONTENIDO_FILTERS)[number];

export interface ListQuery {
  q?: string;
  estado?: EstadoFilter;
  contenido?: ContenidoFilter;
}

/** Single-tab values of the old `?filter=` parameter, mapped to the combination that replaced each one. */
export const LEGACY_FILTERS = {
  todos: {},
  pendientes: { estado: 'pendiente' },
  falta_multimedia: { contenido: 'sin_multimedia' },
  faltan_fotos: { contenido: 'sin_multimedia' },
  falta_feedback: { contenido: 'sin_feedback' },
  casi_listos: { estado: 'pendiente', contenido: 'completo' },
  listos: { estado: 'listo' },
  resena_generada: { estado: 'resena_generada' },
  en_espera: { estado: 'en_espera' },
} satisfies Record<string, Omit<ListQuery, 'q'>>;
export type LegacyFilter = keyof typeof LEGACY_FILTERS;
export const LEGACY_FILTER_NAMES = Object.keys(LEGACY_FILTERS) as [LegacyFilter, ...LegacyFilter[]];

/** Folds a legacy `filter` into the two current rows; explicit `estado` / `contenido` win. */
export function resolveListQuery({ filter, ...query }: ListQuery & { filter?: LegacyFilter }): ListQuery {
  const legacy: ListQuery = filter ? LEGACY_FILTERS[filter] : {};
  return { q: query.q, estado: query.estado ?? legacy.estado, contenido: query.contenido ?? legacy.contenido };
}

/** Any multimedia counts: photos and video alike. */
function hasMedia(p: ProductWithMedia): boolean {
  return p.media.length > 0;
}

function matchesEstado(p: ProductWithMedia, estado: EstadoFilter): boolean {
  if (estado === 'activos') return p.estado !== 'publicado' && p.estado !== 'en_espera';
  return p.estado === estado;
}

function matchesContenido(p: ProductWithMedia, contenido: ContenidoFilter): boolean {
  switch (contenido) {
    case 'sin_multimedia':
      return !hasMedia(p);
    case 'sin_feedback':
      return p.feedback.trim() === '' || p.estrellas === null;
    case 'completo':
      return p.feedback.trim() !== '' && p.estrellas !== null && hasMedia(p);
    case 'cualquiera':
      return true;
  }
}

/** Pure list filtering so it can be tested without a database. */
export function filterProducts(products: ProductWithMedia[], query: ListQuery): ProductWithMedia[] {
  const q = query.q?.trim().toLowerCase();
  const estado = query.estado ?? 'activos';
  const contenido = query.contenido ?? 'cualquiera';
  return products.filter(
    (p) =>
      matchesEstado(p, estado) &&
      matchesContenido(p, contenido) &&
      (!q || p.asin.toLowerCase().includes(q) || p.titulo.toLowerCase().includes(q)),
  );
}

export interface ChipCounts {
  estado: Record<EstadoFilter, number>;
  contenido: Record<ContenidoFilter, number>;
}

/**
 * Number on every chip: what the list would show if that chip were picked, keeping the search text and the other
 * row's selection. It uses the very same filter that builds the list, so a chip's number equals the cards shown.
 */
export function countChips(products: ProductWithMedia[], query: ListQuery = {}): ChipCounts {
  const count = <T extends string>(values: readonly T[], pick: (value: T) => ListQuery): Record<T, number> =>
    Object.fromEntries(values.map((v) => [v, filterProducts(products, pick(v)).length])) as Record<T, number>;
  return {
    estado: count(ESTADO_FILTERS, (estado) => ({ ...query, estado })),
    contenido: count(CONTENIDO_FILTERS, (contenido) => ({ ...query, contenido })),
  };
}
