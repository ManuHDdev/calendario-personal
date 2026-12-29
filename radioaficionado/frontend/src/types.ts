export type Parte = 'tecnica' | 'normativa';
export type Modo = 'simulacro' | 'parte' | 'practica' | 'repaso';
export type Estado = 'borrador' | 'verificada' | 'dudosa' | 'retirada';
export type Motivo = 'respuesta_incorrecta' | 'enunciado_confuso' | 'normativa_derogada' | 'duplicada' | 'otro';

export interface Temario {
  examen: { preguntasPorParte: number; minutosPorParte: number; aciertosParaAprobar: number };
  partes: { id: Parte; nombre: string; temas: { id: string; nombre: string; verificadas: number }[] }[];
}

export interface TestParte {
  parte: Parte;
  nombre: string;
  orden: number;
  estado: 'pendiente' | 'en_curso' | 'entregada';
  limiteAt: string | null;
  restanteMs: number | null;
  entregadaAt: string | null;
  total: number;
  /** Only when the whole test is over. */
  aciertos?: number;
  /** Null in practica/repaso. */
  aprobada?: boolean | null;
}

export interface TestResumen {
  id: number;
  modo: Modo;
  creadoAt: string;
  terminadoAt: string | null;
  contestadas: number;
  partes: TestParte[];
  aprobado?: boolean | null;
}
export interface TestActivo extends TestResumen {
  totalPreguntas: number;
  ahora: string;
}

export interface Opcion {
  id: number;
  texto: string;
}
export interface Correccion {
  correctaId: number;
  acertada: boolean;
  explicacion: string;
  fuente: string;
  url: string | null;
  referencia: string | null;
}
export interface PreguntaTest {
  n: number;
  parte: Parte;
  tema: string;
  preguntaId: number;
  enunciado: string;
  imagen: string | null;
  opciones: Opcion[];
  elegidaId: number | null;
  correccion?: Correccion;
}
export interface Test extends TestResumen {
  /** Server time when it answered. */
  ahora: string;
  preguntas: PreguntaTest[];
}

export type NuevoTest =
  | { modo: 'simulacro' }
  | { modo: 'parte'; parte: Parte }
  | { modo: 'practica'; temas: string[]; numero: number }
  | { modo: 'repaso'; numero: number };

export interface RespuestaGuardada {
  n: number;
  elegidaId: number | null;
  ahora: string;
  restanteMs?: number;
  correccion?: Correccion;
  terminado?: boolean;
}

export interface Progreso {
  listo: { listo: boolean; cumplen: number; necesarios: number; aciertos: number };
  partes: { id: Parte; nombre: string; corregidas: number; aciertos: number }[];
  temas: { id: string; parte: Parte; nombre: string; corregidas: number; aciertos: number }[];
  /** Oldest first. */
  simulacros: { id: number; fecha: string; aciertos: Record<Parte, number> }[];
  repaso: Record<Parte, number>;
}

// ── Administration ─────────────────────────────────────────
export interface PreguntaBase {
  clave: string | null;
  parte: Parte;
  tema: string;
  enunciado: string;
  imagen: string | null;
  explicacion: string;
  fuente: string;
  url: string | null;
  referencia: string | null;
  /** YYYY-MM-DD */
  fecha: string;
  estado: Estado;
  nota: string | null;
}
export interface Pregunta extends PreguntaBase {
  id: number;
  opciones: Opcion[];
  correctaId: number;
}
export interface PreguntaInput extends PreguntaBase {
  opciones: string[];
  correcta: number;
}
export interface Similar {
  origen: 'banco' | 'archivo';
  ref: number;
  clave: string | null;
  estado: Estado;
  enunciado: string;
  similitud: number;
}
export interface Filtro {
  parte: string;
  tema: string;
  estado: string;
  fuente: string;
  texto: string;
}
interface Recuento {
  total: number;
  estados: Record<Estado, number>;
}
export interface Resumen extends Recuento {
  partes: (Recuento & { id: Parte; nombre: string })[];
  temas: (Recuento & { id: string; parte: Parte; nombre: string })[];
  fuentes: (Recuento & { fuente: string })[];
  reportesAbiertos: number;
}
export interface Reporte {
  id: number;
  preguntaId: number;
  motivo: Motivo;
  comentario: string | null;
  createdAt: string;
  parte: Parte;
  tema: string;
  enunciado: string;
  estadoPregunta: Estado;
}
export type Formato = 'json' | 'csv';
export interface FilaImportada {
  fila: number;
  resultado: 'valida' | 'duplicada' | 'contradictoria' | 'error';
  parte: string | null;
  tema: string | null;
  enunciado: string;
  estado: Estado | null;
  mensajes: string[];
  similar: Similar | null;
}
export interface RecuentoImportacion {
  total: number;
  validas: number;
  duplicadas: number;
  contradictorias: number;
  errores: number;
}
export type Previa = RecuentoImportacion & { filas: FilaImportada[] };
