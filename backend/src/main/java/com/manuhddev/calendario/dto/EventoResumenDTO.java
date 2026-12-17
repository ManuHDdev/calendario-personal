package com.manuhddev.calendario.dto;

import lombok.*;

import java.time.LocalDate;
import java.time.LocalTime;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class EventoResumenDTO {
    private Long id;
    private String titulo;
    private LocalDate fechaInicio;
    private LocalDate fechaFin;
    private String color;
    private LocalTime horaInicio;
    private LocalTime horaFin;
    /** Plain-text preview of the description (checklist lines excluded, truncated); null when empty. */
    private String descripcionResumen;
    /** Number of checklist items ("- [ ] x" / "- [x] x") in the description. */
    private int checklistTotal;
    /** Number of checked checklist items. */
    private int checklistCompletados;
}
