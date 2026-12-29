import { describe, expect, it } from 'vitest';
import { CONTENIDO_CHIPS, ESTADO_CHIPS, badgesFor, buildListQuery, emptyMessage } from './filters';
import { canRead, canWrite } from './roles';
import type { ProductSummary } from '../types';

const base: ProductSummary = {
  asin: 'B0TEST',
  titulo: 't',
  estado: 'pendiente',
  estrellas: null,
  has_feedback: false,
  photo_count: 0,
  has_video: false,
  thumbnail_url: null,
  updated_at: '',
};

describe('buildListQuery', () => {
  it('is empty for the default selection without search', () => {
    expect(buildListQuery({ estado: 'activos', contenido: 'cualquiera' }, '  ')).toBe('');
  });
  it('adds both rows and the trimmed search', () => {
    expect(buildListQuery({ estado: 'publicado', contenido: 'sin_multimedia' }, ' cable ')).toBe(
      '?estado=publicado&contenido=sin_multimedia&q=cable',
    );
  });
});

describe('emptyMessage', () => {
  it('describes the combination and the search', () => {
    expect(emptyMessage({ estado: 'activos', contenido: 'cualquiera' }, '')).toBe('No hay productos activos.');
    expect(emptyMessage({ estado: 'pendiente', contenido: 'sin_multimedia' }, ' cable ')).toBe(
      'No hay productos pendientes sin fotos ni vídeo que coincidan con «cable».',
    );
    expect(emptyMessage({ estado: 'resena_generada', contenido: 'completo' }, '')).toBe(
      'No hay productos con reseña generada con feedback, estrellas y fotos o vídeo.',
    );
  });
});

describe('multimedia badge', () => {
  it('does not warn about missing photos when there is a video', () => {
    expect(badgesFor({ ...base, has_video: true }).find((x) => x.key === 'photos')?.tone).toBe('neutral');
  });
});

describe('filter rows', () => {
  it('lists the chips of each row in order', () => {
    expect(ESTADO_CHIPS.map((c) => c.label)).toEqual(['Activos', 'Pendiente', 'Listo', 'Reseña generada', 'En espera', 'Publicado']);
    expect(CONTENIDO_CHIPS.map((c) => c.label)).toEqual(['Cualquiera', 'Sin multimedia', 'Sin feedback o estrellas', 'Completo']);
  });
});

describe('badgesFor', () => {
  it('flags missing data', () => {
    const b = Object.fromEntries(badgesFor(base).map((x) => [x.key, x]));
    expect(b.photos).toMatchObject({ label: '0 fotos', tone: 'warn' });
    expect(b.video.label).toBe('Sin vídeo');
    expect(b.feedback).toMatchObject({ label: 'Sin feedback', tone: 'warn' });
    expect(b.stars).toMatchObject({ label: 'Sin estrellas', tone: 'warn' });
    expect(b.estado.label).toBe('Pendiente');
  });
  it('shows complete data', () => {
    const b = Object.fromEntries(
      badgesFor({ ...base, photo_count: 1, has_video: true, has_feedback: true, estrellas: 4, estado: 'listo' }).map((x) => [x.key, x]),
    );
    expect(b.photos).toMatchObject({ label: '1 foto', tone: 'ok' });
    expect(b.video).toMatchObject({ label: 'Vídeo', tone: 'ok' });
    expect(b.feedback.tone).toBe('ok');
    expect(b.stars.label).toContain('4');
    expect(b.estado.label).toBe('Listo');
  });
});

describe('roles', () => {
  it('write: admin and vine_admin only', () => {
    expect(canWrite(['admin'])).toBe(true);
    expect(canWrite(['vine_admin'])).toBe(true);
    expect(canWrite(['vine_invitado'])).toBe(false);
    expect(canWrite(['familia'])).toBe(false);
  });
  it('read: adds vine_invitado, excludes familia/invitado', () => {
    expect(canRead(['vine_invitado'])).toBe(true);
    expect(canRead(['familia'])).toBe(false);
    expect(canRead(['invitado'])).toBe(false);
    expect(canRead([])).toBe(false);
  });
});
