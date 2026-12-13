import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { CalendarioMensual } from './calendario-mensual';
import { EventoService } from '../../../eventos/services/evento';
import { EventoResumen } from '../../models/evento-resumen.model';

describe('CalendarioMensual', () => {
  let fixture: ComponentFixture<CalendarioMensual>;
  let component: CalendarioMensual;
  let dialogSpy: jasmine.SpyObj<MatDialog>;
  let router: Router;

  const anio = 2026;
  const mes = 3;
  const eventos: EventoResumen[] = [1, 2, 3, 4, 5].map(i => ({
    id: i, titulo: `Evento ${i}`, fechaInicio: `${anio}-03-10`, fechaFin: null, color: '#ff0000'
  }));
  eventos.push({ id: 9, titulo: 'Solo uno', fechaInicio: `${anio}-03-12`, fechaFin: null, color: '#00ff00' });

  const celdaDelDia = (dia: number) =>
    Array.from(fixture.nativeElement.querySelectorAll('.celda:not(.celda--vacia)'))[dia - 1] as HTMLElement;

  beforeEach(async () => {
    const eventoServiceSpy = jasmine.createSpyObj('EventoService', ['getEventosByMes', 'buscarEventos']);
    eventoServiceSpy.getEventosByMes.and.returnValue(of(eventos));
    dialogSpy = jasmine.createSpyObj('MatDialog', ['open']);

    await TestBed.configureTestingModule({
      imports: [CalendarioMensual],
      providers: [
        provideRouter([]),
        { provide: EventoService, useValue: eventoServiceSpy },
        { provide: MatDialog, useValue: dialogSpy },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: (k: string) => (k === 'anio' ? `${anio}` : `${mes}`) } } } }
      ]
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(CalendarioMensual);
    component = fixture.componentInstance;
    component.movil.set(false);
    fixture.detectChanges();
  });

  it('en escritorio muestra 3 pills y "+2 más" cuando hay 5 eventos', () => {
    const celda = celdaDelDia(10);
    expect(celda.querySelectorAll('.evento-pill').length).toBe(3);
    expect(celda.querySelector('.celda__mas')!.textContent!.trim()).toBe('+2 más');
  });

  it('en móvil muestra 2 pills y "+3 más"', () => {
    component.movil.set(true);
    fixture.detectChanges();
    const celda = celdaDelDia(10);
    expect(celda.querySelectorAll('.evento-pill').length).toBe(2);
    expect(celda.querySelector('.celda__mas')!.textContent!.trim()).toBe('+3 más');
  });

  it('no muestra "+N más" cuando todos los eventos caben', () => {
    const celda = celdaDelDia(12);
    expect(celda.querySelectorAll('.evento-pill').length).toBe(1);
    expect(celda.querySelector('.celda__mas')).toBeNull();
  });

  it('"+N más" abre el panel del día con todos los eventos', () => {
    (celdaDelDia(10).querySelector('.celda__mas') as HTMLButtonElement).click();
    expect(dialogSpy.open).toHaveBeenCalledTimes(1);
    const config = dialogSpy.open.calls.mostRecent().args[1] as { data: { fecha: Date; eventos: EventoResumen[] } };
    expect(config.data.eventos.length).toBe(5);
    expect(config.data.fecha.getDate()).toBe(10);
  });

  it('el número del día abre el panel incluso en un día sin eventos', () => {
    (celdaDelDia(20).querySelector('.celda__numero') as HTMLButtonElement).click();
    expect(dialogSpy.open).toHaveBeenCalledTimes(1);
  });

  it('en escritorio un clic en la pill navega al detalle del evento', () => {
    (celdaDelDia(12).querySelector('.evento-pill') as HTMLElement).click();
    expect(router.navigate).toHaveBeenCalledWith(['/eventos', 9]);
    expect(dialogSpy.open).not.toHaveBeenCalled();
  });

  it('en móvil un clic en la pill abre el panel en lugar de navegar', () => {
    component.movil.set(true);
    fixture.detectChanges();
    (celdaDelDia(12).querySelector('.evento-pill') as HTMLElement).click();
    expect(dialogSpy.open).toHaveBeenCalledTimes(1);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('en móvil un tap en la celda abre el panel; en escritorio no', () => {
    celdaDelDia(12).click();
    expect(dialogSpy.open).not.toHaveBeenCalled();
    component.movil.set(true);
    fixture.detectChanges();
    celdaDelDia(12).click();
    expect(dialogSpy.open).toHaveBeenCalledTimes(1);
  });
});
