package com.manuhddev.calendario.mapper;

import com.manuhddev.calendario.dto.EventoResumenDTO;
import com.manuhddev.calendario.entity.Evento;
import org.junit.jupiter.api.Test;
import org.mapstruct.factory.Mappers;

import java.time.LocalDate;
import java.time.LocalTime;

import static org.assertj.core.api.Assertions.assertThat;

class EventoMapperTest {

    private final EventoMapper mapper = Mappers.getMapper(EventoMapper.class);

    private Evento evento(String descripcion) {
        return Evento.builder()
                .id(1L).titulo("Test").descripcion(descripcion)
                .fechaInicio(LocalDate.of(2025, 6, 1))
                .color("#0071e3").build();
    }

    @Test
    void toResumenDTO_copiesTimesAndBasicFields() {
        Evento evento = evento(null);
        evento.setFechaFin(LocalDate.of(2025, 6, 2));
        evento.setHoraInicio(LocalTime.of(9, 30));
        evento.setHoraFin(LocalTime.of(11, 0));

        EventoResumenDTO dto = mapper.toResumenDTO(evento);

        assertThat(dto.getId()).isEqualTo(1L);
        assertThat(dto.getTitulo()).isEqualTo("Test");
        assertThat(dto.getFechaFin()).isEqualTo(LocalDate.of(2025, 6, 2));
        assertThat(dto.getColor()).isEqualTo("#0071e3");
        assertThat(dto.getHoraInicio()).isEqualTo(LocalTime.of(9, 30));
        assertThat(dto.getHoraFin()).isEqualTo(LocalTime.of(11, 0));
    }

    @Test
    void toResumenDTO_nullDescription_hasNoPreviewAndNoChecklist() {
        EventoResumenDTO dto = mapper.toResumenDTO(evento(null));

        assertThat(dto.getDescripcionResumen()).isNull();
        assertThat(dto.getChecklistTotal()).isZero();
        assertThat(dto.getChecklistCompletados()).isZero();
        assertThat(dto.getHoraInicio()).isNull();
        assertThat(dto.getHoraFin()).isNull();
    }

    @Test
    void toResumenDTO_blankDescription_hasNoPreview() {
        EventoResumenDTO dto = mapper.toResumenDTO(evento("  \n\n  "));

        assertThat(dto.getDescripcionResumen()).isNull();
    }

    @Test
    void toResumenDTO_plainDescription_isKeptAndLinesCollapsed() {
        EventoResumenDTO dto = mapper.toResumenDTO(evento("Primera linea\n\n  Segunda linea  \n"));

        assertThat(dto.getDescripcionResumen()).isEqualTo("Primera linea Segunda linea");
        assertThat(dto.getChecklistTotal()).isZero();
    }

    @Test
    void toResumenDTO_checklistLines_areCountedAndExcludedFromPreview() {
        String descripcion = "Comprar para la cena\n- [ ] pan\n- [x] leche\n- [X] huevos\nNo olvidar la tarjeta";

        EventoResumenDTO dto = mapper.toResumenDTO(evento(descripcion));

        assertThat(dto.getDescripcionResumen()).isEqualTo("Comprar para la cena No olvidar la tarjeta");
        assertThat(dto.getChecklistTotal()).isEqualTo(3);
        assertThat(dto.getChecklistCompletados()).isEqualTo(2);
    }

    @Test
    void toResumenDTO_onlyChecklist_hasNoPreview() {
        EventoResumenDTO dto = mapper.toResumenDTO(evento("- [ ] a\n- [x] b"));

        assertThat(dto.getDescripcionResumen()).isNull();
        assertThat(dto.getChecklistTotal()).isEqualTo(2);
        assertThat(dto.getChecklistCompletados()).isEqualTo(1);
    }

    @Test
    void toResumenDTO_nonChecklistDashLines_areNotCounted() {
        EventoResumenDTO dto = mapper.toResumenDTO(evento("- item normal\n-[ ] sin espacio\n- [ ]sin espacio"));

        assertThat(dto.getChecklistTotal()).isZero();
        assertThat(dto.getDescripcionResumen()).contains("item normal");
    }

    @Test
    void toResumenDTO_longDescription_isTruncated() {
        EventoResumenDTO dto = mapper.toResumenDTO(evento("a".repeat(500)));

        assertThat(dto.getDescripcionResumen()).hasSize(201).endsWith("…");
    }

    @Test
    void toResumenDTO_descriptionAtLimit_isNotTruncated() {
        String texto = "b".repeat(200);

        EventoResumenDTO dto = mapper.toResumenDTO(evento(texto));

        assertThat(dto.getDescripcionResumen()).isEqualTo(texto);
    }
}
