import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Campo } from '../components/FormDialog';
import Pagina, { Cargando, ErrorCarga } from '../components/Pagina';
import { PARTE_CORTA, plural } from '../lib/formato';
import { useCarga } from '../lib/useCarga';
import * as api from '../services/api';
import type { Parte } from '../types';
import { SIN_PRACTICA } from './InicioPage';

const MAXIMO = 100;

export default function PracticaPage() {
  const navigate = useNavigate();
  const { datos, error, recargar } = useCarga('practica', async () => {
    const [temario, activos] = await Promise.all([api.obtenerTemario(), api.testsActivos()]);
    return { temario, examen: activos.examen };
  });
  const temario = datos?.temario;
  const examen = datos?.examen;
  const [parte, setParte] = useState<Parte | 'ambas'>('ambas');
  // What is excluded, so that every topic starts selected.
  const [quitados, setQuitados] = useState<ReadonlySet<string>>(new Set());
  const [numero, setNumero] = useState('10');
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState('');

  const partes = temario?.partes.filter((p) => parte === 'ambas' || p.id === parte) ?? [];
  const visibles = partes.flatMap((p) => p.temas).filter((t) => t.verificadas > 0);
  const elegidos = visibles.filter((t) => !quitados.has(t.id));
  const disponibles = elegidos.reduce((n, t) => n + t.verificadas, 0);
  const maximo = Math.min(disponibles, MAXIMO);
  const n = Number(numero);
  const valido = Number.isInteger(n) && n >= 1 && n <= maximo;

  const alternar = (ids: string[], incluir: boolean) =>
    setQuitados((q) => {
      const r = new Set(q);
      for (const id of ids) incluir ? r.delete(id) : r.add(id);
      return r;
    });

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (!valido || enviando) return;
    setEnviando(true);
    setFallo('');
    try {
      const t = await api.crearTest({ modo: 'practica', temas: elegidos.map((x) => x.id), numero: n });
      navigate(`/t/${t.id}`);
    } catch (err) {
      setFallo(err instanceof Error ? err.message : 'No se ha podido empezar');
      setEnviando(false);
      if (err instanceof api.ApiError && ['PreguntasInsuficientes', 'ExamenEnCurso'].includes(err.codigo)) void recargar();
    }
  };

  return (
    <Pagina titulo="Práctica" volver={{ a: '/', texto: 'Inicio' }}>
      {error && <ErrorCarga error={error} onReintentar={recargar} aviso={!!temario} />}
      {!temario && !error && <Cargando />}
      {temario && (
        <form onSubmit={enviar} noValidate>
          <div className="cabecera"><h1>Práctica</h1></div>
          {examen && <p className="aviso-info" role="note">{SIN_PRACTICA} <Link to={`/t/${examen.id}`}>Continuar el simulacro</Link></p>}
          <fieldset className="segmentos">
            <legend className="solo-lector">Parte del examen</legend>
            {(['ambas', 'tecnica', 'normativa'] as const).map((p) => (
              <label key={p}>
                <input type="radio" name="parte" value={p} checked={parte === p} onChange={() => setParte(p)} />
                <span>{p === 'ambas' ? 'Las dos' : PARTE_CORTA[p]}</span>
              </label>
            ))}
          </fieldset>

          {partes.map((p) => {
            const conPreguntas = p.temas.filter((t) => t.verificadas > 0).map((t) => t.id);
            const todos = conPreguntas.every((id) => !quitados.has(id));
            return (
              <fieldset key={p.id} className="grupo">
                <legend className="solo-lector">{p.nombre}</legend>
                <div className="grupo__titulo">
                  <h2 aria-hidden="true">{p.nombre}</h2>
                  <button type="button" className="btn btn--texto" aria-label={`${todos ? 'Quitar' : 'Marcar'} todos los temas de ${p.nombre}`}
                    onClick={() => alternar(conPreguntas, !todos)}>{todos ? 'Quitar todos' : 'Marcar todos'}</button>
                </div>
                <div className="lista">
                  {p.temas.map((t) => (
                    <label key={t.id} className={`fila casilla ${t.verificadas === 0 ? 'casilla--vacia' : ''}`}>
                      <input type="checkbox" disabled={t.verificadas === 0} checked={t.verificadas > 0 && !quitados.has(t.id)}
                        onChange={(e) => alternar([t.id], e.target.checked)} />
                      <span className="casilla__texto">{t.nombre}</span>
                      <span className="casilla__n">{t.verificadas}<span className="solo-lector"> {t.verificadas === 1 ? 'pregunta' : 'preguntas'}</span></span>
                    </label>
                  ))}
                </div>
              </fieldset>
            );
          })}

          <Campo etiqueta="Número de preguntas"
            ayuda={elegidos.length === 0 ? 'Elige al menos un tema.' : `${plural(disponibles, 'pregunta disponible', 'preguntas disponibles')}${disponibles > MAXIMO ? `, hasta ${MAXIMO} por práctica` : ''}.`}>
            <input className="input" type="number" inputMode="numeric" min={1} max={maximo} value={numero}
              aria-invalid={!valido} onChange={(e) => setNumero(e.target.value)} />
          </Campo>
          {elegidos.length > 0 && !valido && <p className="form-alert" role="alert">Elige entre 1 y {maximo} preguntas.</p>}
          {fallo && <p className="form-alert" role="alert">{fallo}</p>}
          <button type="submit" className="btn btn--primary btn--ancho" disabled={!valido || enviando || !!examen}>{enviando ? 'Un momento…' : 'Empezar práctica'}</button>
        </form>
      )}
    </Pagina>
  );
}
