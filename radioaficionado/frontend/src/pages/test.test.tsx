import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/keycloak', () => ({ default: { token: 't', updateToken: async () => true, tokenParsed: { realm_access: { roles: ['admin'] } } } }));

import { Rutas } from '../App';
import { AHORA, correccion, descanso, examen, pregunta, practica, temario, terminado } from '../test/datos';
import { Fallo, servidor, SIN_RED } from '../test/servidor';

const abrir = () => render(<MemoryRouter initialEntries={['/t/7']}><Rutas admin={false} /></MemoryRouter>);
const avanzar = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const boton = (name: string | RegExp) => screen.getByRole('button', { name });
/** The answer of the server to a saved option. */
const guardada = (p: { ruta: string; cuerpo: unknown }) => ({ n: Number(p.ruta.split('/').at(-1)), elegidaId: (p.cuerpo as { opcionId: number }).opcionId, ahora: '', restanteMs: 1 });

/** Like the server: each answer brings the time really left. */
const enMarcha = (ms: number) => {
  const fin = performance.now() + ms;
  return () => examen(fin - performance.now());
};

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ now: AHORA, toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('timed part', () => {
  it('shows the time left according to the server, even if this clock is wrong', async () => {
    vi.setSystemTime(AHORA + 3 * 3_600_000);
    servidor({ 'GET /tests/7': enMarcha(20 * 60_000) });
    abrir();
    await avanzar(0);
    expect(screen.getByRole('timer')).toHaveTextContent('20:00');
    await avanzar(61_000);
    expect(screen.getByRole('timer')).toHaveTextContent('18:59');
  });

  it('announces only the 5 and 1 minute marks', async () => {
    servidor({ 'GET /tests/7': enMarcha(5 * 60_000 + 2000) });
    const { container } = abrir();
    await avanzar(0);
    const aviso = container.querySelector('[aria-live=assertive]')!;
    expect(aviso).toBeEmptyDOMElement();
    await avanzar(3000);
    expect(aviso).toHaveTextContent('Quedan 5 minutos');
    await avanzar(4 * 60_000);
    expect(aviso).toHaveTextContent('Queda 1 minuto');
  });

  it('at 0 asks the server, never delivers by itself, and insists calmly without connection', async () => {
    const s = servidor({ 'GET /tests/7': examen(2000) });
    abrir();
    await avanzar(1500);
    s.rutas['GET /tests/7'] = SIN_RED;
    await avanzar(600);
    expect(screen.getByText(/Se ha acabado el tiempo/)).toBeInTheDocument();
    expect(s.hechas('GET /tests/7')).toHaveLength(2);
    await avanzar(2500);
    expect(s.hechas('GET /tests/7')).toHaveLength(2);
    s.rutas['GET /tests/7'] = descanso();
    await avanzar(1000);
    expect(boton('Empezar Normativa')).toBeInTheDocument();
    await avanzar(10_000);
    expect(s.hechas('GET /tests/7')).toHaveLength(3);
    expect(s.hechas('POST')).toHaveLength(0);
  });

  it('goes on if the server says that there is time left', async () => {
    const s = servidor({ 'GET /tests/7': examen(2000), 'PUT /tests/7/preguntas/1': guardada });
    abrir();
    await avanzar(0);
    s.rutas['GET /tests/7'] = examen(10 * 60_000);
    await avanzar(2100);
    expect(screen.queryByText(/Se ha acabado el tiempo/)).toBeNull();
    expect(screen.getByRole('timer')).toHaveTextContent('10:00');
    fireEvent.click(screen.getByRole('radio', { name: 'Opción 1.1' }));
    await avanzar(0);
    expect(s.hechas('PUT')).toHaveLength(1);
    expect(s.hechas('POST')).toHaveLength(0);
  });

  it('is not affected by a jump of the clock of the device', async () => {
    const s = servidor({ 'GET /tests/7': examen(20 * 60_000) });
    abrir();
    await avanzar(1000);
    vi.setSystemTime(AHORA + 5 * 3_600_000);
    await avanzar(1000);
    expect(screen.getByRole('timer')).toHaveTextContent('19:58');
    expect(s.peticiones).toHaveLength(1);
  });

  it('sends what was left unsaved before asking at 0', async () => {
    const s = servidor({ 'GET /tests/7': examen(2000), 'PUT /tests/7/preguntas/1': SIN_RED });
    abrir();
    await avanzar(0);
    fireEvent.click(screen.getByRole('radio', { name: 'Opción 1.1' }));
    await avanzar(1000);
    s.rutas['PUT /tests/7/preguntas/1'] = guardada;
    s.rutas['GET /tests/7'] = descanso();
    await avanzar(1100);
    expect(s.peticiones.map((p) => p.metodo)).toEqual(['GET', 'PUT', 'PUT', 'GET']);
    expect(boton('Empezar Normativa')).toBeInTheDocument();
  });

  it('a slow reload does not bring back a part already delivered', async () => {
    let contestarTarde = () => {};
    const s = servidor({ 'GET /tests/7': examen(60_000), 'POST /tests/7/partes/tecnica/entregar': descanso() });
    abrir();
    await avanzar(0);
    s.rutas['GET /tests/7'] = () => new Promise((ok) => { contestarTarde = () => ok(examen(50_000)); });
    fireEvent(document, new Event('visibilitychange'));
    await avanzar(0);
    fireEvent.click(boton('Entregar'));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Entregar' }));
    await avanzar(0);
    contestarTarde();
    await avanzar(0);
    expect(boton('Empezar Normativa')).toBeInTheDocument();
  });

  it('asks the server for the time when the page is shown again', async () => {
    const s = servidor({ 'GET /tests/7': examen(20 * 60_000) });
    abrir();
    await avanzar(0);
    s.rutas['GET /tests/7'] = examen(4 * 60_000);
    fireEvent(document, new Event('visibilitychange'));
    await avanzar(0);
    expect(screen.getByRole('timer')).toHaveTextContent('4:00');
  });

  it('recovers the saved answers and opens the first blank one', async () => {
    servidor({ 'GET /tests/7': examen(60_000, { preguntas: [pregunta(1, { elegidaId: 12 }), pregunta(2)] }) });
    abrir();
    await avanzar(0);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Enunciado 2');
    fireEvent.click(boton('Anterior'));
    expect(screen.getByRole('radio', { name: 'Opción 1.2' })).toBeChecked();
  });

  it('says how many are blank before delivering', async () => {
    const s = servidor({ 'GET /tests/7': examen(60_000), 'PUT /tests/7/preguntas/1': guardada, 'POST /tests/7/partes/tecnica/entregar': descanso() });
    abrir();
    await avanzar(0);
    fireEvent.click(screen.getByRole('radio', { name: 'Opción 1.3' }));
    await avanzar(0);
    fireEvent.click(boton('Entregar'));
    const dialogo = screen.getByRole('dialog');
    expect(dialogo).toHaveTextContent('2 preguntas en blanco');
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Entregar' }));
    await avanzar(0);
    expect(s.hechas('PUT')[0].cuerpo).toEqual({ opcionId: 13 });
    expect(boton('Empezar Normativa')).toBeInTheDocument();
  });

  it('shows the state of every question in the navigator', async () => {
    servidor({ 'GET /tests/7': examen(60_000, { preguntas: [pregunta(1, { elegidaId: 12 }), pregunta(2)] }) });
    abrir();
    await avanzar(0);
    fireEvent.click(boton('Marcar para revisar'));
    fireEvent.click(boton(/Ver todas/));
    expect(boton('Pregunta 1, contestada')).toBeInTheDocument();
    expect(boton('Pregunta 2, en blanco, marcada')).toHaveAttribute('aria-current', 'true');
  });
});

describe('answers that cannot be saved', () => {
  it('are shown, retried and block the delivery', async () => {
    const s = servidor({ 'GET /tests/7': examen(60_000), 'PUT /tests/7/preguntas/1': SIN_RED });
    abrir();
    await avanzar(0);
    fireEvent.click(screen.getByRole('radio', { name: 'Opción 1.1' }));
    await avanzar(0);
    expect(screen.getByRole('alert')).toHaveTextContent('1 respuesta sin guardar');

    fireEvent.click(boton('Entregar'));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Entregar' }));
    await avanzar(0);
    expect(screen.getByRole('dialog')).toHaveTextContent('Hay respuestas sin guardar');
    expect(s.hechas('POST')).toHaveLength(0);

    s.rutas['PUT /tests/7/preguntas/1'] = guardada;
    await avanzar(4000);
    expect(screen.queryByText(/respuesta sin guardar/)).toBeNull();
    expect(localStorage.getItem('radioaficionado:pendientes:7')).toBeNull();
  });

  it('survive closing the page', async () => {
    const s = servidor({ 'GET /tests/7': examen(60_000), 'PUT /tests/7/preguntas/1': SIN_RED });
    const { unmount } = abrir();
    await avanzar(0);
    fireEvent.click(screen.getByRole('radio', { name: 'Opción 1.4' }));
    await avanzar(0);
    unmount();

    s.rutas['PUT /tests/7/preguntas/1'] = guardada;
    const antes = s.hechas('PUT').length;
    abrir();
    await avanzar(0);
    expect(s.hechas('PUT').slice(antes).map((p) => p.cuerpo)).toEqual([{ opcionId: 14 }]);
    fireEvent.click(boton('Anterior'));
    expect(screen.getByRole('radio', { name: 'Opción 1.4' })).toBeChecked();
  });

  it('keep the last choice when it changes while saving', async () => {
    const esperas: (() => void)[] = [];
    const s = servidor({ 'GET /tests/7': examen(60_000), 'PUT /tests/7/preguntas/1': (p: never) => new Promise((ok) => { esperas.push(() => ok(guardada(p))); }) });
    abrir();
    await avanzar(0);
    fireEvent.click(screen.getByRole('radio', { name: 'Opción 1.1' }));
    await avanzar(0);
    fireEvent.click(screen.getByRole('radio', { name: 'Opción 1.2' }));
    await avanzar(0);
    expect(s.hechas('PUT')).toHaveLength(1);
    esperas[0]();
    await avanzar(0);
    expect(s.hechas('PUT').map((p) => p.cuerpo)).toEqual([{ opcionId: 11 }, { opcionId: 12 }]);
  });

  it('are reported when the part was over before they arrived', async () => {
    const s = servidor({
      'GET /tests/7': examen(60_000),
      'PUT /tests/7/preguntas/1': () => {
        s.rutas['GET /tests/7'] = descanso();
        return new Fallo(409, { error: 'ParteEntregada', message: 'x' });
      },
    });
    abrir();
    await avanzar(0);
    fireEvent.click(screen.getByRole('radio', { name: 'Opción 1.1' }));
    await avanzar(0);
    expect(screen.getByRole('alert')).toHaveTextContent('No se ha podido confirmar que 1 respuesta llegara');
    expect(boton('Empezar Normativa')).toBeInTheDocument();
  });
});

describe('practice', () => {
  it('corrects on demand, not when choosing', async () => {
    const s = servidor({ 'GET /tests/7': practica(), 'PUT /tests/7/preguntas/1': { n: 1, elegidaId: 12, ahora: '', terminado: false, correccion: correccion(1, false) } });
    abrir();
    await avanzar(0);
    expect(boton('Comprobar')).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: 'Opción 1.2' }));
    expect(s.hechas('PUT')).toHaveLength(0);
    fireEvent.click(boton('Comprobar'));
    await avanzar(0);
    expect(screen.getByRole('status')).toHaveTextContent('Incorrecta');
    expect(screen.getByRole('status')).toHaveFocus();
    expect(screen.getByText('Porque sí 1')).toBeInTheDocument();
    expect(screen.getByText('Respuesta correcta').closest('li')).toHaveTextContent('Opción 1.1');
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    fireEvent.click(boton('Siguiente'));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Enunciado 2');
  });

  it('says why it cannot be answered during an exam', async () => {
    servidor({ 'GET /tests/7': practica(), 'PUT /tests/7/preguntas/1': new Fallo(409, { error: 'ExamenEnCurso', message: 'Tienes un simulacro sin terminar.', testId: 9 }) });
    abrir();
    await avanzar(0);
    fireEvent.click(screen.getByRole('radio', { name: 'Opción 1.2' }));
    fireEvent.click(boton('Comprobar'));
    await avanzar(0);
    expect(screen.getByRole('alert')).toHaveTextContent('Tienes un simulacro sin terminar.');
    expect(screen.queryByText('Respuesta correcta')).toBeNull();
  });

  it('goes to the results after the last one', async () => {
    const s = servidor({
      'GET /temas': temario(),
      'GET /tests/7': practica({ preguntas: [pregunta(1, { elegidaId: 11, correccion: correccion(1, true) }), pregunta(2)] }),
      'PUT /tests/7/preguntas/2': { n: 2, elegidaId: 21, ahora: '', terminado: true, correccion: correccion(2, true) },
    });
    abrir();
    await avanzar(0);
    fireEvent.click(screen.getByRole('radio', { name: 'Opción 2.1' }));
    fireEvent.click(boton('Comprobar'));
    await avanzar(0);
    // A failure is told over the question, which stays on screen.
    s.rutas['GET /tests/7'] = SIN_RED;
    fireEvent.click(screen.getAllByRole('button', { name: 'Ver resultado' })[0]);
    await avanzar(0);
    expect(screen.getByRole('alert')).toHaveTextContent('No se ha podido cargar el resultado. Sin conexión');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Enunciado 2');
    s.rutas['GET /tests/7'] = { ...terminado(), modo: 'practica', aprobado: null };
    fireEvent.click(screen.getAllByRole('button', { name: 'Ver resultado' })[0]);
    await avanzar(0);
    expect(screen.getByRole('heading', { level: 1, name: 'Resultado' })).toBeInTheDocument();
  });
});

describe('results', () => {
  it('needs both parts, starts with the wrong ones and never opens unsafe links', async () => {
    servidor({ 'GET /temas': temario(), 'GET /tests/7': terminado() });
    abrir();
    await avanzar(0);
    expect(screen.getByRole('heading', { level: 1, name: 'No aprobado' })).toBeInTheDocument();
    expect(screen.getByText('Aprobada')).toBeInTheDocument();
    expect(screen.getByText('No aprobada: hacen falta 15')).toBeInTheDocument();
    expect(screen.queryByText('Enunciado 1')).toBeNull();
    expect(screen.getByText('Sin contestar')).toBeInTheDocument();
    const enlaces = screen.getAllByRole('link', { name: /propia/ });
    expect(enlaces).toHaveLength(1);
    expect(enlaces[0]).toHaveAttribute('rel', 'noopener noreferrer');
    fireEvent.click(screen.getByRole('radio', { name: 'Todas (3)' }));
    expect(screen.getByText('Enunciado 1')).toBeInTheDocument();
  });

  it('lets the user report a question', async () => {
    const s = servidor({ 'GET /temas': temario(), 'GET /tests/7': terminado(), 'POST /preguntas/102/reportes': { ok: true } });
    abrir();
    await avanzar(0);
    fireEvent.click(screen.getAllByRole('button', { name: 'Reportar pregunta' })[0]);
    const dialogo = screen.getByRole('dialog');
    fireEvent.change(within(dialogo).getByRole('combobox'), { target: { value: 'otro' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Enviar' }));
    await avanzar(0);
    expect(within(dialogo).getByRole('alert')).toHaveTextContent('Cuenta qué le pasa');
    fireEvent.change(within(dialogo).getByRole('textbox'), { target: { value: 'Falta la figura' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Enviar' }));
    vi.useRealTimers();
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveTextContent('Gracias por avisar'));
    expect(s.hechas('POST')[0].cuerpo).toEqual({ motivo: 'otro', comentario: 'Falta la figura' });
  });
});
