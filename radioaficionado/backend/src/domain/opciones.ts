import { sinAcentos } from './texto';
import { barajar, type Rng } from './seleccion';

// Options that talk about other options. Texts are matched lowercase, without accents, quotes or final dot.
const CIERRE = '(son|es|serian?|estan?)( todas| ambas)? (correct|ciert|verdader|valid|fals|incorrect|posible)\\w*';
const NOMBRE = '(respuestas?|opcion(es)?|afirmaciones|contestaciones|propuestas|alternativas)';

/** "Todas/ninguna de las anteriores" and the like: fine at the end, whatever the order of the rest. */
const TODAS_NINGUNA = [
  /^(todas|todos|ninguna|ninguno|cualquiera|nada|todo|ningun[ao] otr[ao])( ell[ao]s)?$/,
  /^(son|es) (correct|ciert|verdader|valid|fals)\w* (todas|todos|ninguna|cualquiera)\b/,
  new RegExp(`^(todas|todos|ninguna|ninguno|cualquiera)( (de )?(las|los|ellas|ellos|estas|estos))?( (otras?|tres|cuatro|demas))*( ${NOMBRE})?( (anterior(es)?|precedentes|citad[ao]s|mencionad[ao]s|indicad[ao]s))*( ${NOMBRE})?( ${CIERRE})?$`),
  /\b(todas|todos|ninguna|ninguno|cualquiera|nada|todo)\b.*\b(l[ao]s?|estas|respuestas|opciones|lo) (tres |otr[ao]s )?(anterior(es)?|precedentes)\b/,
  /^(todo|nada|ningun[ao]) (de )?(lo |las |los )?(anterior(es)?|dicho|expuesto|otras?)\b/,
  new RegExp(`^l[ao]s (otr[ao]s )?(tres|cuatro)( ${NOMBRE})?( anteriores)?( ${CIERRE})?$`),
  new RegExp(`^(las|los)( ${NOMBRE})? anteriores ${CIERRE}$`),
];

const LETRA = '[a-d]';
const L_SUELTA = `(la |las |el )?(${NOMBRE} )?${LETRA}\\)?`;
const ORDINAL = '(primer[oa]?s?|segund[oa]s?|tercer[oa]?s?|cuart[oa]s?|ultim[oa]s?|anterior(es)?|siguientes?)';

/** Any other reference to a position or a letter: the whole question keeps its original order. */
const POSICIONAL = [
  // "a) y c)", "a) y b) son correctas" anywhere
  new RegExp(`(^|[^a-z])\\(?${LETRA}\\)\\s*(y|e|o|u|ni|,)\\s*(la |las )?\\(?${LETRA}(\\)|\\b)`),
  // "A y B", "A, B y C", "solo la a y la c", "tanto a como b son ciertas" as the whole option
  new RegExp(`^(solo |solamente |unicamente |tanto |ambas |ni |son correctas |son ciertas |es correcta )*${L_SUELTA}(, ?${L_SUELTA})*( ?(y|e|o|ni|como) ${L_SUELTA})?( (a la vez|${CIERRE}))?$`),
  // "la respuesta b es correcta", "opciones a y b"
  new RegExp(`\\b(respuestas?|opcion(es)?)\\s+${LETRA}(\\)|,|$|\\s+(y|e|o|son|es)\\b)`),
  // "las dos primeras", "la primera y la tercera son correctas", "las dos anteriores"
  new RegExp(`^(solo |solamente |unicamente )?(las|los|la|el) (dos |tres )?(${NOMBRE} )?${ORDINAL}( (dos|tres))?( ${NOMBRE})?( (y|o) (la |las |el |los )?${ORDINAL}( ${NOMBRE})?)*( ${CIERRE})?$`),
  new RegExp(`\\b${NOMBRE} ${ORDINAL}\\b`),
  // "ambas respuestas", "las dos son correctas"
  new RegExp(`^(ambas|ambos|las dos|los dos)( ${NOMBRE})?( anteriores)?( ${CIERRE})?( a la vez)?$`),
];

const preparar = (t: string) =>
  sinAcentos(t)
    .toLowerCase()
    .replace(/["'«»“”‘’]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.;:]+$/, '')
    .trim();

export function tipoReferencia(texto: string): 'todas_ninguna' | 'posicional' | null {
  const t = preparar(texto);
  if (TODAS_NINGUNA.some((re) => re.test(t))) return 'todas_ninguna';
  // A lone letter ("A") is a real answer (classes, call signs), not a reference.
  if (/^\(?[a-d]\)?$/.test(t)) return null;
  return POSICIONAL.some((re) => re.test(t)) ? 'posicional' : null;
}

/** Order in which to present the options, as indexes of `textos`. */
export function ordenOpciones(textos: readonly string[], rng: Rng): number[] {
  const original = textos.map((_, i) => i);
  const referencias = original.filter((i) => tipoReferencia(textos[i]) !== null);
  if (referencias.length === 0) return barajar(original, rng);
  const ultima = textos.length - 1;
  if (referencias.length === 1 && referencias[0] === ultima && tipoReferencia(textos[ultima]) === 'todas_ninguna') {
    return [...barajar(original.slice(0, ultima), rng), ultima];
  }
  return original;
}
