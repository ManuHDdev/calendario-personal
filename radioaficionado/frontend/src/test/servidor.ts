import { vi } from 'vitest';

export interface Peticion { metodo: string; ruta: string; cuerpo: unknown }
type Respuesta = unknown | ((p: Peticion) => unknown);

/** Error answer of the fake API. */
export class Fallo {
  constructor(public status: number, public cuerpo: Record<string, unknown> = {}) {}
}
/** The request never arrives. */
export const SIN_RED = new Fallo(0);

/** Replaces fetch: routes are "METHOD /path" without the prefix, and may be changed during the test. */
export function servidor(rutas: Record<string, Respuesta>) {
  const peticiones: Peticion[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    const p: Peticion = { metodo: init.method!, ruta: url.replace('/radioaficionado/api', ''), cuerpo: init.body ? JSON.parse(String(init.body)) : undefined };
    peticiones.push(p);
    const clave = `${p.metodo} ${p.ruta}`;
    const r = rutas[clave] ?? rutas[clave.split('?')[0]];
    if (r === undefined) throw new Error(`Unexpected request: ${clave}`);
    const v = typeof r === 'function' ? await (r as (p: Peticion) => unknown)(p) : r;
    if (v === SIN_RED) throw new TypeError('Failed to fetch');
    if (v instanceof Fallo) return new Response(JSON.stringify(v.cuerpo), { status: v.status });
    return new Response(JSON.stringify(v), { status: 200 });
  }));
  const hechas = (clave: string) => peticiones.filter((p) => `${p.metodo} ${p.ruta}`.startsWith(clave));
  return { rutas, peticiones, hechas };
}
