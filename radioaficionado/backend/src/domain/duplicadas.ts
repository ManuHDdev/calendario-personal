import { normalizar, sinAcentos } from './texto';

/** Question reduced to what matters to compare it. */
export interface Comparable {
  enunciado: string;
  opciones: readonly string[];
  /** Index of the right option. */
  correcta: number;
}

export interface Coincidencia<T> {
  item: T;
  tipo: 'duplicada' | 'contradictoria';
  /** 0..1 */
  similitud: number;
}

const VACIAS = new Set(
  ('a al ante con cual cuales cuando de del el ella en entre es esta este esto la las lo los o para por que se ser ' +
    'segun son su sus un una unas uno unos y como si le les ha han sera seria').split(' '),
);

// Swapping one of these for the other changes the question, however alike the rest is.
const OPUESTOS: [RegExp, RegExp][] = [
  [/^seri/, /^paralel/],
  [/^maxim/, /^minim/],
  [/^(aument|increment|sub|crec)/, /^(disminu|reduc|baj|decrec)/],
  [/^mayor/, /^menor/],
  [/^mas$/, /^menos$/],
  [/^superior/, /^inferior/],
  [/^alt[ao]s?$/, /^baj[ao]s?$/],
  [/^(emi(sor|sion|t)|transmi)/, /^(recep|recib)/],
  [/^(tension|voltaj)/, /^(corriente|intensidad)/],
  [/^entrada/, /^salida/],
  [/^positiv/, /^negativ/],
  [/^amplitud/, /^frecuencia/],
  [/^horizontal/, /^vertical/],
  [/^inductiv/, /^capacitiv/],
  [/^(bobina|inductor|inductancia)/, /^(condensador|capacidad|capacitancia)/],
  [/^diurn|^dia$/, /^nocturn|^noche$/],
  [/^primari/, /^secundari/],
  [/^abiert/, /^(cerrad|cortocircuit)/],
  [/^nacional/, /^internacional/],
  [/^leve/, /^(muy|grave)/],
  [/^grave/, /^(leve|muy)/],
  [/^permit/, /^prohib/],
  [/^obligatori/, /^(voluntari|opcional|optativ)/],
  [/^antes$/, /^despues$/],
];

const NEGACION = /\b(no|nunca|jamas|excepto|salvo|incorrect\w*|fals[ao]s?|erroneas?|erroneos?)\b/;

const UNIDAD = /^(da|[cpnuµmkMGT])?(w|hz|v|a|f|h|ohmios|ohmio|ohm|ω|m|s|c|bd|bit|va|j)$/i;
// The sign only counts at the start of a number, not in a range ("144-146") or a call sign ("EA-5").
const RE_NUMERO = /(?:(?<![\p{L}\p{N}.,)]\s?)([-−–])\s?)?(\d+(?:[.,]\d+)*)\s*(%|º|°|[\p{L}µ]+)?/gu;

function valorNumero(t: string): string {
  const s = /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t.replace(',', '.');
  return Number.isNaN(Number(s)) ? s : String(Number(s));
}

function normalizarUnidad(u: string | undefined): string {
  if (!u || u === 'a') return ''; // "de 144 a 146"
  if (u === '%' || /^db/i.test(u)) return u.toLowerCase();
  const m = UNIDAD.exec(u);
  if (!m) return ''; // an ordinary word: "2 condensadores"
  const base = m[2].toLowerCase().replace(/^(ohmios?|ohm|ω)$/, 'ohm');
  // Case only matters between mega and milli; "mhz" can only mean megahertz.
  const prefijo = m[1] ?? '';
  if (prefijo === 'M' || (/^m$/i.test(prefijo) && base === 'hz')) return `mega${base}`;
  return prefijo.toLowerCase().replace('µ', 'u') + base;
}

/** Sorted numbers with their unit: "1.000 kHz" -> "1000khz". */
export function firmaNumerica(texto: string): string {
  // NFKC turns the ohm and micro signs into the Greek letters.
  return [...texto.normalize('NFKC').replace(/μ/g, 'µ').matchAll(RE_NUMERO)]
    .map((m) => (m[1] ? '-' : '') + valorNumero(m[2]) + normalizarUnidad(m[3]))
    .sort()
    .join('|');
}

/** Acronyms, class letters and codes ("QRM", "EA5", "clase B"): they name different things when they differ. */
function codigosDe(texto: string): Set<string> {
  const palabras = sinAcentos(texto).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (palabras.length > 3 && palabras.every((p) => p === p.toUpperCase())) return new Set(); // text all in capitals
  return new Set(
    palabras.filter((p, i) => /^[A-Z]{2,}\d*$/.test(p) || /^(?=.*\d)(?=.*[A-Za-z])[A-Za-z0-9]+$/.test(p) || (i > 0 && /^[A-Z]$/.test(p)))
      .map((p) => p.toUpperCase()),
  );
}

const palabrasClave = (norm: string) => new Set(norm.split(' ').filter((p) => p && !VACIAS.has(p)).map((p) => p.replace(/(es|s)$/, '')));

function trigramas(norm: string): Set<string> {
  const t = ` ${norm} `;
  const r = new Set<string>();
  for (let i = 0; i + 3 <= t.length; i++) r.add(t.slice(i, i + 3));
  return r;
}

function comunes<T>(a: Set<T>, b: Set<T>): number {
  const [menor, mayor] = a.size <= b.size ? [a, b] : [b, a];
  let n = 0;
  for (const x of menor) if (mayor.has(x)) n++;
  return n;
}
const dice = <T>(a: Set<T>, b: Set<T>) => (a.size + b.size === 0 ? 1 : (2 * comunes(a, b)) / (a.size + b.size));
function sobran(a: Set<string>, b: Set<string>): boolean {
  for (const x of a) if (!b.has(x)) return true;
  return false;
}

interface HuellaOpcion {
  /** Without spaces, case or accents, but with its symbols: tells "V/R" from "V·R". */
  literal: string;
  norm: string;
  tri: Set<string>;
  numeros: string;
  codigos: Set<string>;
  negada: boolean;
}
interface Huella {
  tri: Set<string>;
  claves: Set<string>;
  polos: Map<string, number[]>;
  codigos: Set<string>;
  /** Numbers and polarity have to be the same: used as the bucket key. */
  cubo: string;
  opciones: HuellaOpcion[];
  correcta: number;
}

function huella(p: Comparable): Huella {
  const norm = normalizar(p.enunciado);
  const claves = palabrasClave(norm);
  return {
    tri: trigramas(norm),
    claves,
    polos: polosDe(claves),
    codigos: codigosDe(p.enunciado),
    cubo: `${NEGACION.test(norm) ? 'no' : 'si'}|${firmaNumerica(p.enunciado)}`,
    opciones: p.opciones.map((o) => {
      const n = normalizar(o);
      const literal = sinAcentos(o).toLowerCase().replace(/\s+|\.$/g, '');
      return { literal, norm: n, tri: trigramas(n), numeros: firmaNumerica(o), codigos: codigosDe(o), negada: NEGACION.test(n) };
    }),
    correcta: p.correcta,
  };
}

const OPERADOR = /[+*/·×÷<>=√^²³-]/;

function similitudOpcion(a: HuellaOpcion, b: HuellaOpcion): number {
  if (a.numeros !== b.numeros || a.negada !== b.negada) return 0;
  if (a.literal === b.literal) return 1;
  if (a.norm === b.norm) return OPERADOR.test(a.literal) || OPERADOR.test(b.literal) ? 0.5 : 0.98;
  if (sobran(a.codigos, b.codigos) && sobran(b.codigos, a.codigos)) return 0;
  return dice(a.tri, b.tri);
}

/** Best pairing of both option sets in any order (greedy): mean similarity and partner of each option of `a`. */
function emparejar(a: HuellaOpcion[], b: HuellaOpcion[]) {
  const pares = a
    .flatMap((x, i) => b.map((y, j) => ({ i, j, s: similitudOpcion(x, y) })))
    .sort((p, q) => q.s - p.s);
  const pareja = new Map<number, { j: number; s: number }>();
  const usadas = new Set<number>();
  for (const { i, j, s } of pares) {
    if (pareja.has(i) || usadas.has(j)) continue;
    pareja.set(i, { j, s });
    usadas.add(j);
  }
  const suma = [...pareja.values()].reduce((t, p) => t + p.s, 0);
  return { media: suma / Math.max(a.length, b.length, 1), pareja };
}

/** Sides of OPUESTOS a word is on: +n and -n are opposite. */
function polosDe(claves: Set<string>): Map<string, number[]> {
  const r = new Map<string, number[]>();
  for (const p of claves) {
    const polos = OPUESTOS.flatMap(([x, y], i) => [...(x.test(p) ? [i + 1] : []), ...(y.test(p) ? [-(i + 1)] : [])]);
    if (polos.length) r.set(p, polos);
  }
  return r;
}

/** One question has a word where the other has its opposite. */
function opuestas(a: Huella, b: Huella): boolean {
  for (const [p, polos] of a.polos) {
    if (b.claves.has(p)) continue;
    for (const [q, otros] of b.polos) if (!a.claves.has(q) && polos.some((x) => otros.includes(-x))) return true;
  }
  return false;
}

const UMBRAL_ENUNCIADO = 0.68;
const UMBRAL_OPCIONES = 0.7;
/** Different right answers only contradict each other if the question is practically the same one. */
const UMBRAL_CONTRADICCION = 0.85;

function comparar(a: Huella, b: Huella, simTri: number): Omit<Coincidencia<never>, 'item'> | null {
  const enunciado = Math.max(simTri, dice(a.claves, b.claves));
  if (enunciado < UMBRAL_ENUNCIADO) return null;
  if (sobran(a.codigos, b.codigos) && sobran(b.codigos, a.codigos)) return null;
  if (opuestas(a, b)) return null;
  const { media, pareja } = emparejar(a.opciones, b.opciones);
  if (media < UMBRAL_OPCIONES) return null;
  const similitud = Math.round(((enunciado + media) / 2) * 100) / 100;
  const buena = pareja.get(a.correcta);
  if (buena && buena.j === b.correcta && buena.s >= 0.5) return { tipo: 'duplicada', similitud };
  if (dice(a.claves, b.claves) < UMBRAL_CONTRADICCION || media < 0.9) return null;
  return { tipo: 'contradictoria', similitud };
}

/**
 * Finds repeated questions. An inverted index of trigrams gives the similarity of the statement against the
 * whole bank in one pass, so 500 questions against 1500 take well under a second.
 */
export class IndiceDuplicadas<T> {
  private readonly entradas: { item: T; h: Huella }[] = [];
  private readonly cubos = new Map<string, { ids: number[]; porTrigrama: Map<string, number[]> }>();

  anadir(p: Comparable, item: T): void {
    const h = huella(p);
    const id = this.entradas.push({ item, h }) - 1;
    let cubo = this.cubos.get(h.cubo);
    if (!cubo) this.cubos.set(h.cubo, (cubo = { ids: [], porTrigrama: new Map() }));
    cubo.ids.push(id);
    for (const t of h.tri) {
      const lista = cubo.porTrigrama.get(t);
      if (lista) lista.push(id);
      else cubo.porTrigrama.set(t, [id]);
    }
  }

  /** Every match, best first; real duplicates before contradictions. */
  buscar(p: Comparable): Coincidencia<T>[] {
    const h = huella(p);
    const cubo = this.cubos.get(h.cubo);
    if (!cubo) return [];
    const compartidos = new Uint16Array(this.entradas.length);
    for (const t of h.tri) for (const id of cubo.porTrigrama.get(t) ?? []) compartidos[id]++;
    const res: Coincidencia<T>[] = [];
    for (const id of cubo.ids) {
      const otra = this.entradas[id];
      const simTri = (2 * compartidos[id]) / (h.tri.size + otra.h.tri.size);
      if (simTri < 0.35) continue;
      const r = comparar(h, otra.h, simTri);
      if (r) res.push({ item: otra.item, ...r });
    }
    return res.sort((a, b) => Number(b.tipo === 'duplicada') - Number(a.tipo === 'duplicada') || b.similitud - a.similitud);
  }
}
