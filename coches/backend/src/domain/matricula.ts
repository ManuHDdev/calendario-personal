const SEPARADORES = /[\s\-\u2010-\u2015]+/g;
const ESPANOLA_ACTUAL = /^(\d{4})([B-DF-HJ-NP-TV-Z]{3})$/;

/**
 * Canonical form of a plate: upper case, no outer blanks, every run of blanks/hyphens collapsed to a single
 * separator. Current Spanish plates always read "1234 BCD". Old provincial or foreign plates keep theirs.
 */
export function normalizarMatricula(texto: string): string {
  const limpia = texto
    .trim()
    .toUpperCase()
    .replace(SEPARADORES, (s) => (/[^\s]/.test(s) ? '-' : ' '))
    .replace(/^[- ]+|[- ]+$/g, '');
  const actual = ESPANOLA_ACTUAL.exec(claveMatricula(limpia));
  return actual ? `${actual[1]} ${actual[2]}` : limpia;
}

/** Identity of a plate, ignoring separators (same expression as the unique index in the schema). */
export function claveMatricula(matricula: string): string {
  return matricula.replace(/[ -]/g, '');
}

export function esMatriculaValida(normalizada: string): boolean {
  return /^[\p{L}\p{N}]+(?:[ -][\p{L}\p{N}]+)*$/u.test(normalizada) && normalizada.length >= 2 && normalizada.length <= 15;
}
