// The only definition of parts and topics (annex II of Orden IET/1311/2013). Served to the UI by GET /temas.
export const PARTES = ['tecnica', 'normativa'] as const;
export type Parte = (typeof PARTES)[number];

export interface Tema {
  id: string;
  parte: Parte;
  nombre: string;
}

export const NOMBRE_PARTE: Record<Parte, string> = {
  tecnica: 'Electricidad y radioelectricidad',
  normativa: 'Normativa',
};

const temas = (parte: Parte, prefijo: string, nombres: string[]): Tema[] =>
  nombres.map((nombre, i) => ({ id: `${prefijo}${i + 1}`, parte, nombre }));

export const TEMAS: readonly Tema[] = [
  ...temas('tecnica', 't', [
    'Teoría de la electricidad, electromagnetismo y radio',
    'Componentes',
    'Circuitos',
    'Receptores',
    'Transmisores',
    'Antenas y líneas de transmisión',
    'Propagación',
    'Medidas',
    'Interferencia e inmunidad',
    'Seguridad',
  ]),
  ...temas('normativa', 'n', [
    'Alfabeto fonético internacional',
    'Código Q',
    'Abreviaturas',
    'Socorro, urgencia, seguridad y bandas atribuidas',
    'Distintivos de llamada',
    'Planes de bandas de la IARU',
    'Responsabilidad social y procedimientos operativos',
    'Reglamentación nacional e internacional',
    'Inspección y régimen sancionador',
  ]),
];

const porId = new Map(TEMAS.map((t) => [t.id, t]));
export const temaPorId = (id: string): Tema | undefined => porId.get(id);

/** Rules of the real exam. */
export const EXAMEN = { preguntasPorParte: 30, minutosPorParte: 45, aciertosParaAprobar: 15 } as const;
/** "Listo para pedir fecha": the last N complete mocks with at least M right in both parts. */
export const LISTO = { simulacros: 5, aciertos: 25 } as const;
/** Right answers in a row that take a question out of the review. */
export const RACHA_PARA_RETIRAR = 3;
