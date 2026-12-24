import { diasEntre, sumarMeses } from './fechas';
import type { UltimoCambio } from './types';

export type Estado = 'sin_datos' | 'sin_intervalo' | 'al_dia' | 'pronto' | 'vencido';

export const DIAS_AVISO = 30;
export const KM_AVISO = 1000;
/** Short reminders get less notice, or the part would be "pronto" right after changing it. */
const FRACCION_AVISO = 0.2;

const aviso = (maximo: number, intervalo: number) => Math.min(maximo, intervalo * FRACCION_AVISO);

export interface EstadoPieza {
  estado: Estado;
  /** When it is next due by time (YYYY-MM-DD) / by distance; null when that criterion cannot be evaluated. */
  proximaFecha: string | null;
  proximoKm: number | null;
}

interface Entrada {
  ultimoCambio: Pick<UltimoCambio, 'fecha' | 'kilometros'> | null;
  intervaloKm: number | null;
  intervaloMeses: number | null;
  kmActual: number | null;
  hoy: string;
}

/**
 * Status of a part. The time and distance reminders are evaluated separately and the most urgent one wins.
 * By time, the due day itself is still "pronto" and the day after is "vencido"; by distance, reaching the due
 * km is "vencido". `sin_datos`: no change recorded, or only a km reminder and the km needed are unknown.
 */
export function calcularEstado({ ultimoCambio, intervaloKm, intervaloMeses, kmActual, hoy }: Entrada): EstadoPieza {
  if (!ultimoCambio) return { estado: 'sin_datos', proximaFecha: null, proximoKm: null };
  if (intervaloKm === null && intervaloMeses === null) {
    return { estado: 'sin_intervalo', proximaFecha: null, proximoKm: null };
  }

  const proximaFecha = intervaloMeses === null ? null : sumarMeses(ultimoCambio.fecha, intervaloMeses);
  const proximoKm =
    intervaloKm === null || ultimoCambio.kilometros === null ? null : ultimoCambio.kilometros + intervaloKm;

  const dias = proximaFecha === null ? null : diasEntre(hoy, proximaFecha);
  const km = proximoKm === null || kmActual === null ? null : proximoKm - kmActual;

  const diasPronto =
    dias !== null && proximaFecha !== null && dias <= aviso(DIAS_AVISO, diasEntre(ultimoCambio.fecha, proximaFecha));
  const kmPronto = km !== null && intervaloKm !== null && km <= aviso(KM_AVISO, intervaloKm);

  let estado: Estado;
  if (dias === null && km === null) estado = 'sin_datos';
  else if ((dias !== null && dias < 0) || (km !== null && km <= 0)) estado = 'vencido';
  else if (diasPronto || kmPronto) estado = 'pronto';
  else estado = 'al_dia';

  return { estado, proximaFecha, proximoKm };
}

/** Last change = greatest date; same date, the newest id. */
export function ultimoDe<T extends { id: number; fecha: string }>(cambios: T[]): T | null {
  return cambios.reduce<T | null>(
    (u, c) => (!u || c.fecha > u.fecha || (c.fecha === u.fecha && c.id > u.id) ? c : u),
    null,
  );
}
