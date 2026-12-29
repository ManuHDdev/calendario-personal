import type {
  Estado, Filtro, Formato, Motivo, NuevoTest, Parte, Pregunta, PreguntaInput, Previa, Progreso, RecuentoImportacion, Reporte,
  RespuestaGuardada, Resumen, Temario, Test, TestActivo, TestResumen,
} from '../types';
import keycloak from './keycloak';

const BASE = '/radioaficionado/api';

export class ApiError extends Error {
  constructor(
    /** 0: no connection. */
    public status: number,
    message: string,
    public codigo = '',
    /** Whole error body. */
    public datos: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

async function enviar(method: string, path: string, body?: unknown): Promise<Response> {
  try {
    await keycloak.updateToken(30);
  } catch {
    /* use the current token; the request will 401 if it is really expired */
  }
  const headers: Record<string, string> = { Authorization: `Bearer ${keycloak.token ?? ''}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'Sin conexión con el servidor. Inténtalo de nuevo.');
  }
  if (!res.ok) {
    const datos = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
    if (res.status === 401) throw new ApiError(401, 'Tu sesión ha caducado. Recarga la página.');
    if (res.status === 413) throw new ApiError(413, 'El archivo es demasiado grande.');
    throw new ApiError(res.status, (res.status < 500 && datos.message) || 'Algo ha fallado. Inténtalo de nuevo.', datos.error, datos);
  }
  return res;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await enviar(method, path, body);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export const obtenerTemario = () => request<Temario>('GET', '/temas');
export const obtenerProgreso = () => request<Progreso>('GET', '/progreso');

export const crearTest = (t: NuevoTest) => request<Test>('POST', '/tests', t);
export const testsActivos = () => request<{ examen: TestActivo | null; practica: TestActivo | null }>('GET', '/tests/activo');
export const historial = (pagina: number) => request<{ total: number; tests: TestResumen[] }>('GET', `/tests?pagina=${pagina}`);
export const obtenerTest = (id: string) => request<Test>('GET', `/tests/${encodeURIComponent(id)}`);
export const responder = (id: number, n: number, opcionId: number | null) =>
  request<RespuestaGuardada>('PUT', `/tests/${id}/preguntas/${n}`, { opcionId });
export const iniciarParte = (id: number, parte: Parte) => request<Test>('POST', `/tests/${id}/partes/${parte}/iniciar`);
export const entregarParte = (id: number, parte: Parte) => request<Test>('POST', `/tests/${id}/partes/${parte}/entregar`);
export const terminarTest = (id: number) => request<Test>('POST', `/tests/${id}/terminar`);
export const reportar = (preguntaId: number, r: { motivo: Motivo; comentario: string | null }) =>
  request<{ ok: true }>('POST', `/preguntas/${preguntaId}/reportes`, r);

const consulta = (f: Partial<Filtro>, extra: Record<string, string> = {}) =>
  new URLSearchParams(Object.entries({ ...f, ...extra }).filter(([, v]) => v)).toString();

export const resumenBanco = () => request<Resumen>('GET', '/admin/resumen');
export const listarPreguntas = (f: Partial<Filtro>, pagina: number) =>
  request<{ total: number; preguntas: Pregunta[] }>('GET', `/admin/preguntas?${consulta(f, { pagina: String(pagina) })}`);
export const obtenerPregunta = (id: number) => request<Pregunta>('GET', `/admin/preguntas/${id}`);
export const crearPregunta = (p: PreguntaInput, forzar: boolean) => request<Pregunta>('POST', `/admin/preguntas${forzar ? '?forzar=1' : ''}`, p);
export const editarPregunta = (id: number, p: PreguntaInput, forzar: boolean) =>
  request<Pregunta>('PUT', `/admin/preguntas/${id}${forzar ? '?forzar=1' : ''}`, p);
export const cambiarEstado = (id: number, estado: Estado, nota?: string) =>
  request<Pregunta>('PATCH', `/admin/preguntas/${id}/estado`, { estado, nota });
export const listarReportes = () => request<Reporte[]>('GET', '/admin/reportes');
export const resolverReporte = (id: number) => request<void>('POST', `/admin/reportes/${id}/resolver`);
export const previsualizar = (formato: Formato, contenido: string) => request<Previa>('POST', '/admin/importar/previa', { formato, contenido });
export const importar = (formato: Formato, contenido: string, incluirContradictorias: boolean) =>
  request<RecuentoImportacion & { importadas: number }>('POST', '/admin/importar', { formato, contenido, incluirContradictorias });

/** Downloads need the token, so a plain link does not work. */
export async function descargarBanco(formato: Formato, f: Partial<Filtro>): Promise<void> {
  const res = await enviar('GET', `/admin/exportar?${consulta(f, { formato })}`);
  const nombre = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? `radioaficionado.${formato}`;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
