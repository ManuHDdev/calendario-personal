export interface EventoResumen {
  id: number;
  titulo: string;
  fechaInicio: string; // "YYYY-MM-DD"
  fechaFin: string | null;
  color: string;
  /** "HH:mm" or "HH:mm:ss"; null when the event has no time. */
  horaInicio?: string | null;
  horaFin?: string | null;
  /** Plain-text preview of the description, without checklist lines (computed by the backend). */
  descripcionResumen?: string | null;
  /** Checklist items found in the description (computed by the backend). */
  checklistTotal?: number;
  checklistCompletados?: number;
}
