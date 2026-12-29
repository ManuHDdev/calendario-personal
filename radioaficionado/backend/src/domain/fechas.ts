// Dates are plain YYYY-MM-DD strings everywhere; Date is only used in UTC for calendar arithmetic, so no
// time zone can shift a day.
const RE_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

function aUtc(fecha: string): number {
  const [a, m, d] = fecha.split('-').map(Number);
  return Date.UTC(a, m - 1, d);
}

export function esFechaValida(fecha: string): boolean {
  const m = RE_FECHA.exec(fecha);
  if (!m || Number(m[1]) < 1900) return false;
  return new Date(aUtc(fecha)).toISOString().slice(0, 10) === fecha;
}

/** Today's date in Europe/Madrid (the containers run in UTC). */
export function hoyMadrid(ahora: Date = new Date()): string {
  const partes = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(ahora);
  const valor = (tipo: string) => partes.find((p) => p.type === tipo)!.value;
  return `${valor('year')}-${valor('month')}-${valor('day')}`;
}

