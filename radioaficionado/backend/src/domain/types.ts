import type { Parte } from './temario';

export const ESTADOS = ['borrador', 'verificada', 'dudosa', 'retirada'] as const;
export type Estado = (typeof ESTADOS)[number];

export const MODOS = ['simulacro', 'parte', 'practica', 'repaso'] as const;
export type Modo = (typeof MODOS)[number];

export const MOTIVOS = ['respuesta_incorrecta', 'enunciado_confuso', 'normativa_derogada', 'duplicada', 'otro'] as const;
export type Motivo = (typeof MOTIVOS)[number];

export interface Opcion {
  id: number;
  texto: string;
}

/** What is written: options in their original order and the index of the right one (interchange format). */
export interface PreguntaDatos {
  clave: string | null;
  parte: Parte;
  tema: string;
  enunciado: string;
  imagen: string | null;
  opciones: string[];
  correcta: number;
  explicacion: string;
  fuente: string;
  url: string | null;
  referencia: string | null;
  /** YYYY-MM-DD */
  fecha: string;
  estado: Estado;
  nota: string | null;
}

/** What is stored: the right answer is an option id, never a position. */
export interface Pregunta extends Omit<PreguntaDatos, 'opciones' | 'correcta'> {
  id: number;
  opciones: Opcion[];
  correctaId: number;
}

/** Verified question with what the user has done with it so far. */
export interface Candidata {
  id: number;
  parte: Parte;
  tema: string;
  vistas: number;
  fallos: number;
  enRepaso: boolean;
  ultimaAt: Date | null;
}

/** Frozen copy shown in the test and in its results; later edits of the question never reach it. */
export interface Snapshot {
  enunciado: string;
  imagen: string | null;
  /** In the order they were presented. */
  opciones: Opcion[];
  correctaId: number;
  explicacion: string;
  fuente: string;
  url: string | null;
  referencia: string | null;
}

export interface TestParte {
  parte: Parte;
  orden: number;
  iniciadaAt: Date | null;
  /** Null in practica/repaso (no timer). */
  limiteAt: Date | null;
  entregadaAt: Date | null;
  aciertos: number | null;
  total: number;
}

export interface TestPregunta {
  parte: Parte;
  /** 1..N in the whole test. */
  orden: number;
  preguntaId: number;
  tema: string;
  correctaId: number;
  opcionIds: number[];
  elegidaId: number | null;
  acertada: boolean | null;
  respondidaAt: Date | null;
}

/** Test without the texts: all the rules need. */
export interface Test {
  id: number;
  usuario: string;
  modo: Modo;
  creadoAt: Date;
  terminadoAt: Date | null;
  partes: TestParte[];
  preguntas: TestPregunta[];
}

export type TestResumen = Omit<Test, 'preguntas'> & { contestadas: number };

export interface NuevoTest {
  modo: Modo;
  creadoAt: Date;
  partes: TestParte[];
  preguntas: { parte: Parte; orden: number; preguntaId: number; tema: string; snapshot: Snapshot }[];
}

export interface Progreso {
  vistas: number;
  aciertos: number;
  fallos: number;
  racha: number;
  enRepaso: boolean;
  ultimaAt: Date | null;
}

export interface Reporte {
  id: number;
  preguntaId: number;
  motivo: Motivo;
  comentario: string | null;
  createdAt: Date;
  /** Current state of the question. */
  parte: Parte;
  tema: string;
  enunciado: string;
  estadoPregunta: Estado;
}
