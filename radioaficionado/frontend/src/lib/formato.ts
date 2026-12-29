import type { Estado, Modo, Motivo, Parte } from '../types';

export const NOMBRE_MODO: Record<Modo, string> = {
  simulacro: 'Simulacro completo',
  parte: 'Simulacro de una parte',
  practica: 'Práctica',
  repaso: 'Repaso de fallos',
};
export const NOMBRE_PARTE: Record<Parte, string> = {
  tecnica: 'Electricidad y radioelectricidad',
  normativa: 'Normativa',
};
export const PARTE_CORTA: Record<Parte, string> = { tecnica: 'Electricidad', normativa: 'Normativa' };
export const NOMBRE_ESTADO: Record<Estado, string> = {
  borrador: 'Borrador',
  verificada: 'Verificada',
  dudosa: 'Dudosa',
  retirada: 'Retirada',
};
export const NOMBRE_MOTIVO: Record<Motivo, string> = {
  respuesta_incorrecta: 'La respuesta marcada como correcta no lo es',
  enunciado_confuso: 'El enunciado es confuso',
  normativa_derogada: 'La normativa está derogada',
  duplicada: 'Está repetida',
  otro: 'Otro motivo',
};
export const LETRAS = ['A', 'B', 'C', 'D'];

export const esExamen = (modo: Modo) => modo === 'simulacro' || modo === 'parte';
export const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
export const porcentaje = (aciertos: number, total: number) => (total === 0 ? null : Math.round((aciertos / total) * 100));

/** 2700000 -> "45:00". Rounds up so that 0:00 is only shown when the time is really over. */
export function reloj(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const DIA_HORA = new Intl.DateTimeFormat('es-ES', {
  timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});
const DIA = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short' });
export const fechaHora = (iso: string) => DIA_HORA.format(new Date(iso));
export const fechaCorta = (iso: string) => DIA.format(new Date(iso));

/** Links come from imported data: only web addresses may be opened. */
export const urlSegura = (url: string | null) => (url && /^https?:\/\//i.test(url) ? url : null);
/** Same for images, always rendered through <img>. */
export const imagenSegura = (src: string | null) =>
  src && (/^https:\/\//i.test(src) || /^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,/.test(src)) ? src : null;
