import { describe, expect, it } from 'vitest';
import { imagenSegura, porcentaje, reloj, urlSegura } from './formato';
import { puedeAdministrar, puedeUsar } from './roles';

describe('formato', () => {
  it('only shows 0:00 when the time is over', () => {
    expect([2_700_000, 60_000, 59_001, 1, 0, -5].map(reloj)).toEqual(['45:00', '1:00', '1:00', '0:01', '0:00', '0:00']);
  });
  it('has no percentage without data', () => {
    expect([porcentaje(0, 0), porcentaje(0, 4), porcentaje(2, 3)]).toEqual([null, 0, 67]);
  });
  it('opens web addresses only', () => {
    expect(urlSegura('https://www.boe.es/x')).toBe('https://www.boe.es/x');
    expect(['javascript:alert(1)', ' data:text/html,x', '', null].map(urlSegura)).toEqual([null, null, null, null]);
    expect(imagenSegura('data:image/png;base64,AA')).not.toBeNull();
    expect(imagenSegura('data:text/html;base64,AA')).toBeNull();
  });
});

describe('roles', () => {
  it('lets guests of the app use it but not manage it', () => {
    expect([puedeUsar(['radioaficionado_invitado']), puedeAdministrar(['radioaficionado_invitado'])]).toEqual([true, false]);
    expect([puedeAdministrar(['radioaficionado_admin']), puedeAdministrar(['admin'])]).toEqual([true, true]);
  });
  it('keeps everyone else out', () => {
    expect(['familia', 'invitado', 'coches_admin'].map((r) => puedeUsar([r]))).toEqual([false, false, false]);
  });
});
