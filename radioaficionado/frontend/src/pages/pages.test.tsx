import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/keycloak', () => ({ default: { token: 't', updateToken: async () => true, tokenParsed: { realm_access: { roles: ['admin'] } } } }));

import { Rutas } from '../App';
import { examen, preguntaBanco, progreso, resumen, temario } from '../test/datos';
import { Fallo, servidor } from '../test/servidor';

const abrir = (ruta: string, admin = false) => render(<MemoryRouter initialEntries={[ruta]}><Rutas admin={admin} /></MemoryRouter>);
const inicio = { 'GET /temas': temario(), 'GET /tests/activo': { examen: null, practica: null }, 'GET /progreso': progreso() };

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('home', () => {
  it('shows how many of the last mocks qualify and the statistics', async () => {
    servidor({ ...inicio });
    abrir('/');
    expect(await screen.findByText(/2 de 5 simulacros recientes/)).toBeInTheDocument();
    expect(screen.getByText('75 %')).toBeInTheDocument();
    expect(screen.queryByText('Listo para pedir fecha')).toBeNull();
  });

  it('says when it is time to ask for a date', async () => {
    servidor({ ...inicio, 'GET /progreso': progreso({ listo: { listo: true, cumplen: 5, necesarios: 5, aciertos: 25 } }) });
    abrir('/');
    expect(await screen.findByText('Listo para pedir fecha')).toBeInTheDocument();
  });

  it('explains why a mock cannot start', async () => {
    servidor({ ...inicio, 'GET /temas': temario({ t1: 12 }) });
    abrir('/');
    expect(await screen.findByText(/Electricidad y radioelectricidad tiene 12 de 30/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Empezar simulacro' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Normativa' })).toBeEnabled();
  });

  it('starts the clock only after confirming', async () => {
    const s = servidor({ ...inicio, 'POST /tests': examen(60_000), 'GET /tests/7': examen(60_000) });
    abrir('/');
    fireEvent.click(await screen.findByRole('button', { name: 'Empezar simulacro' }));
    expect(s.hechas('POST')).toHaveLength(0);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Empezar' }));
    await waitFor(() => expect(s.hechas('GET /tests/7')).toHaveLength(1));
    expect(s.hechas('POST')[0].cuerpo).toEqual({ modo: 'simulacro' });
  });

  it('offers to continue the exam in progress instead of starting another', async () => {
    servidor({ ...inicio, 'GET /tests/activo': { examen: { ...examen(600_000), totalPreguntas: 60, contestadas: 4 }, practica: null } });
    abrir('/');
    expect(await screen.findByRole('link', { name: 'Continuar' })).toHaveAttribute('href', '/t/7');
    expect(screen.getByText(/quedan 10:00 · 4 de 60 contestadas/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Empezar simulacro' })).toBeDisabled();
  });

  it('closes practice and review while an exam is open', async () => {
    const abierto = { ...examen(600_000), totalPreguntas: 60 };
    servidor({ ...inicio, 'GET /tests/activo': { examen: abierto, practica: { ...abierto, id: 8, modo: 'practica' } } });
    abrir('/');
    expect(await screen.findByRole('button', { name: 'Elegir temas' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Repasar' })).toBeDisabled();
    expect(screen.getAllByText('No disponible mientras tengas un simulacro sin terminar.')).toHaveLength(2);
    expect(screen.getAllByRole('link', { name: 'Continuar' }).map((a) => a.getAttribute('href'))).toEqual(['/t/7']);
    expect(screen.getByText('Podrás seguir cuando termines el simulacro.')).toBeInTheDocument();
  });

  it('tells it if the exam was started somewhere else before the review', async () => {
    const s = servidor({ ...inicio, 'POST /tests': new Fallo(409, { error: 'ExamenEnCurso', message: 'Tienes un simulacro sin terminar.', testId: 7 }) });
    abrir('/');
    fireEvent.click(await screen.findByRole('button', { name: 'Repasar' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Empezar' }));
    expect(await screen.findByText('Tienes un simulacro sin terminar.')).toBeInTheDocument();
    expect(s.hechas('GET /tests/7')).toHaveLength(0);
  });

  it('opens the exam that was already running somewhere else', async () => {
    const s = servidor({ ...inicio, 'POST /tests': new Fallo(409, { error: 'ExamenEnCurso', message: 'x', testId: 7 }), 'GET /tests/7': examen(60_000) });
    abrir('/');
    fireEvent.click(await screen.findByRole('button', { name: 'Empezar simulacro' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Empezar' }));
    await waitFor(() => expect(s.hechas('GET /tests/7')).toHaveLength(1));
  });

  it('limits the review to the pending ones', async () => {
    const s = servidor({ ...inicio });
    abrir('/');
    fireEvent.click(await screen.findByRole('button', { name: 'Repasar' }));
    const numero = screen.getByRole('spinbutton');
    expect(numero).toHaveValue(4);
    fireEvent.change(numero, { target: { value: '5' } });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Empezar' }));
    expect(await screen.findByText('Elige entre 1 y 4 preguntas')).toBeInTheDocument();
    expect(s.hechas('POST')).toHaveLength(0);
  });
});

describe('practice set-up', () => {
  it('cannot start during an exam, also if it began after opening the page', async () => {
    const s = servidor({ 'GET /temas': temario(), 'GET /tests/activo': inicio['GET /tests/activo'], 'POST /tests': new Fallo(409, { error: 'ExamenEnCurso', message: 'Tienes un simulacro sin terminar.', testId: 7 }) });
    abrir('/practica');
    fireEvent.click(await screen.findByRole('button', { name: 'Empezar práctica' }));
    s.rutas['GET /tests/activo'] = { examen: { ...examen(60_000), totalPreguntas: 60 }, practica: null };
    expect(await screen.findByText('Tienes un simulacro sin terminar.')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Continuar el simulacro' })).toHaveAttribute('href', '/t/7');
    expect(screen.getByRole('button', { name: 'Empezar práctica' })).toBeDisabled();
  });

  it('only allows what is available in the chosen topics', async () => {
    const s = servidor({ 'GET /temas': temario({ n1: 8 }), 'GET /tests/activo': inicio['GET /tests/activo'], 'POST /tests': examen(60_000), 'GET /tests/7': examen(60_000) });
    abrir('/practica');
    expect(await screen.findByRole('checkbox', { name: /Componentes/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: 'Normativa' }));
    expect(screen.queryByRole('checkbox', { name: /Teoría/ })).toBeNull();
    expect(screen.getByText('8 preguntas disponibles.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Empezar práctica' })).toBeDisabled();
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Empezar práctica' }));
    await waitFor(() => expect(s.hechas('POST')).toHaveLength(1));
    expect(s.hechas('POST')[0].cuerpo).toEqual({ modo: 'practica', temas: ['n1'], numero: 8 });
  });
});

describe('progress', () => {
  it('has the evolution as text too and explains the percentage', async () => {
    const simulacros = [{ id: 1, fecha: '2026-12-01T10:00:00Z', aciertos: { tecnica: 14, normativa: 20 } }, { id: 2, fecha: '2026-12-02T10:00:00Z', aciertos: { tecnica: 26, normativa: 27 } }];
    servidor({ 'GET /progreso': progreso({ simulacros }), 'GET /tests': { total: 0, tests: [] } });
    abrir('/progreso');
    expect(await screen.findByRole('img', { name: /Evolución de 2 simulacros. Último: Electricidad 26 de 30, Normativa 27 de 30/ })).toBeInTheDocument();
    expect(screen.getByText('14 de 30')).toBeInTheDocument();
    expect(screen.getByText(/las que dejaste en blanco cuentan como falladas/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /75 % de acierto en 60 preguntas corregidas/ })).toBeInTheDocument();
  });
});

describe('administration', () => {
  const admin = { 'GET /admin/resumen': resumen() };

  it('is not reachable without the role', async () => {
    servidor({ ...inicio });
    abrir('/admin');
    expect(await screen.findByRole('heading', { name: 'Tu examen de radioaficionado' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Administrar preguntas' })).toBeNull();
  });

  it('is linked from the home page for administrators', async () => {
    servidor({ ...inicio });
    abrir('/', true);
    expect(await screen.findByRole('link', { name: 'Administrar preguntas' })).toHaveAttribute('href', '/admin');
  });

  it('works through the queue', async () => {
    const s = servidor({
      ...admin,
      'GET /admin/reportes': [{ id: 3, preguntaId: 9, motivo: 'normativa_derogada', comentario: 'Ya no vale', createdAt: '2026-12-01T10:00:00Z', parte: 'normativa', tema: 'n1', enunciado: 'La avisada', estadoPregunta: 'verificada' }],
      'GET /admin/preguntas': (p: { ruta: string }) => (p.ruta.includes('dudosa') ? { total: 1, preguntas: [preguntaBanco()] } : { total: 0, preguntas: [] }),
      'PATCH /admin/preguntas/5/estado': new Fallo(422, { error: 'NoVerificable', message: 'Falta la explicación' }),
      'POST /admin/reportes/3/resolver': {},
    });
    abrir('/admin?ver=cola', true);
    expect(await screen.findByText(/La normativa está derogada: Ya no vale/)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Verificar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Pregunta #5: Falta la explicación');
    fireEvent.click(screen.getByRole('button', { name: 'Resuelto' }));
    await waitFor(() => expect(s.hechas('POST /admin/reportes/3/resolver')).toHaveLength(1));
    await waitFor(() => expect(s.hechas('GET /admin/reportes')).toHaveLength(2));
  });

  it('warns about a similar question and saves only if told to', async () => {
    const s = servidor({
      ...admin,
      'POST /admin/preguntas': (p: { ruta: string }) => (p.ruta.endsWith('forzar=1') ? preguntaBanco()
        : new Fallo(409, { error: 'PosibleDuplicada', message: 'Hay preguntas parecidas', similares: [{ origen: 'banco', ref: 12, clave: null, estado: 'verificada', enunciado: 'Casi igual', similitud: 0.93 }] })),
    });
    abrir('/admin', true);
    fireEvent.click(await screen.findByRole('button', { name: 'Nueva pregunta' }));
    fireEvent.change(await screen.findByLabelText('Enunciado'), { target: { value: 'Nueva' } });
    fireEvent.click(screen.getByRole('radio', { name: 'La opción C es la correcta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText(/#12 \(Verificada, 93 %\): Casi igual/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar igualmente' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(s.hechas('POST').map((p) => p.ruta)).toEqual(['/admin/preguntas', '/admin/preguntas?forzar=1']);
    expect(s.hechas('POST')[1].cuerpo).toMatchObject({ enunciado: 'Nueva', correcta: 2, estado: 'borrador' });
  });

  it('previews an import and saves nothing until it is confirmed', async () => {
    const fila = { fila: 2, resultado: 'valida', parte: 'tecnica', tema: 't1', enunciado: 'Buena', estado: 'borrador', mensajes: [], similar: null };
    const cuentas = { total: 3, validas: 1, duplicadas: 0, contradictorias: 1, errores: 1 };
    const s = servidor({
      ...admin,
      'POST /admin/importar/previa': { ...cuentas, filas: [fila, { ...fila, fila: 3, resultado: 'error', enunciado: 'Mala', mensajes: ['Faltan opciones'] }, { ...fila, fila: 4, resultado: 'contradictoria', enunciado: 'Otra' }] },
      'POST /admin/importar': { ...cuentas, importadas: 2 },
    });
    abrir('/admin?ver=importar', true);
    const archivo = new File(['parte;tema'], 'banco.csv', { type: 'text/csv' });
    archivo.text = async () => 'parte;tema'; // jsdom has no Blob.text
    fireEvent.change(await screen.findByLabelText(/Archivo JSON o CSV/), { target: { files: [archivo] } });
    expect(await screen.findByText('Faltan opciones')).toBeInTheDocument();
    expect(s.hechas('POST /admin/importar').map((p) => p.ruta)).toEqual(['/admin/importar/previa']);
    expect(s.hechas('POST')[0].cuerpo).toEqual({ formato: 'csv', contenido: 'parte;tema' });

    expect(screen.getByRole('button', { name: 'Importar 1 pregunta' })).toBeEnabled();
    fireEvent.click(screen.getByRole('checkbox', { name: /contradictorias/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Importar 2 preguntas' }));
    expect(await screen.findByText('2 preguntas importadas.')).toBeInTheDocument();
    expect(s.hechas('POST')[1].cuerpo).toEqual({ formato: 'csv', contenido: 'parte;tema', incluirContradictorias: true });
  });
});
