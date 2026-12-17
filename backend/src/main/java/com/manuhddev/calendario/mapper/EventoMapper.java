package com.manuhddev.calendario.mapper;

import com.manuhddev.calendario.dto.EventoRequestDTO;
import com.manuhddev.calendario.dto.EventoResponseDTO;
import com.manuhddev.calendario.dto.EventoResumenDTO;
import com.manuhddev.calendario.entity.Evento;
import org.mapstruct.*;

import java.util.Arrays;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Mapper(componentModel = "spring", uses = {ImagenEventoMapper.class})
public interface EventoMapper {

    @Mapping(target = "id", ignore = true)
    @Mapping(target = "activo", ignore = true)
    @Mapping(target = "deletedAt", ignore = true)
    @Mapping(target = "createdAt", ignore = true)
    @Mapping(target = "updatedAt", ignore = true)
    @Mapping(target = "imagenes", ignore = true)
    Evento toEntity(EventoRequestDTO dto);

    EventoResponseDTO toResponseDTO(Evento evento);

    @Mapping(target = "descripcionResumen", source = "descripcion", qualifiedByName = "descripcionResumen")
    @Mapping(target = "checklistTotal", source = "descripcion", qualifiedByName = "checklistTotal")
    @Mapping(target = "checklistCompletados", source = "descripcion", qualifiedByName = "checklistCompletados")
    EventoResumenDTO toResumenDTO(Evento evento);

    @Mapping(target = "id", ignore = true)
    @Mapping(target = "activo", ignore = true)
    @Mapping(target = "deletedAt", ignore = true)
    @Mapping(target = "createdAt", ignore = true)
    @Mapping(target = "updatedAt", ignore = true)
    @Mapping(target = "imagenes", ignore = true)
    void updateEntityFromDTO(EventoRequestDTO dto, @MappingTarget Evento evento);

    /** Same syntax the frontend detail view uses for checklist lines. */
    Pattern CHECKLIST_LINE = Pattern.compile("^-\\s\\[([ xX])\\]\\s(.*)$");
    int MAX_RESUMEN_CHARS = 200;

    /** Description text without checklist lines, whitespace-collapsed and truncated; null if nothing is left. */
    @Named("descripcionResumen")
    default String descripcionResumen(String descripcion) {
        if (descripcion == null) {
            return null;
        }
        String texto = Arrays.stream(descripcion.split("\n"))
                .filter(linea -> !CHECKLIST_LINE.matcher(linea).matches())
                .map(String::trim)
                .filter(linea -> !linea.isEmpty())
                .collect(Collectors.joining(" "));
        if (texto.isEmpty()) {
            return null;
        }
        return texto.length() > MAX_RESUMEN_CHARS
                ? texto.substring(0, MAX_RESUMEN_CHARS).stripTrailing() + "…"
                : texto;
    }

    @Named("checklistTotal")
    default int checklistTotal(String descripcion) {
        return (int) checklistMarcas(descripcion).count();
    }

    @Named("checklistCompletados")
    default int checklistCompletados(String descripcion) {
        return (int) checklistMarcas(descripcion).filter(marca -> !marca.equals(" ")).count();
    }

    private static Stream<String> checklistMarcas(String descripcion) {
        if (descripcion == null) {
            return Stream.empty();
        }
        return Arrays.stream(descripcion.split("\n"))
                .map(CHECKLIST_LINE::matcher)
                .filter(Matcher::matches)
                .map(m -> m.group(1));
    }
}
