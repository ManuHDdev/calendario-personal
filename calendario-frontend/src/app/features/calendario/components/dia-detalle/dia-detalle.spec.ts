import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { DiaDetalle, DiaDetalleData } from './dia-detalle';
import { EventoResumen } from '../../models/evento-resumen.model';

describe('DiaDetalle', () => {
  let fixture: ComponentFixture<DiaDetalle>;
  let dialogRefSpy: jasmine.SpyObj<MatDialogRef<DiaDetalle>>;
  let routerSpy: jasmine.SpyObj<Router>;

  const TITULO_LARGO =
    'Reunión de planificación trimestral con todo el equipo de producto y diseño en la sede central';

  const eventos: EventoResumen[] = [
    { id: 3, titulo: 'Zeta', fechaInicio: '2026-03-15', fechaFin: null, color: '#ff0000' },
    { id: 1, titulo: TITULO_LARGO, fechaInicio: '2026-03-10', fechaFin: '2026-03-18', color: '#00ff00' },
    { id: 2, titulo: 'Alfa', fechaInicio: '2026-03-15', fechaFin: '2026-03-15', color: '#0000ff' }
  ];

  const crear = async (data: DiaDetalleData) => {
    dialogRefSpy = jasmine.createSpyObj('MatDialogRef', ['close']);
    routerSpy = jasmine.createSpyObj('Router', ['navigate']);
    await TestBed.configureTestingModule({
      imports: [DiaDetalle],
      providers: [
        { provide: MatDialogRef, useValue: dialogRefSpy },
        { provide: Router, useValue: routerSpy },
        { provide: MAT_DIALOG_DATA, useValue: data }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(DiaDetalle);
    fixture.detectChanges();
  };

  const el = () => fixture.nativeElement as HTMLElement;

  describe('con eventos', () => {
    beforeEach(async () => {
      await crear({ fecha: new Date(2026, 2, 15), eventos });
    });

    it('muestra la fecha en español con la primera letra en mayúscula', () => {
      const titulo = el().querySelector('#dia-detalle-titulo')!.textContent!;
      expect(titulo.charAt(0)).toBe(titulo.charAt(0).toUpperCase());
      expect(titulo.toLowerCase()).toContain('domingo');
      expect(titulo.toLowerCase()).toContain('marzo');
      expect(titulo).toContain('15');
    });

    it('muestra el número de eventos', () => {
      expect(el().querySelector('.dia__cuenta')!.textContent!.trim()).toBe('3 eventos');
    });

    it('renderiza todos los eventos con el título completo', () => {
      const titulos = Array.from(el().querySelectorAll('.fila__titulo')).map(t => t.textContent!.trim());
      expect(titulos.length).toBe(3);
      expect(titulos).toContain(TITULO_LARGO);
    });

    it('ordena por fecha de inicio y después por título', () => {
      const titulos = Array.from(el().querySelectorAll('.fila__titulo')).map(t => t.textContent!.trim());
      expect(titulos).toEqual([TITULO_LARGO, 'Alfa', 'Zeta']);
    });

    it('indica el rango solo en eventos de varios días', () => {
      const rangos = el().querySelectorAll('.fila__rango');
      expect(rangos.length).toBe(1);
      expect(rangos[0].textContent).toContain('10');
      expect(rangos[0].textContent).toContain('18');
    });

    it('abrir un evento navega a su detalle y cierra el panel', () => {
      (el().querySelectorAll('.fila__abrir')[1] as HTMLButtonElement).click();
      expect(routerSpy.navigate).toHaveBeenCalledWith(['/eventos', 2]);
      expect(dialogRefSpy.close).toHaveBeenCalled();
    });

    it('editar un evento navega a su edición y cierra el panel', () => {
      (el().querySelectorAll('.fila__editar')[2] as HTMLButtonElement).click();
      expect(routerSpy.navigate).toHaveBeenCalledWith(['/eventos', 3, 'editar']);
      expect(dialogRefSpy.close).toHaveBeenCalled();
    });

    it('"+ Nuevo evento" navega con fechaInicio local y cierra el panel', () => {
      (el().querySelector('.dia__nuevo') as HTMLButtonElement).click();
      expect(routerSpy.navigate).toHaveBeenCalledWith(
        ['/eventos/nuevo'], { queryParams: { fechaInicio: '2026-03-15' } }
      );
      expect(dialogRefSpy.close).toHaveBeenCalled();
    });

    it('el botón cerrar cierra el panel', () => {
      (el().querySelector('.dia__cerrar') as HTMLButtonElement).click();
      expect(dialogRefSpy.close).toHaveBeenCalled();
    });

    it('referencia el título desde aria-labelledby (id presente)', () => {
      expect(el().querySelector('#dia-detalle-titulo')).toBeTruthy();
    });
  });

  describe('sin eventos', () => {
    beforeEach(async () => {
      await crear({ fecha: new Date(2026, 0, 5), eventos: [] });
    });

    it('muestra el estado vacío y mantiene la acción de crear', () => {
      expect(el().querySelector('.dia__vacio')).toBeTruthy();
      expect(el().querySelectorAll('.fila').length).toBe(0);
      expect(el().querySelector('.dia__cuenta')!.textContent!.trim()).toBe('Sin eventos');
      expect(el().querySelector('.dia__nuevo')).toBeTruthy();
    });

    it('construye la fecha con partes locales (sin desfase de zona horaria)', () => {
      (el().querySelector('.dia__nuevo') as HTMLButtonElement).click();
      expect(routerSpy.navigate).toHaveBeenCalledWith(
        ['/eventos/nuevo'], { queryParams: { fechaInicio: '2026-01-05' } }
      );
    });
  });
});
