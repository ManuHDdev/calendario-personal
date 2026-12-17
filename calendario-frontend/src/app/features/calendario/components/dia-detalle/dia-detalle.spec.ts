import { ComponentFixture, TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import {
  DURACION_SALIDA_MS,
  DiaDetalle,
  DiaDetalleData,
  MAX_ARRIBA_PX,
  abrirDiaDetalle,
  decidirCierreArrastre,
  desplazamientoArrastre
} from './dia-detalle';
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

  describe('detalle de cada evento', () => {
    const conDetalle: EventoResumen[] = [
      {
        id: 10, titulo: 'Completo', fechaInicio: '2026-03-15', fechaFin: null, color: '#ff0000',
        horaInicio: '09:30:00', horaFin: '11:00:00',
        descripcionResumen: 'Preparar la reunión', checklistTotal: 5, checklistCompletados: 2
      },
      {
        id: 11, titulo: 'Solo inicio', fechaInicio: '2026-03-15', fechaFin: null, color: '#00ff00',
        horaInicio: '18:00', horaFin: null
      },
      {
        id: 12, titulo: 'Sin extras', fechaInicio: '2026-03-15', fechaFin: null, color: '#0000ff',
        horaInicio: null, horaFin: null, descripcionResumen: null, checklistTotal: 0, checklistCompletados: 0
      }
    ];

    beforeEach(async () => {
      await crear({ fecha: new Date(2026, 2, 15), eventos: conDetalle });
    });

    const fila = (titulo: string): HTMLElement =>
      Array.from(el().querySelectorAll<HTMLElement>('.fila'))
        .find(f => f.querySelector('.fila__titulo')!.textContent!.trim() === titulo)!;

    it('muestra el rango horario sin segundos', () => {
      expect(fila('Completo').querySelector('.fila__hora')!.textContent!.trim()).toBe('09:30 – 11:00');
    });

    it('muestra solo la hora de inicio si no hay hora de fin', () => {
      expect(fila('Solo inicio').querySelector('.fila__hora')!.textContent!.trim()).toBe('18:00');
    });

    it('muestra la vista previa de la descripción', () => {
      expect(fila('Completo').querySelector('.fila__descripcion')!.textContent!.trim())
        .toBe('Preparar la reunión');
    });

    it('muestra el progreso del checklist como cuenta y barra', () => {
      const f = fila('Completo');
      expect(f.querySelector('.fila__checklist-cuenta')!.textContent!.trim()).toBe('2/5');
      const barra = f.querySelector('.fila__progreso')!;
      expect(barra.getAttribute('role')).toBe('progressbar');
      expect(barra.getAttribute('aria-valuenow')).toBe('2');
      expect(barra.getAttribute('aria-valuemax')).toBe('5');
      expect((f.querySelector('.fila__progreso-relleno') as HTMLElement).style.width).toBe('40%');
    });

    it('no pinta hora, descripción ni checklist cuando el evento no los tiene', () => {
      const f = fila('Sin extras');
      expect(f.querySelector('.fila__hora')).toBeNull();
      expect(f.querySelector('.fila__descripcion')).toBeNull();
      expect(f.querySelector('.fila__checklist')).toBeNull();
    });

    it('tolera respuestas sin los campos nuevos', () => {
      expect(fila('Solo inicio').querySelector('.fila__descripcion')).toBeNull();
      expect(fila('Solo inicio').querySelector('.fila__checklist')).toBeNull();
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

describe('decidirCierreArrastre', () => {
  const ALTO = 400;

  it('vuelve si no se ha movido o el desplazamiento es hacia arriba', () => {
    expect(decidirCierreArrastre({ desplazamiento: 0, alto: ALTO, velocidad: 0 })).toBe('volver');
    expect(decidirCierreArrastre({ desplazamiento: -80, alto: ALTO, velocidad: 2 })).toBe('volver');
  });

  it('vuelve si baja menos del 25% y despacio', () => {
    expect(decidirCierreArrastre({ desplazamiento: 99, alto: ALTO, velocidad: 0.1 })).toBe('volver');
  });

  it('cierra al superar el 25% de la altura', () => {
    expect(decidirCierreArrastre({ desplazamiento: 100, alto: ALTO, velocidad: 0 })).toBe('cerrar');
    expect(decidirCierreArrastre({ desplazamiento: 300, alto: ALTO, velocidad: 0 })).toBe('cerrar');
  });

  it('cierra con un gesto rápido aunque recorra poco', () => {
    expect(decidirCierreArrastre({ desplazamiento: 40, alto: ALTO, velocidad: 0.6 })).toBe('cerrar');
  });

  it('un roce rápido de apenas unos píxeles no cierra', () => {
    expect(decidirCierreArrastre({ desplazamiento: 8, alto: ALTO, velocidad: 2 })).toBe('volver');
  });

  it('con altura 0 nunca cierra', () => {
    expect(decidirCierreArrastre({ desplazamiento: 50, alto: 0, velocidad: 1 })).toBe('volver');
  });
});

describe('desplazamientoArrastre', () => {
  it('hacia abajo sigue al dedo 1:1', () => {
    expect(desplazamientoArrastre(0)).toBe(0);
    expect(desplazamientoArrastre(137)).toBe(137);
  });

  it('hacia arriba es elástico: crece pero nunca supera el tope', () => {
    const a = desplazamientoArrastre(-10);
    const b = desplazamientoArrastre(-40);
    const c = desplazamientoArrastre(-2000);
    expect(a).toBeLessThan(0);
    expect(a).toBeGreaterThan(-10); // frena respecto al dedo
    expect(b).toBeLessThan(a);
    expect(c).toBeGreaterThanOrEqual(-MAX_ARRIBA_PX);
  });
});

describe('DiaDetalle como hoja real (MatDialog)', () => {
  const MEDIA_MOVIL = '(max-width: 600px)';
  const eventos: EventoResumen[] = [
    { id: 1, titulo: 'Uno', fechaInicio: '2026-03-15', fechaFin: null, color: '#ff0000' }
  ];
  let dialog: MatDialog;
  let ref: MatDialogRef<DiaDetalle>;
  let cerrado: boolean;

  const simular = (movil: boolean, reducido = false) =>
    spyOn(window, 'matchMedia').and.callFake(
      (q: string) => ({ matches: q === MEDIA_MOVIL ? movil : reducido }) as MediaQueryList
    );

  const abrir = () => {
    cerrado = false;
    ref = abrirDiaDetalle(dialog, new Date(2026, 2, 15), eventos);
    ref.afterClosed().subscribe(() => (cerrado = true));
    TestBed.tick();
    tick(500); // fin de la animación de apertura
  };

  const q = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
  const panel = () => q('.cdk-overlay-pane');
  const superficie = () => q('.mat-mdc-dialog-surface');
  const saliendo = () => panel().classList.contains('dia-detalle-saliendo');

  const puntero = (tipo: string, y: number) =>
    new PointerEvent(tipo, { pointerId: 7, pointerType: 'touch', clientY: y, bubbles: true });

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    dialog = TestBed.inject(MatDialog);
  });

  afterEach(fakeAsync(() => {
    dialog.closeAll();
    tick(1000);
    flush();
  }));

  const casos: [string, boolean][] = [['móvil (hoja)', true], ['escritorio', false]];

  casos.forEach(([nombre, movil]) => {
    describe(nombre, () => {
      beforeEach(() => simular(movil));

      it('la X anima la salida y cierra al terminar', fakeAsync(() => {
        abrir();
        q('.dia__cerrar').click();
        expect(saliendo()).toBeTrue();
        expect(cerrado).toBeFalse();
        tick(DURACION_SALIDA_MS + 100);
        flush();
        expect(cerrado).toBeTrue();
      }));

      it('la clase de salida aplica la transición de 250ms a la hoja (gana a la de Material)', fakeAsync(() => {
        abrir();
        q('.dia__cerrar').click();
        expect(getComputedStyle(superficie()).transitionDuration).toContain('0.25s');
        tick(DURACION_SALIDA_MS + 100);
        flush();
      }));

      it('Escape anima la salida y cierra', fakeAsync(() => {
        abrir();
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(saliendo()).toBeTrue();
        tick(DURACION_SALIDA_MS + 100);
        flush();
        expect(cerrado).toBeTrue();
      }));

      it('pulsar el fondo anima la salida y cierra', fakeAsync(() => {
        abrir();
        q('.cdk-overlay-backdrop').click();
        expect(saliendo()).toBeTrue();
        tick(DURACION_SALIDA_MS + 100);
        flush();
        expect(cerrado).toBeTrue();
      }));

      it('ignora una segunda petición de cierre mientras sale', fakeAsync(() => {
        abrir();
        const cerrarSpy = spyOn(ref, 'close').and.callThrough();
        q('.dia__cerrar').click();
        q('.cdk-overlay-backdrop').click();
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        tick(DURACION_SALIDA_MS + 100);
        flush();
        expect(cerrarSpy).toHaveBeenCalledTimes(1);
        expect(cerrado).toBeTrue();
      }));
    });
  });

  it('con movimiento reducido cierra al instante, sin animación de salida', fakeAsync(() => {
    simular(true, true);
    abrir();
    const cerrarSpy = spyOn(ref, 'close').and.callThrough();
    q('.dia__cerrar').click();
    expect(saliendo()).toBeFalse();
    expect(cerrarSpy).toHaveBeenCalledTimes(1);
    tick(200);
    flush();
    expect(cerrado).toBeTrue();
  }));

  describe('arrastre en la hoja', () => {
    beforeEach(() => simular(true));

    it('el asa es un control accesible con etiqueta', fakeAsync(() => {
      abrir();
      const asa = q('.dia__asa');
      expect(asa.tagName).toBe('BUTTON');
      expect(asa.getAttribute('aria-label')).toBe('Cerrar panel (desliza hacia abajo)');
    }));

    it('la hoja sigue al dedo hacia abajo y vuelve si el recorrido es corto', fakeAsync(() => {
      abrir();
      const asa = q('.dia__asa');
      asa.dispatchEvent(puntero('pointerdown', 500));
      asa.dispatchEvent(puntero('pointermove', 512));
      expect(superficie().style.transform).toBe('translateY(12px)');
      asa.dispatchEvent(puntero('pointerup', 512));
      expect(superficie().style.transform).toBe('');
      expect(saliendo()).toBeFalse();
      tick(DURACION_SALIDA_MS + 100);
      flush();
      expect(cerrado).toBeFalse();
    }));

    it('hacia arriba se mueve con resistencia y vuelve sin cerrar', fakeAsync(() => {
      abrir();
      const asa = q('.dia__asa');
      asa.dispatchEvent(puntero('pointerdown', 500));
      asa.dispatchEvent(puntero('pointermove', 100));
      const y = Number(/translateY\((-?[\d.]+)px\)/.exec(superficie().style.transform)![1]);
      expect(y).toBeLessThan(0);
      expect(y).toBeGreaterThanOrEqual(-MAX_ARRIBA_PX);
      asa.dispatchEvent(puntero('pointerup', 100));
      expect(superficie().style.transform).toBe('');
      tick(DURACION_SALIDA_MS + 100);
      flush();
      expect(cerrado).toBeFalse();
    }));

    it('soltar tras bajar más del 25% desliza la hoja fuera y cierra', fakeAsync(() => {
      abrir();
      const cabecera = q('.dia__cabecera'); // la cabecera también arrastra
      const bajada = superficie().offsetHeight * 0.6;
      cabecera.dispatchEvent(puntero('pointerdown', 100));
      cabecera.dispatchEvent(puntero('pointermove', 100 + bajada));
      cabecera.dispatchEvent(puntero('pointerup', 100 + bajada));
      expect(saliendo()).toBeTrue();
      tick(DURACION_SALIDA_MS + 100);
      flush();
      expect(cerrado).toBeTrue();
    }));

    it('cancelar el gesto devuelve la hoja a su sitio', fakeAsync(() => {
      abrir();
      const asa = q('.dia__asa');
      asa.dispatchEvent(puntero('pointerdown', 100));
      asa.dispatchEvent(puntero('pointermove', 160));
      asa.dispatchEvent(puntero('pointercancel', 160));
      expect(superficie().style.transform).toBe('');
      tick(DURACION_SALIDA_MS + 100);
      flush();
      expect(cerrado).toBeFalse();
    }));

    it('el click que sigue a un arrastre no cierra, pero un toque limpio sí', fakeAsync(() => {
      abrir();
      const asa = q('.dia__asa');
      asa.dispatchEvent(puntero('pointerdown', 100));
      asa.dispatchEvent(puntero('pointermove', 112));
      asa.dispatchEvent(puntero('pointerup', 112));
      asa.click(); // click sintético posterior al arrastre
      expect(saliendo()).toBeFalse();

      asa.dispatchEvent(puntero('pointerdown', 100));
      asa.dispatchEvent(puntero('pointerup', 100));
      asa.click();
      expect(saliendo()).toBeTrue();
      tick(DURACION_SALIDA_MS + 100);
      flush();
      expect(cerrado).toBeTrue();
    }));

    it('un toque en la X de la cabecera no inicia arrastre ni bloquea el cierre', fakeAsync(() => {
      abrir();
      const equis = q('.dia__cerrar');
      equis.dispatchEvent(puntero('pointerdown', 100));
      equis.dispatchEvent(puntero('pointerup', 100));
      equis.click();
      expect(saliendo()).toBeTrue();
      tick(DURACION_SALIDA_MS + 100);
      flush();
      expect(cerrado).toBeTrue();
    }));
  });

  it('en escritorio el arrastre está desactivado', fakeAsync(() => {
    simular(false);
    abrir();
    const cabecera = q('.dia__cabecera');
    cabecera.dispatchEvent(puntero('pointerdown', 100));
    cabecera.dispatchEvent(puntero('pointermove', 300));
    expect(superficie().style.transform).toBe('');
  }));
});
