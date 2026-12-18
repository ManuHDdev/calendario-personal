import { Component, ElementRef, OnDestroy, inject } from '@angular/core';
import { Router } from '@angular/router';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { filter } from 'rxjs';
import { EventoResumen } from '../../models/evento-resumen.model';

export interface DiaDetalleData {
  fecha: Date;
  eventos: EventoResumen[];
}

const MEDIA_MOVIL = '(max-width: 600px)';
const MEDIA_SIN_MOVIMIENTO = '(prefers-reduced-motion: reduce)';

/** Clase del panel durante la animación de salida (ver `.dia-detalle-saliendo` en styles.scss). */
const CLASE_SALIENDO = 'dia-detalle-saliendo';

/** Duración de la salida; debe coincidir con `.dia-detalle-saliendo` en styles.scss. */
export const DURACION_SALIDA_MS = 250;
const DURACION_VUELTA_MS = 200;
const CURVA = 'cubic-bezier(0.25, 0.46, 0.45, 0.94)';

/** Fracción de la altura de la hoja a partir de la cual soltar cierra. */
export const UMBRAL_DISTANCIA = 0.25;
/** Velocidad (px/ms) de un gesto rápido hacia abajo que cierra aunque recorra poco. */
export const UMBRAL_VELOCIDAD = 0.5;
/** Recorrido mínimo (px) para que un gesto rápido cuente como cierre y no como roce. */
export const MIN_DISTANCIA_GESTO = 20;
/** Tope (px) del desplazamiento elástico al arrastrar hacia arriba. */
export const MAX_ARRIBA_PX = 24;
/** Movimiento (px) a partir del cual un toque pasa a ser un arrastre. */
const UMBRAL_INICIO_PX = 4;
/** Ventana (ms) sobre la que se calcula la velocidad al soltar. */
const VENTANA_VELOCIDAD_MS = 100;

export interface EntradaCierreArrastre {
  /** Desplazamiento vertical en px (positivo = hacia abajo). */
  desplazamiento: number;
  /** Altura de la hoja en px. */
  alto: number;
  /** Velocidad vertical al soltar en px/ms (positiva = hacia abajo). */
  velocidad: number;
}

/** Decide, al soltar el arrastre, si la hoja se cierra o vuelve a su sitio. */
export function decidirCierreArrastre(
  { desplazamiento, alto, velocidad }: EntradaCierreArrastre
): 'cerrar' | 'volver' {
  if (desplazamiento <= 0 || alto <= 0) return 'volver';
  if (desplazamiento >= alto * UMBRAL_DISTANCIA) return 'cerrar';
  return velocidad >= UMBRAL_VELOCIDAD && desplazamiento >= MIN_DISTANCIA_GESTO ? 'cerrar' : 'volver';
}

/**
 * Desplazamiento que se aplica a la hoja para un arrastre de `dy` px:
 * hacia abajo sigue al dedo; hacia arriba se frena de forma elástica hasta MAX_ARRIBA_PX.
 */
export function desplazamientoArrastre(dy: number): number {
  if (dy >= 0) return dy;
  return -MAX_ARRIBA_PX * (1 - Math.exp(dy / MAX_ARRIBA_PX));
}

interface EstadoArrastre {
  pointerId: number;
  y0: number;
  alto: number;
  movido: boolean;
  zona: HTMLElement;
  superficie: HTMLElement;
  muestras: { y: number; t: number }[];
}

/**
 * Abre el panel de detalle de un día: bottom sheet en móvil (<= 600px),
 * diálogo centrado en escritorio.
 */
export function abrirDiaDetalle(
  dialog: MatDialog,
  fecha: Date,
  eventos: EventoResumen[]
): MatDialogRef<DiaDetalle> {
  const movil = window.matchMedia(MEDIA_MOVIL).matches;
  const ref = dialog.open<DiaDetalle, DiaDetalleData>(DiaDetalle, {
    data: { fecha, eventos },
    panelClass: ['dialog-panel', 'dia-detalle-panel'],
    ariaLabelledBy: 'dia-detalle-titulo',
    autoFocus: 'dialog',
    enterAnimationDuration: '250ms',
    // La salida la anima el propio panel (desliza hacia abajo); Material solo la retira después.
    exitAnimationDuration: '0ms',
    // Fondo y Escape también pasan por la animación de salida: se gestionan abajo.
    disableClose: true,
    width: movil ? '100vw' : '480px',
    maxWidth: movil ? '100vw' : '92vw',
    maxHeight: movil ? '85dvh' : '80vh',
    position: movil ? { bottom: '0' } : undefined
  });
  if (ref) {
    ref.backdropClick().subscribe(() => ref.componentInstance.cerrar());
    ref.keydownEvents()
      .pipe(filter(e => e.key === 'Escape'))
      .subscribe(e => {
        e.preventDefault();
        ref.componentInstance.cerrar();
      });
  }
  return ref;
}

@Component({
  selector: 'app-dia-detalle',
  standalone: true,
  templateUrl: './dia-detalle.html',
  styleUrl: './dia-detalle.scss'
})
export class DiaDetalle implements OnDestroy {
  private readonly dialogRef = inject<MatDialogRef<DiaDetalle>>(MatDialogRef);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly router = inject(Router);
  private readonly data = inject<DiaDetalleData>(MAT_DIALOG_DATA);

  readonly fecha = this.data.fecha;

  /** Ordenados por fecha de inicio y, a igualdad, por título (sin tener en cuenta las horas). */
  readonly eventos: EventoResumen[] = [...this.data.eventos].sort(
    (a, b) => a.fechaInicio.localeCompare(b.fechaInicio) || a.titulo.localeCompare(b.titulo, 'es')
  );

  readonly tituloFecha = this.formatearTitulo(this.fecha);

  get textoCantidad(): string {
    const n = this.eventos.length;
    if (n === 0) return 'Sin eventos';
    return n === 1 ? '1 evento' : `${n} eventos`;
  }

  /** "15 mar – 18 mar" para eventos de varios días; null si dura un solo día. */
  rangoTexto(ev: EventoResumen): string | null {
    if (!ev.fechaFin || ev.fechaFin === ev.fechaInicio) return null;
    return `${this.formatearCorta(ev.fechaInicio)} – ${this.formatearCorta(ev.fechaFin)}`;
  }

  /** "09:30 – 11:00", "09:30" si no hay hora de fin; null si el evento no tiene hora. */
  horaTexto(ev: EventoResumen): string | null {
    if (!ev.horaInicio) return null;
    const inicio = this.formatearHora(ev.horaInicio);
    return ev.horaFin ? `${inicio} – ${this.formatearHora(ev.horaFin)}` : inicio;
  }

  /** Porcentaje (0-100) de tareas completadas; 0 si no hay checklist. */
  checklistPorcentaje(ev: EventoResumen): number {
    const total = ev.checklistTotal ?? 0;
    return total > 0 ? Math.round(((ev.checklistCompletados ?? 0) / total) * 100) : 0;
  }

  /** Evita cerrar dos veces (X + fondo, Escape durante la salida, etc.). */
  private cerrando = false;
  private arrastre: EstadoArrastre | null = null;
  private ignorarClicAsa = false;
  private temporizadorSalida: ReturnType<typeof setTimeout> | undefined;
  private temporizadorVuelta: ReturnType<typeof setTimeout> | undefined;

  /**
   * Cierra el panel deslizándolo hacia abajo (en escritorio, con un fundido).
   * Sin animación (movimiento reducido o panel no montado) cierra al instante.
   */
  cerrar(): void {
    if (this.cerrando) return;
    this.cerrando = true;
    this.arrastre = null;

    const superficie = this.superficie();
    const panel = this.panel();
    if (!superficie || !panel || this.movimientoReducido()) {
      this.dialogRef.close();
      return;
    }

    clearTimeout(this.temporizadorVuelta);
    superficie.style.transition = ''; // que mande la transición de la clase de salida
    panel.classList.add(CLASE_SALIENDO);
    this.desvanecerFondo(panel);

    const terminar = () => {
      clearTimeout(this.temporizadorSalida);
      superficie.removeEventListener('transitionend', alTerminarTransicion);
      this.dialogRef.close();
    };
    const alTerminarTransicion = (e: TransitionEvent) => {
      if (e.target === superficie) terminar();
    };
    superficie.addEventListener('transitionend', alTerminarTransicion);
    this.temporizadorSalida = setTimeout(terminar, DURACION_SALIDA_MS + 50);
  }

  abrir(id: number): void {
    this.cerrarSinAnimacion();
    this.router.navigate(['/eventos', id]);
  }

  editar(id: number): void {
    this.cerrarSinAnimacion();
    this.router.navigate(['/eventos', id, 'editar']);
  }

  nuevoEvento(): void {
    this.cerrarSinAnimacion();
    this.router.navigate(['/eventos/nuevo'], {
      queryParams: { fechaInicio: this.toIso(this.fecha) }
    });
  }

  ngOnDestroy(): void {
    clearTimeout(this.temporizadorSalida);
    clearTimeout(this.temporizadorVuelta);
  }

  // ── Gesto de arrastre (asa y cabecera; la lista conserva su scroll) ───────

  iniciarArrastre(ev: PointerEvent): void {
    this.ignorarClicAsa = false;
    if (this.cerrando || this.arrastre || !this.esHoja()) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    const superficie = this.superficie();
    if (!superficie) return;
    this.arrastre = {
      pointerId: ev.pointerId,
      y0: ev.clientY,
      alto: superficie.offsetHeight,
      movido: false,
      zona: ev.currentTarget as HTMLElement,
      superficie,
      muestras: [{ y: ev.clientY, t: ev.timeStamp }]
    };
  }

  moverArrastre(ev: PointerEvent): void {
    const a = this.arrastre;
    if (!a || ev.pointerId !== a.pointerId) return;
    const dy = ev.clientY - a.y0;
    if (!a.movido) {
      if (Math.abs(dy) < UMBRAL_INICIO_PX) return;
      a.movido = true;
      clearTimeout(this.temporizadorVuelta);
      a.superficie.style.transition = 'none';
      try { a.zona.setPointerCapture(ev.pointerId); } catch { /* puntero ya no activo */ }
    }
    a.muestras.push({ y: ev.clientY, t: ev.timeStamp });
    while (a.muestras.length > 2 && ev.timeStamp - a.muestras[0].t > VENTANA_VELOCIDAD_MS) {
      a.muestras.shift();
    }
    a.superficie.style.transform = `translateY(${desplazamientoArrastre(dy)}px)`;
  }

  soltarArrastre(ev: PointerEvent): void {
    const a = this.arrastre;
    if (!a || ev.pointerId !== a.pointerId) return;
    this.arrastre = null;
    if (!a.movido) return; // fue un toque: que siga su curso el click
    this.ignorarClicAsa = true;

    const dy = ev.clientY - a.y0;
    const primera = a.muestras[0];
    const dt = ev.timeStamp - primera.t;
    const velocidad = dt > 0 ? (ev.clientY - primera.y) / dt : 0;
    const decision = decidirCierreArrastre({ desplazamiento: dy, alto: a.alto, velocidad });
    if (decision === 'cerrar') {
      this.cerrar();
    } else {
      this.volverASuSitio(a.superficie);
    }
  }

  cancelarArrastre(ev: PointerEvent): void {
    const a = this.arrastre;
    if (!a || ev.pointerId !== a.pointerId) return;
    this.arrastre = null;
    if (a.movido) this.volverASuSitio(a.superficie);
  }

  /** Pulsar el asa (sin arrastrar) cierra el panel. */
  alPulsarAsa(): void {
    if (this.ignorarClicAsa) {
      this.ignorarClicAsa = false;
      return;
    }
    this.cerrar();
  }

  private volverASuSitio(superficie: HTMLElement): void {
    if (this.movimientoReducido()) {
      superficie.style.transition = '';
      superficie.style.transform = '';
      return;
    }
    superficie.style.transition = `transform ${DURACION_VUELTA_MS}ms ${CURVA}`;
    superficie.style.transform = '';
    this.temporizadorVuelta = setTimeout(() => {
      superficie.style.transition = '';
    }, DURACION_VUELTA_MS + 50);
  }

  /** Acciones que navegan a otra página: el panel se retira sin animar. */
  private cerrarSinAnimacion(): void {
    this.cerrando = true;
    this.dialogRef.close();
  }

  private esHoja(): boolean {
    return window.matchMedia(MEDIA_MOVIL).matches;
  }

  private movimientoReducido(): boolean {
    return window.matchMedia(MEDIA_SIN_MOVIMIENTO).matches;
  }

  private superficie(): HTMLElement | null {
    return this.el.nativeElement.closest<HTMLElement>('.mat-mdc-dialog-surface');
  }

  private panel(): HTMLElement | null {
    return this.el.nativeElement.closest<HTMLElement>('.cdk-overlay-pane');
  }

  /** El fondo oscuro se desvanece a la vez que baja la hoja (es hermano del contenedor del panel). */
  private desvanecerFondo(panel: HTMLElement): void {
    const fondo = panel.closest('.cdk-global-overlay-wrapper')?.previousElementSibling;
    if (fondo instanceof HTMLElement && fondo.classList.contains('cdk-overlay-backdrop')) {
      fondo.style.transitionDuration = `${DURACION_SALIDA_MS}ms`;
      fondo.classList.remove('cdk-overlay-backdrop-showing');
    }
  }

  private formatearTitulo(fecha: Date): string {
    const texto = new Intl.DateTimeFormat('es-ES', {
      weekday: 'long', day: 'numeric', month: 'long'
    }).format(fecha);
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  }

  /** "HH:mm:ss" -> "HH:mm". */
  private formatearHora(hora: string): string {
    return hora.slice(0, 5);
  }

  private formatearCorta(iso: string): string {
    const [y, m, d] = iso.split('-').map(Number);
    return new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' })
      .format(new Date(y, m - 1, d))
      .replace('.', '');
  }

  /** YYYY-MM-DD con las partes locales (sin toISOString → sin desfase de zona horaria). */
  private toIso(fecha: Date): string {
    const y = fecha.getFullYear();
    const m = String(fecha.getMonth() + 1).padStart(2, '0');
    const d = String(fecha.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}
