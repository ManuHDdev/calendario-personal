export const CATEGORIAS = ['motor', 'frenos', 'ruedas', 'otros'] as const;
export type Categoria = (typeof CATEGORIAS)[number];

export interface Coche {
  id: number;
  nombre: string;
  matricula: string;
  kilometros: number | null;
  notas: string | null;
}

export interface UltimoCambio {
  id: number;
  /** YYYY-MM-DD */
  fecha: string;
  kilometros: number | null;
}

export interface Pieza {
  id: number;
  cocheId: number;
  nombre: string;
  categoria: Categoria;
  intervaloKm: number | null;
  intervaloMeses: number | null;
  orden: number;
}

export interface PiezaConUltimo extends Pieza {
  ultimoCambio: UltimoCambio | null;
}

export interface Cambio {
  id: number;
  piezaId: number;
  /** YYYY-MM-DD */
  fecha: string;
  kilometros: number | null;
  coste: number | null;
  taller: string | null;
  notas: string | null;
}

export type CocheInput = Omit<Coche, 'id'>;
export type PiezaInput = Omit<Pieza, 'id' | 'cocheId' | 'orden'>;
export type CambioInput = Omit<Cambio, 'id' | 'piezaId'>;
