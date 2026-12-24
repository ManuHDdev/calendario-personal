export type Categoria = 'motor' | 'frenos' | 'ruedas' | 'otros';
export type Estado = 'sin_datos' | 'sin_intervalo' | 'al_dia' | 'pronto' | 'vencido';

export interface CocheInput {
  nombre: string;
  matricula: string;
  kilometros: number | null;
  notas: string | null;
}
export interface Coche extends CocheInput {
  id: number;
}
export interface CocheResumen extends Coche {
  avisos: { vencidas: number; proximas: number };
}
export interface CocheDetalle extends Coche {
  piezas: Pieza[];
}

export interface PiezaInput {
  nombre: string;
  categoria: Categoria;
  intervaloKm: number | null;
  intervaloMeses: number | null;
}
export interface Pieza extends PiezaInput {
  id: number;
  cocheId: number;
  ultimoCambio: { id: number; fecha: string; kilometros: number | null } | null;
  estado: Estado;
  proximaFecha: string | null;
  proximoKm: number | null;
}
export interface PiezaDetalle extends Pieza {
  coche: Coche;
  cambios: Cambio[];
}

export interface CambioInput {
  /** YYYY-MM-DD */
  fecha: string;
  kilometros: number | null;
  coste: number | null;
  taller: string | null;
  notas: string | null;
}
export interface Cambio extends CambioInput {
  id: number;
  piezaId: number;
}
