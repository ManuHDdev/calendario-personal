import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { EventoResumen } from '../../models/evento-resumen.model';

export interface DiaDetalleData {
  fecha: Date;
  eventos: EventoResumen[];
}

const MEDIA_MOVIL = '(max-width: 600px)';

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
  return dialog.open<DiaDetalle, DiaDetalleData>(DiaDetalle, {
    data: { fecha, eventos },
    panelClass: ['dialog-panel', 'dia-detalle-panel'],
    ariaLabelledBy: 'dia-detalle-titulo',
    autoFocus: 'dialog',
    enterAnimationDuration: '250ms',
    exitAnimationDuration: '150ms',
    width: movil ? '100vw' : '480px',
    maxWidth: movil ? '100vw' : '92vw',
    maxHeight: movil ? '85dvh' : '80vh',
    position: movil ? { bottom: '0' } : undefined
  });
}

@Component({
  selector: 'app-dia-detalle',
  standalone: true,
  templateUrl: './dia-detalle.html',
  styleUrl: './dia-detalle.scss'
})
export class DiaDetalle {
  private readonly dialogRef = inject<MatDialogRef<DiaDetalle>>(MatDialogRef);
  private readonly router = inject(Router);
  private readonly data = inject<DiaDetalleData>(MAT_DIALOG_DATA);

  readonly fecha = this.data.fecha;

  /** Ordenados por fecha de inicio y, a igualdad, por título (el resumen no trae horas). */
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

  cerrar(): void {
    this.dialogRef.close();
  }

  abrir(id: number): void {
    this.dialogRef.close();
    this.router.navigate(['/eventos', id]);
  }

  editar(id: number): void {
    this.dialogRef.close();
    this.router.navigate(['/eventos', id, 'editar']);
  }

  nuevoEvento(): void {
    this.dialogRef.close();
    this.router.navigate(['/eventos/nuevo'], {
      queryParams: { fechaInicio: this.toIso(this.fecha) }
    });
  }

  private formatearTitulo(fecha: Date): string {
    const texto = new Intl.DateTimeFormat('es-ES', {
      weekday: 'long', day: 'numeric', month: 'long'
    }).format(fecha);
    return texto.charAt(0).toUpperCase() + texto.slice(1);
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
