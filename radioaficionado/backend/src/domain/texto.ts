export const sinAcentos = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Lowercase, no accents, no punctuation, single spaces. */
export const normalizar = (t: string) =>
  sinAcentos(t)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
