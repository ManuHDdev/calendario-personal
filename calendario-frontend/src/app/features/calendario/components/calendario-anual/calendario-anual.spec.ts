import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { CalendarioAnual } from './calendario-anual';
import { EventoService } from '../../../eventos/services/evento';
import { EventoResumen } from '../../models/evento-resumen.model';

describe('CalendarioAnual', () => {
  let component: CalendarioAnual;
  let fixture: ComponentFixture<CalendarioAnual>;
  let eventoServiceSpy: jasmine.SpyObj<EventoService>;
  let dialogSpy: jasmine.SpyObj<MatDialog>;
  let router: Router;

  const anioActual = new Date().getFullYear();
  const mockEventos: EventoResumen[] = [
    { id: 1, titulo: 'Evento A', fechaInicio: `${anioActual}-03-15`, fechaFin: null, color: '#ff0000' }
  ];

  beforeEach(async () => {
    eventoServiceSpy = jasmine.createSpyObj('EventoService', ['getEventosByAnio']);
    eventoServiceSpy.getEventosByAnio.and.returnValue(of(mockEventos));

    dialogSpy = jasmine.createSpyObj('MatDialog', ['open']);

    await TestBed.configureTestingModule({
      imports: [CalendarioAnual],
      providers: [
        provideRouter([]),
        { provide: MatDialog, useValue: dialogSpy },
        { provide: EventoService, useValue: eventoServiceSpy }
      ]
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(CalendarioAnual);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('crea el componente sin error', () => {
    expect(component).toBeTruthy();
  });

  it('ngOnInit llama a getEventosByAnio con el año actual', fakeAsync(() => {
    tick();
    expect(eventoServiceSpy.getEventosByAnio).toHaveBeenCalledWith(anioActual);
  }));

  it('renderiza 12 secciones de mes', () => {
    const tarjetas = fixture.nativeElement.querySelectorAll('.tarjeta-mes');
    expect(tarjetas.length).toBe(12);
  });

  it('días con eventos tienen al menos un punto de color', fakeAsync(() => {
    tick();
    fixture.detectChanges();
    const barras = fixture.nativeElement.querySelectorAll('.barra-evento');
    expect(barras.length).toBeGreaterThan(0);
  }));

  it('click en año siguiente incrementa el año y recarga', fakeAsync(() => {
    const anioInicial = component.anio();
    const btnSiguiente = fixture.nativeElement.querySelector('.nav-btn:last-of-type');
    btnSiguiente.click();
    tick();
    expect(component.anio()).toBe(anioInicial + 1);
    expect(eventoServiceSpy.getEventosByAnio).toHaveBeenCalledWith(anioInicial + 1);
  }));

  describe('panel del día', () => {
    const dia = new Date(anioActual, 2, 15);
    const simularViewport = (movil: boolean) =>
      spyOn(window, 'matchMedia').and.returnValue({ matches: movil } as MediaQueryList);

    it('en móvil, tocar un día con eventos abre el panel y no el tooltip anclado', () => {
      simularViewport(true);
      component.onDiaClick(dia);
      expect(dialogSpy.open).toHaveBeenCalledTimes(1);
      expect(component.tooltipPinned).toBeFalse();
      expect(component.tooltipEventos).toBeNull();
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('en móvil, tocar un día sin eventos no abre nada', () => {
      simularViewport(true);
      component.onDiaClick(new Date(anioActual, 5, 1));
      expect(dialogSpy.open).not.toHaveBeenCalled();
    });

    it('en escritorio, un único evento sigue navegando a su detalle', () => {
      simularViewport(false);
      component.onDiaClick(dia);
      expect(router.navigate).toHaveBeenCalledWith(['/eventos', 1]);
      expect(dialogSpy.open).not.toHaveBeenCalled();
    });

    it('"Ver día completo" del tooltip abre el panel', () => {
      component.tooltipFecha = dia;
      component.tooltipEventos = mockEventos;
      fixture.detectChanges();
      const boton = fixture.nativeElement.querySelector('.tooltip-ver-dia') as HTMLButtonElement;
      boton.click();
      expect(dialogSpy.open).toHaveBeenCalledTimes(1);
      expect(component.tooltipEventos).toBeNull();
    });

    it('no abre el panel mientras se selecciona un rango (modo creación)', () => {
      component.modoCreacion.set(true);
      component.abrirDia(dia);
      expect(dialogSpy.open).not.toHaveBeenCalled();
    });
  });
});
