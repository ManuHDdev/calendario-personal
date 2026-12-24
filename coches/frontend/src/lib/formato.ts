import type { Categoria, CocheResumen, Pieza } from '../types';

export const CATEGORIAS: { id: Categoria; nombre: string }[] = [
  { id: 'motor', nombre: 'Motor' },
  { id: 'frenos', nombre: 'Frenos' },
  { id: 'ruedas', nombre: 'Ruedas y suspensión' },
  { id: 'otros', nombre: 'Otros' },
];

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];

/** Today in Europe/Madrid as YYYY-MM-DD (same rule as the backend). */
export function hoyMadrid(ahora: Date = new Date()): string {
  const partes = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(ahora);
  const valor = (tipo: string) => partes.find((p) => p.type === tipo)!.value;
  return `${valor('year')}-${valor('month')}-${valor('day')}`;
}

export function formatearFecha(fecha: string): string {
  const [a, m, d] = fecha.split('-').map(Number);
  return `${d} ${MESES[m - 1]} ${a}`;
}

const agrupar = (entero: string) => entero.replace(/\B(?=(\d{3})+$)/g, '.');

export const formatearKm = (km: number) => `${agrupar(String(km))} km`;

export function formatearCoste(coste: number): string {
  const [entero, decimales] = coste.toFixed(2).split('.');
  return `${agrupar(entero)}${decimales === '00' ? '' : `,${decimales}`} €`;
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Time since a date in calendar terms: "hoy", "hace 5 días", "hace 3 meses", "hace 2 años y 1 mes". */
export function tiempoDesde(fecha: string, hoy: string): string {
  const [a1, m1, d1] = fecha.split('-').map(Number);
  const [a2, m2, d2] = hoy.split('-').map(Number);
  const dias = Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86_400_000);
  if (dias <= 0) return 'hoy';
  if (dias === 1) return 'ayer';
  const finDeMes = d2 === new Date(Date.UTC(a2, m2, 0)).getUTCDate();
  const meses = (a2 - a1) * 12 + (m2 - m1) - (d2 < d1 && !finDeMes ? 1 : 0);
  if (meses < 1) return `hace ${dias} días`;
  if (meses < 12) return `hace ${plural(meses, 'mes', 'meses')}`;
  const resto = meses % 12;
  return `hace ${plural(Math.floor(meses / 12), 'año', 'años')}${resto ? ` y ${plural(resto, 'mes', 'meses')}` : ''}`;
}

/** Second line of a part row: last change, its km and how long ago in time and distance. */
export function resumenUltimo(pieza: Pieza, kmActual: number | null, hoy: string): string {
  const u = pieza.ultimoCambio;
  if (!u) return 'Sin registros';
  const partes = [formatearFecha(u.fecha)];
  if (u.kilometros !== null) partes.push(formatearKm(u.kilometros));
  let hace = tiempoDesde(u.fecha, hoy);
  const recorridos = u.kilometros === null || kmActual === null ? 0 : kmActual - u.kilometros;
  if (recorridos > 0) hace += ` (${formatearKm(recorridos)})`;
  return [...partes, hace].join(' · ');
}

export function textoRecordatorio(p: Pick<Pieza, 'intervaloKm' | 'intervaloMeses'>): string | null {
  const partes: string[] = [];
  if (p.intervaloKm !== null) partes.push(formatearKm(p.intervaloKm));
  if (p.intervaloMeses !== null) {
    partes.push(
      p.intervaloMeses % 12 === 0
        ? plural(p.intervaloMeses / 12, 'año', 'años')
        : plural(p.intervaloMeses, 'mes', 'meses'),
    );
  }
  return partes.length ? `Cada ${partes.join(' o ')}` : null;
}

export function textoProximo(p: Pick<Pieza, 'proximaFecha' | 'proximoKm'>): string | null {
  const partes: string[] = [];
  if (p.proximoKm !== null) partes.push(`a los ${formatearKm(p.proximoKm)}`);
  if (p.proximaFecha !== null) partes.push(`el ${formatearFecha(p.proximaFecha)}`);
  return partes.length ? partes.join(' o ') : null;
}

export function textoAvisos({ vencidas, proximas }: CocheResumen['avisos']): string | null {
  const partes: string[] = [];
  if (vencidas) partes.push(plural(vencidas, 'vencida', 'vencidas'));
  if (proximas) partes.push(plural(proximas, 'próxima', 'próximas'));
  return partes.length ? partes.join(' · ') : null;
}

/** Whole number typed by a person: "123456", "123.456", "123 456". '' -> null; anything else -> NaN. */
export function leerEntero(texto: string): number | null {
  const t = texto.trim();
  if (!t) return null;
  if (!/^\d+$/.test(t) && !/^\d{1,3}([. ]\d{3})+$/.test(t)) return NaN;
  return Number(t.replace(/[. ]/g, ''));
}

/** Money typed the Spanish way: "45", "45,5", "1.234,56"; "45.50" is accepted too. '' -> null; bad -> NaN. */
export function leerCoste(texto: string): number | null {
  const t = texto.replace(/[€\s]/g, '');
  if (!t) return null;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'));
  if (/^\d+([.,]\d{1,2})?$/.test(t)) return Number(t.replace(',', '.'));
  return NaN;
}
