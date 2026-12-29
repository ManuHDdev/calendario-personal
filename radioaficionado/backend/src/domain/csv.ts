// Small RFC 4180 reader/writer. Spreadsheets in Spanish use ';', so that is what we write; we read , ; and tab.

const DELIMITADORES = [';', ',', '\t'] as const;

/** Most frequent delimiter of the header line, outside quotes. */
function detectarDelimitador(texto: string): string {
  const cuenta = new Map<string, number>(DELIMITADORES.map((d) => [d, 0]));
  let comillas = false;
  for (const c of texto) {
    if (c === '"') comillas = !comillas;
    else if (!comillas && (c === '\n' || c === '\r')) break;
    else if (!comillas && cuenta.has(c)) cuenta.set(c, cuenta.get(c)! + 1);
  }
  return [...cuenta].sort((a, b) => b[1] - a[1])[0][0];
}

export interface FilaCsv {
  /** Line of the file where the row starts (1 = header). */
  linea: number;
  celdas: string[];
}

/** Throws when a quoted field is never closed. Blank lines are skipped. */
export function leerCsv(entrada: string): FilaCsv[] {
  const texto = entrada.replace(/^\ufeff/, '');
  const delimitador = detectarDelimitador(texto);
  const filas: FilaCsv[] = [];
  let celdas: string[] = [];
  let celda = '';
  let comillas = false;
  let entrecomillada = false;
  let linea = 1;
  let inicio = 1;

  const cerrarCelda = () => {
    celdas.push(celda);
    celda = '';
    entrecomillada = false;
  };
  const cerrarFila = () => {
    cerrarCelda();
    if (celdas.some((c) => c.trim() !== '')) filas.push({ linea: inicio, celdas });
    celdas = [];
  };

  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (c === '\n' || (c === '\r' && texto[i + 1] !== '\n')) linea++;
    if (comillas) {
      if (c !== '"') celda += c;
      else if (texto[i + 1] === '"') {
        celda += '"';
        i++;
      } else comillas = false;
    } else if (c === '"' && celda.trim() === '' && !entrecomillada) {
      celda = '';
      comillas = true;
      entrecomillada = true;
    } else if (c === delimitador) cerrarCelda();
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') {
        i++;
        linea++;
      }
      cerrarFila();
      inicio = linea;
    } else celda += c;
  }
  if (comillas) throw new Error(`Hay unas comillas sin cerrar en la fila que empieza en la línea ${inicio}`);
  if (celda !== '' || celdas.length > 0) cerrarFila();
  return filas;
}

// A cell starting with one of these is run as a formula by spreadsheets. It gets an apostrophe in front, which
// the import removes. Cells that already start with apostrophes before such a character get one more, so the
// round trip is exact.
const FORMULA = /^'*[=+\-@\t\r]/;
const PROTEGIDA = /^'+[=+\-@\t\r]/;
export const protegerCelda = (t: string) => (FORMULA.test(t) ? `'${t}` : t);
export const desprotegerCelda = (t: string) => (PROTEGIDA.test(t) ? t.slice(1) : t);

export function escribirCsv(filas: readonly (readonly string[])[], delimitador = ';'): string {
  const campo = (t: string) => {
    const v = protegerCelda(t);
    return /[",;\t\r\n]|^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  return `\ufeff${filas.map((f) => f.map(campo).join(delimitador)).join('\r\n')}\r\n`;
}
