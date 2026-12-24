import type { Categoria } from './types';

/**
 * Parts every new car starts with. Reminder intervals are left empty on purpose: they depend on the car and
 * must come from its maintenance book, not from a made-up default.
 */
export const PIEZAS_POR_DEFECTO: ReadonlyArray<{ nombre: string; categoria: Categoria }> = [
  { nombre: 'Aceite', categoria: 'motor' },
  { nombre: 'Filtro de aceite', categoria: 'motor' },
  { nombre: 'Filtro de aire', categoria: 'motor' },
  { nombre: 'Filtro de combustible', categoria: 'motor' },
  { nombre: 'Bujías', categoria: 'motor' },
  { nombre: 'Correa de distribución', categoria: 'motor' },
  { nombre: 'Correa de accesorios', categoria: 'motor' },
  { nombre: 'Refrigerante', categoria: 'motor' },
  { nombre: 'Batería', categoria: 'motor' },
  { nombre: 'Pastillas delanteras', categoria: 'frenos' },
  { nombre: 'Pastillas traseras', categoria: 'frenos' },
  { nombre: 'Discos delanteros', categoria: 'frenos' },
  { nombre: 'Discos traseros', categoria: 'frenos' },
  { nombre: 'Líquido de frenos', categoria: 'frenos' },
  { nombre: 'Neumáticos delanteros', categoria: 'ruedas' },
  { nombre: 'Neumáticos traseros', categoria: 'ruedas' },
  { nombre: 'Amortiguadores', categoria: 'ruedas' },
  { nombre: 'Filtro de habitáculo', categoria: 'otros' },
  { nombre: 'Escobillas', categoria: 'otros' },
  { nombre: 'ITV', categoria: 'otros' },
];
