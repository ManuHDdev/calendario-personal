import { describe, expect, it } from 'vitest';
import { bancoGenerado, rngDe } from '../testing/fabrica';
import { firmaNumerica, IndiceDuplicadas, type Comparable } from './duplicadas';

const p = (enunciado: string, opciones: string[], correcta = 0): Comparable => ({ enunciado, opciones, correcta });
const tipo = (a: Comparable, b: Comparable) => {
  const i = new IndiceDuplicadas<number>();
  i.anadir(a, 1);
  return i.buscar(b)[0]?.tipo ?? null;
};
const UNIDADES = ['Ohmio', 'Voltio', 'Amperio', 'Vatio'];
const base = p('¿Cuál es la unidad de medida de la resistencia eléctrica?', UNIDADES);

describe('repeated questions', () => {
  it.each([
    ['same text', p('¿Cuál es la unidad de medida de la resistencia eléctrica?', UNIDADES)],
    ['case, accents and punctuation', p('Cual es la unidad de medida de la RESISTENCIA electrica:', ['ohmio.', 'VOLTIO', 'amperio', 'vatio'])],
    ['options in another order', p('¿Cuál es la unidad de medida de la resistencia eléctrica?', ['Vatio', 'Amperio', 'Ohmio', 'Voltio'], 2)],
    ['reworded', p('La unidad de medida de la resistencia eléctrica es:', UNIDADES)],
    ['one wrong option changed', p('¿Cuál es la unidad de medida de la resistencia eléctrica?', ['Ohmio', 'Voltio', 'Amperio', 'Culombio'])],
  ])('%s', (_n, otra) => expect(tipo(base, otra)).toBe('duplicada'));

  it('same question with another right answer is a contradiction', () => {
    expect(tipo(base, { ...base, correcta: 1 })).toBe('contradictoria');
    expect(tipo(base, p(base.enunciado, ['Vatio', 'Amperio', 'Ohmio', 'Voltio'], 0))).toBe('contradictoria');
  });

  const W = ['10 W', '20 W', '40 W', '80 W'];
  it.each([
    ['numbers', p('¿Qué potencia disipa una resistencia de 10 Ω a 20 V?', W, 2), p('¿Qué potencia disipa una resistencia de 20 Ω a 20 V?', W, 1)],
    ['units', p('¿Qué longitud de onda corresponde a 10 MHz?', W), p('¿Qué longitud de onda corresponde a 10 kHz?', W)],
    ['mW and MW', p('¿Cuánto son 5 mW en la salida?', W), p('¿Cuánto son 5 MW en la salida?', W)],
    ['polarity', p('Señale la afirmación que es correcta sobre las antenas', UNIDADES), p('Señale la afirmación que no es correcta sobre las antenas', UNIDADES)],
    ['correct/incorrect', p('Indique la respuesta correcta sobre la ionosfera', UNIDADES), p('Indique la respuesta incorrecta sobre la ionosfera', UNIDADES)],
    ['series/parallel', p('¿Cuánto vale la resistencia de dos resistencias iguales en serie?', UNIDADES), p('¿Cuánto vale la resistencia de dos resistencias iguales en paralelo?', UNIDADES, 1)],
    ['Q codes with the same options', p('¿Qué significa el código QRM?', UNIDADES), p('¿Qué significa el código QRN?', UNIDADES, 1)],
    ['letters', p('¿Cómo se deletrea la letra M en el alfabeto fonético?', UNIDADES), p('¿Cómo se deletrea la letra N en el alfabeto fonético?', UNIDADES, 1)],
    ['another object, same options', p('¿Qué magnitud mide un amperímetro?', UNIDADES), p('¿Qué magnitud mide un voltímetro?', UNIDADES, 1)],
    ['generic stems', p('Señale la respuesta correcta', UNIDADES), p('Señale la respuesta correcta', ['Yagi', 'Dipolo', 'Vertical', 'Parabólica'])],
    ['generic stems, numeric options', p('La respuesta correcta es:', ['1 W', '2 W', '3 W', '4 W']), p('La respuesta correcta es:', ['5 W', '6 W', '7 W', '8 W'])],
  ])('not repeated: %s', (_n, a, b) => {
    expect(tipo(a, b)).toBeNull();
    expect(tipo(b, a)).toBeNull();
  });

  it('does not mix up options that only differ in a sign or an operator', () => {
    const db = p('¿Qué significa duplicar la potencia?', ['-3 dB', '+3 dB', '-6 dB', '+6 dB'], 1);
    expect(tipo(db, { ...db, opciones: ['+6 dB', '+3 dB', '-3 dB', '-6 dB'] })).toBe('duplicada');
    const ohm = p('La ley de Ohm se expresa como', ['I = V·R', 'I = V/R', 'I = R/V', 'I = V+R'], 1);
    expect(tipo(ohm, { ...ohm, opciones: ['I = V/R', 'I = V·R', 'I = V+R', 'I = R/V'], correcta: 0 })).toBe('duplicada');
    expect(tipo(ohm, { ...ohm, correcta: 0 })).toBe('contradictoria');
  });

  it('reads numbers with Spanish format and units', () => {
    expect(firmaNumerica('3,5 MHz y 1.000 kHz')).toBe(firmaNumerica('1000 khz, 3.5 Mhz'));
    expect(firmaNumerica('10 Ω')).toBe(firmaNumerica('10 ohmios'));
    expect(firmaNumerica('10 \u2126')).toBe(firmaNumerica('10 \u03a9'));
    expect(firmaNumerica('144-146 MHz')).toBe(firmaNumerica('de 144 a 146 MHz'));
    expect(firmaNumerica('-3 dB')).not.toBe(firmaNumerica('3 dB'));
  });

  it('checks 500 questions against 1500 quickly', () => {
    const rng = rngDe(2);
    // A vocabulary of 600 words, like a real bank.
    const silabas = 'an te na li ne a on da co rrien re cep tor fil tro ban rui do mo du la por ta im pe dan cia'.split(' ');
    const silaba = () => silabas[Math.floor(rng() * silabas.length)];
    const palabras = Array.from({ length: 600 }, () => silaba() + silaba() + silaba());
    const frase = (n: number) => Array.from({ length: n }, () => palabras[Math.floor(rng() * palabras.length)]).join(' ');
    const banco = Array.from({ length: 2000 }, () => p(frase(12), [frase(4), frase(4), frase(4), frase(4)]));
    const indice = new IndiceDuplicadas<number>();
    const t0 = performance.now();
    banco.slice(0, 1500).forEach((q, i) => indice.anadir(q, i));
    banco.slice(1500).forEach((q) => indice.buscar(q));
    expect(performance.now() - t0).toBeLessThan(4000);
  });
});
