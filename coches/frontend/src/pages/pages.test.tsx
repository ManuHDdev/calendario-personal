import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Rutas } from '../App';
import { hoyMadrid } from '../lib/formato';
import type { CocheDetalle, CocheResumen, Pieza, PiezaDetalle } from '../types';

vi.mock('../services/keycloak', () => ({
  default: { token: 't', tokenParsed: {}, updateToken: () => Promise.resolve(true) },
}));

type Respuesta = [status: number, body?: unknown];
let rutas: Record<string, Respuesta | (() => Respuesta)>;
let llamadas: { clave: string; body: unknown }[];

const golf: CocheResumen = { id: 1, nombre: 'Golf', matricula: '1234 BCD', kilometros: 100_000, notas: null, avisos: { vencidas: 1, proximas: 0 } };
const aceite: Pieza = {
  id: 10, cocheId: 1, nombre: 'Aceite', categoria: 'motor', intervaloKm: null, intervaloMeses: null,
  ultimoCambio: null, estado: 'sin_datos', proximaFecha: null, proximoKm: null,
};
const detalle: CocheDetalle = {
  ...golf,
  piezas: [aceite, { ...aceite, id: 11, nombre: 'ITV', categoria: 'otros', estado: 'vencido', ultimoCambio: { id: 5, fecha: '2024-01-10', kilometros: 80_000 } }],
};
const itv: PiezaDetalle = {
  ...detalle.piezas[1], coche: golf,
  cambios: [{ id: 5, piezaId: 11, fecha: '2024-01-10', kilometros: 80_000, coste: 45.5, taller: 'Paco', notas: null }],
};

beforeEach(() => {
  llamadas = [];
  rutas = {
    'GET /coches': [200, [golf]],
    'GET /coches/1': [200, detalle],
    'GET /piezas/11': [200, itv],
  };
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const clave = `${init.method} ${url.replace('/coches/api', '')}`;
    llamadas.push({ clave, body: init.body ? JSON.parse(init.body as string) : undefined });
    const r = rutas[clave];
    if (!r) throw new TypeError('network');
    const [status, body] = typeof r === 'function' ? r() : r;
    return new Response(body === undefined ? null : JSON.stringify(body), { status });
  });
});

function Ruta() {
  return <output data-testid="ruta">{useLocation().pathname}</output>;
}
function abrir(ruta: string, escritura = true) {
  render(<MemoryRouter initialEntries={[ruta]}><Rutas escritura={escritura} /><Ruta /></MemoryRouter>);
  return userEvent.setup();
}
const enviado = (clave: string) => llamadas.find((l) => l.clave === clave)?.body;

describe('home', () => {
  it('lists cars and opens one', async () => {
    const user = abrir('/');
    const enlace = await screen.findByRole('link', { name: /Golf/ });
    expect(enlace).toHaveTextContent('1234 BCD');
    expect(enlace).toHaveTextContent('1 vencida');
    await user.click(enlace);
    expect(await screen.findByRole('heading', { level: 1, name: 'Golf' })).toBeInTheDocument();
  });

  it('adds a car from the empty state', async () => {
    rutas['GET /coches'] = [200, []];
    rutas['POST /coches'] = () => {
      rutas['GET /coches'] = [200, [golf]];
      return [201, golf];
    };
    const user = abrir('/');
    await user.click(await screen.findByRole('button', { name: 'Añadir coche' }));
    const dialogo = screen.getByRole('dialog', { name: 'Añadir coche' });
    await user.type(within(dialogo).getByLabelText('Nombre'), 'Golf');
    await user.type(within(dialogo).getByLabelText('Matrícula'), '1234bcd');
    await user.type(within(dialogo).getByLabelText(/Kilómetros/), '100.000');
    await user.click(within(dialogo).getByRole('button', { name: 'Añadir' }));
    expect(await screen.findByRole('link', { name: /Golf/ })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(enviado('POST /coches')).toEqual({ nombre: 'Golf', matricula: '1234bcd', kilometros: 100_000, notas: null });
  });

  it('shows the server message and keeps the form on a duplicate plate', async () => {
    rutas['PATCH /coches/1'] = [409, { message: 'Ya tienes un coche con esa matrícula' }];
    const user = abrir('/');
    await user.click(await screen.findByRole('button', { name: 'Editar Golf' }));
    expect(screen.getByTestId('ruta')).toHaveTextContent('/');
    await user.type(screen.getByLabelText('Nombre'), ' 2');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya tienes un coche con esa matrícula');
    expect(screen.getByLabelText('Nombre')).toHaveValue('Golf 2');
    expect(enviado('PATCH /coches/1')).not.toHaveProperty('kilometros');
  });

  it('deletes only after confirming', async () => {
    rutas['DELETE /coches/1'] = () => {
      rutas['GET /coches'] = [200, []];
      return [204];
    };
    const user = abrir('/');
    await user.click(await screen.findByRole('button', { name: 'Eliminar Golf' }));
    expect(llamadas.some((l) => l.clave.startsWith('DELETE'))).toBe(false);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Eliminar' }));
    expect(await screen.findByText('Aún no hay coches')).toBeInTheDocument();
  });

  it('offers a retry when loading fails', async () => {
    delete rutas['GET /coches'];
    const user = abrir('/');
    expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión');
    rutas['GET /coches'] = [200, [golf]];
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('link', { name: /Golf/ })).toBeInTheDocument();
  });
});

describe('car', () => {
  it('groups parts and registers a change with today and the current km', async () => {
    rutas['POST /piezas/10/cambios'] = [201, {}];
    const user = abrir('/c/1');
    expect(await screen.findByRole('region', { name: 'Motor' })).toHaveTextContent('AceiteSin registros');
    expect(screen.getByRole('region', { name: 'Otros' })).toHaveTextContent('Vencida');
    expect(screen.queryByRole('region', { name: 'Frenos' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Registrar Aceite' }));
    await user.type(screen.getByLabelText(/Coste/), '89,90');
    await user.click(screen.getByRole('button', { name: 'Registrar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(enviado('POST /piezas/10/cambios')).toEqual({ fecha: hoyMadrid(), kilometros: 100_000, coste: 89.9, taller: null, notas: null });
  });

  it('does not reuse the current km for an older date', async () => {
    const user = abrir('/c/1');
    await user.click(await screen.findByRole('button', { name: 'Registrar Aceite' }));
    const fecha = screen.getByLabelText('Fecha');
    await user.clear(fecha);
    await user.type(fecha, '2020-05-01');
    expect(screen.getByLabelText('Kilómetros')).toHaveValue('');
  });

  it('rejects text that is not a number without calling the API', async () => {
    const user = abrir('/c/1');
    await user.click(await screen.findByRole('button', { name: /100.000 km, editar/ }));
    await user.clear(screen.getByLabelText('Kilómetros'));
    await user.type(screen.getByLabelText('Kilómetros'), 'muchos');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('escribe solo números');
    expect(llamadas.some((l) => l.clave.startsWith('PATCH'))).toBe(false);
  });

  it('does not send untouched km, which could be stale', async () => {
    const user = abrir('/c/1');
    await user.click(await screen.findByRole('button', { name: /100.000 km, editar/ }));
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(llamadas.some((l) => l.clave.startsWith('PATCH'))).toBe(false);
  });

  it('adds a custom part', async () => {
    rutas['POST /coches/1/piezas'] = [201, {}];
    const user = abrir('/c/1');
    await user.click(await screen.findByRole('button', { name: 'Añadir pieza' }));
    await user.type(screen.getByLabelText('Nombre'), 'Embrague');
    await user.selectOptions(screen.getByLabelText('Categoría'), 'motor');
    await user.click(screen.getByRole('button', { name: 'Añadir' }));
    await waitFor(() => expect(enviado('POST /coches/1/piezas')).toEqual({ nombre: 'Embrague', categoria: 'motor', intervaloKm: null, intervaloMeses: null }));
  });

  it('shows a not-found page for a deleted car', async () => {
    rutas['GET /coches/9'] = [404, { message: 'El coche no existe o se ha eliminado' }];
    abrir('/c/9');
    expect(await screen.findByRole('heading', { name: 'No encontrado' })).toBeInTheDocument();
  });
});

describe('part', () => {
  it('shows the history and edits an entry', async () => {
    rutas['PUT /cambios/5'] = [200, {}];
    const user = abrir('/c/1/p/11');
    expect(await screen.findByText('80.000 km · 45,50 € · Paco')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Editar registro del 10 ene 2024' }));
    expect(screen.getByLabelText(/Coste/)).toHaveValue('45,5');
    await user.clear(screen.getByLabelText(/Taller/));
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(enviado('PUT /cambios/5')).toEqual({ fecha: '2024-01-10', kilometros: 80_000, coste: 45.5, taller: null, notas: null }));
  });

  it('returns to the car after deleting the part', async () => {
    rutas['DELETE /piezas/11'] = [204];
    const user = abrir('/c/1/p/11');
    await user.click(await screen.findByRole('button', { name: 'Eliminar pieza' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Eliminar' }));
    await waitFor(() => expect(screen.getByTestId('ruta')).toHaveTextContent('/c/1'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Golf' })).toBeInTheDocument();
  });

  it('is not found under another car', async () => {
    abrir('/c/2/p/11');
    expect(await screen.findByRole('heading', { name: 'No encontrado' })).toBeInTheDocument();
  });
});

it.each([['/', 'Mis coches'], ['/c/1', 'Golf'], ['/c/1/p/11', 'ITV']])('read-only role sees no write controls in %s', async (ruta, titulo) => {
  abrir(ruta, false);
  expect(await screen.findByRole('heading', { level: 1, name: titulo })).toBeInTheDocument();
  await act(async () => undefined);
  const botones = screen.queryAllByRole('button').map((b) => b.getAttribute('aria-label'));
  expect(botones).toEqual(['Cambiar a modo oscuro']);
});
