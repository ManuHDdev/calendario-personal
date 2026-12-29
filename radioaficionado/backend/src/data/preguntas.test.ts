import { describe, expect, it } from 'vitest';
import { IndiceDuplicadas } from '../domain/duplicadas';
import { EXAMEN, PARTES, TEMAS } from '../domain/temario';
import { validarPregunta } from '../domain/validacion';
import { leerSemilla } from '../servicios/semilla';
import archivo from './preguntas.json';

// Checks the shipped bank. Each failure lists every offending question.
const filas = (archivo as { preguntas: { clave?: string }[] }).preguntas;
const verificadas = leerSemilla().filter((p) => p.estado === 'verificada');

describe('data/preguntas.json', () => {
  it('has the current version and every question is valid (also the rules to be verified)', () => {
    expect(archivo.version).toBe(1);
    const problemas = filas.flatMap((p, i) => {
      const r = validarPregunta(p, '');
      return 'errores' in r ? [`${i + 1} ${p.clave}: ${r.errores.join('. ')}`] : [];
    });
    expect(problemas).toEqual([]);
  });

  it('has a unique key in every question', () => {
    const claves = filas.map((p) => p.clave);
    expect(claves.filter((c, i) => !c || claves.indexOf(c) !== i)).toEqual([]);
  });

  it('has no repeated or contradictory questions among the verified ones', () => {
    const indice = new IndiceDuplicadas<string>();
    const problemas: string[] = [];
    for (const p of verificadas) {
      for (const c of indice.buscar(p)) problemas.push(`${p.clave} ~ ${c.item} (${c.tipo}, ${c.similitud})`);
      indice.anadir(p, p.clave!);
    }
    expect(problemas).toEqual([]);
  });

  it('has enough verified questions for a mock and at least four per topic', () => {
    for (const parte of PARTES) {
      expect(verificadas.filter((p) => p.parte === parte).length, parte).toBeGreaterThanOrEqual(EXAMEN.preguntasPorParte);
    }
    const cortos = TEMAS.filter((t) => verificadas.filter((p) => p.tema === t.id).length < 4).map((t) => t.id);
    expect(cortos).toEqual([]);
  });
});
