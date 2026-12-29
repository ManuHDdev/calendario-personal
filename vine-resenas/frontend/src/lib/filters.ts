import type { ContenidoFilter, Estado, EstadoFilter, ProductSummary, Selection } from '../types';
import { SEARCH_PARAM, withSelection } from './listState';

export const ESTADO_CHIPS: { value: EstadoFilter; label: string }[] = [
  { value: 'activos', label: 'Activos' },
  { value: 'pendiente', label: 'Pendiente' },
  { value: 'listo', label: 'Listo' },
  { value: 'resena_generada', label: 'Reseña generada' },
  { value: 'en_espera', label: 'En espera' },
  { value: 'publicado', label: 'Publicado' },
];

export const CONTENIDO_CHIPS: { value: ContenidoFilter; label: string }[] = [
  { value: 'cualquiera', label: 'Cualquiera' },
  { value: 'sin_multimedia', label: 'Sin multimedia' },
  { value: 'sin_feedback', label: 'Sin feedback o estrellas' },
  { value: 'completo', label: 'Completo' },
];

const EMPTY_ESTADO: Record<EstadoFilter, string> = {
  activos: 'productos activos',
  pendiente: 'productos pendientes',
  listo: 'productos listos',
  resena_generada: 'productos con reseña generada',
  en_espera: 'productos en espera',
  publicado: 'productos publicados',
};

const EMPTY_CONTENIDO: Record<ContenidoFilter, string> = {
  cualquiera: '',
  sin_multimedia: ' sin fotos ni vídeo',
  sin_feedback: ' sin feedback o sin estrellas',
  completo: ' con feedback, estrellas y fotos o vídeo',
};

/** Empty-state sentence for any combination of the two rows and the search text. */
export function emptyMessage({ estado, contenido }: Selection, q: string): string {
  const search = q.trim() ? ` que coincidan con «${q.trim()}»` : '';
  return `No hay ${EMPTY_ESTADO[estado]}${EMPTY_CONTENIDO[contenido]}${search}.`;
}

export const ESTADO_LABEL: Record<Estado, string> = {
  pendiente: 'Pendiente',
  listo: 'Listo',
  en_espera: 'En espera',
  resena_generada: 'Reseña generada',
  publicado: 'Publicado',
};

/** Builds the query string for GET /ui/products and /ui/counts; defaults stay out of it. */
export function buildListQuery(selection: Selection, q: string): string {
  const params = withSelection(new URLSearchParams(), selection);
  if (q.trim()) params.set(SEARCH_PARAM, q.trim());
  const s = params.toString();
  return s ? `?${s}` : '';
}

export interface Badge {
  key: 'photos' | 'video' | 'feedback' | 'stars' | 'estado';
  label: string;
  /** ok = complete, warn = missing, neutral = informational */
  tone: 'ok' | 'warn' | 'neutral';
}

export function badgesFor(p: ProductSummary): Badge[] {
  return [
    {
      key: 'photos',
      label: p.photo_count === 1 ? '1 foto' : `${p.photo_count} fotos`,
      // Multimedia = photos or video: only warn when there is neither.
      tone: p.photo_count > 0 ? 'ok' : p.has_video ? 'neutral' : 'warn',
    },
    { key: 'video', label: p.has_video ? 'Vídeo' : 'Sin vídeo', tone: p.has_video ? 'ok' : 'neutral' },
    { key: 'feedback', label: p.has_feedback ? 'Feedback' : 'Sin feedback', tone: p.has_feedback ? 'ok' : 'warn' },
    {
      key: 'stars',
      label: p.estrellas === null ? 'Sin estrellas' : `${p.estrellas} ★`,
      tone: p.estrellas === null ? 'warn' : 'ok',
    },
    { key: 'estado', label: ESTADO_LABEL[p.estado], tone: 'neutral' },
  ];
}
