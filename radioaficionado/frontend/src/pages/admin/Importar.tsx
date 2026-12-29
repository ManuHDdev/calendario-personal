import { useState } from 'react';
import { Campo } from '../../components/FormDialog';
import { plural } from '../../lib/formato';
import * as api from '../../services/api';
import type { FilaImportada, Filtro, Formato, Previa, Resumen } from '../../types';
import Filtros, { FILTRO_VACIO } from './Filtros';

const MAX_ARCHIVO = 14 * 1024 * 1024;
const RESULTADO: Record<FilaImportada['resultado'], [texto: string, clase: string]> = {
  error: ['Error', 'chip--mal'],
  contradictoria: ['Contradictoria', 'chip--pronto'],
  duplicada: ['Repetida', ''],
  valida: ['Válida', 'chip--bien'],
};
const ORDEN = Object.keys(RESULTADO) as FilaImportada['resultado'][];
const MOSTRAR = 100;

export default function Importar({ resumen, onCambio }: { resumen: Resumen; onCambio: () => void }) {
  const [archivo, setArchivo] = useState<{ nombre: string; formato: Formato; contenido: string } | null>(null);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [contradictorias, setContradictorias] = useState(false);
  const [trabajando, setTrabajando] = useState('');
  const [error, setError] = useState('');
  const [hecho, setHecho] = useState('');
  const [ver, setVer] = useState<FilaImportada['resultado'] | 'todas'>('todas');
  const [filtro, setFiltro] = useState<Filtro>(FILTRO_VACIO);

  const hacer = async (que: string, accion: () => Promise<void>) => {
    setTrabajando(que);
    setError('');
    try {
      await accion();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setTrabajando('');
    }
  };
  const elegir = (f: File | undefined) => {
    setPrevia(null);
    setArchivo(null);
    setHecho('');
    setContradictorias(false);
    setVer('todas');
    if (!f) return;
    void hacer('previa', async () => {
      const formato = /\.json$/i.test(f.name) ? 'json' : /\.(csv|tsv|txt)$/i.test(f.name) ? 'csv' : null;
      if (!formato) throw new Error('Elige un archivo .json o .csv');
      if (f.size > MAX_ARCHIVO) throw new Error('El archivo pesa demasiado (máximo 14 MB)');
      const contenido = await f.text();
      if (contenido.includes('\ufffd')) throw new Error('El archivo no está en UTF-8 y se perderían los acentos. Guárdalo como «CSV UTF-8».');
      setPrevia(await api.previsualizar(formato, contenido));
      setArchivo({ nombre: f.name, formato, contenido });
    });
  };
  const nuevas = previa ? previa.validas + (contradictorias ? previa.contradictorias : 0) : 0;
  const importar = () => hacer('importar', async () => {
    const r = await api.importar(archivo!.formato, archivo!.contenido, contradictorias);
    setHecho(`${plural(r.importadas, 'pregunta importada', 'preguntas importadas')}.`);
    setPrevia(null);
    setArchivo(null);
    onCambio();
  });
  const filas = previa
    ? previa.filas.filter((f) => ver === 'todas' || f.resultado === ver).sort((a, b) => ORDEN.indexOf(a.resultado) - ORDEN.indexOf(b.resultado) || a.fila - b.fila)
    : [];
  const cuentas = previa && { error: previa.errores, contradictoria: previa.contradictorias, duplicada: previa.duplicadas, valida: previa.validas };

  return (
    <>
      <section className="grupo" aria-labelledby="t-importar">
        <h2 id="t-importar">Importar</h2>
        <div className="tarjeta-form">
          <Campo etiqueta="Archivo JSON o CSV" ayuda="Hasta 2.000 preguntas. Solo se añaden las nuevas; las que ya existen se cambian editándolas. Primero verás qué se va a importar. No se guarda nada hasta que lo confirmes.">
            <input className="input input--archivo" type="file" accept=".json,.csv,.tsv,.txt" disabled={trabajando !== ''}
              onClick={(e) => { e.currentTarget.value = ''; }} onChange={(e) => elegir(e.target.files?.[0])} />
          </Campo>
          <details>
            <summary>Columnas del CSV</summary>
            <p className="texto-suave">clave, parte (tecnica o normativa), tema (t1 a t10, n1 a n9), enunciado, imagen, opcion_a, opcion_b, opcion_c, opcion_d, correcta (a, b, c o d), explicacion, fuente, url, referencia, fecha (AAAA-MM-DD), estado y nota. Sin estado, entran como borrador.</p>
          </details>
          {trabajando === 'previa' && <p role="status">Comprobando el archivo…</p>}
          {error && <p className="form-alert" role="alert">{error}</p>}
          {hecho && <p className="veredicto veredicto--bien" role="status">{hecho}</p>}
        </div>
      </section>

      {previa && cuentas && archivo && (
        <section className="grupo" aria-labelledby="t-previa">
          <h2 id="t-previa">Vista previa de {archivo.nombre}</h2>
          <p role="status" className="texto-suave">
            {plural(previa.total, 'fila', 'filas')}: {plural(previa.validas, 'válida', 'válidas')}, {plural(previa.duplicadas, 'repetida', 'repetidas')}, {plural(previa.contradictorias, 'contradictoria', 'contradictorias')} y {plural(previa.errores, 'con error', 'con errores')}. Las repetidas y las que tienen errores no se importan.
          </p>
          <div className="filtros">
            <Campo etiqueta="Mostrar">
              <select className="input" value={ver} onChange={(e) => setVer(e.target.value as typeof ver)}>
                <option value="todas">Todas ({previa.total})</option>
                {ORDEN.map((r) => <option key={r} value={r}>{RESULTADO[r][0]} ({cuentas[r]})</option>)}
              </select>
            </Campo>
          </div>
          <ul className="lista">
            {filas.slice(0, MOSTRAR).map((f) => (
              <li key={f.fila} className="fila">
                <div className="fila__texto">
                  <span className="fila__nombre fila__recorte">{f.enunciado || '(sin enunciado)'}</span>
                  <span className="fila__detalle"><span className={`chip ${RESULTADO[f.resultado][1]}`}>{RESULTADO[f.resultado][0]}</span> Fila {f.fila}{f.tema && ` · ${f.tema}`}</span>
                  {f.mensajes.map((m) => <span key={m} className="fila__detalle">{m}</span>)}
                  {f.similar && <span className="fila__detalle">{f.similar.origen === 'banco' ? `Pregunta #${f.similar.ref}` : `Fila ${f.similar.ref}`} ({Math.round(f.similar.similitud * 100)} % parecida): {f.similar.enunciado}</span>}
                </div>
              </li>
            ))}
          </ul>
          {filas.length > MOSTRAR && <p className="texto-suave">Se muestran {MOSTRAR} de {filas.length}.</p>}
          {previa.contradictorias > 0 && (
            <label className="casilla casilla--suelta">
              <input type="checkbox" checked={contradictorias} onChange={(e) => setContradictorias(e.target.checked)} />
              <span className="casilla__texto">Importar también las contradictorias, como dudosas y con una nota</span>
            </label>
          )}
          <button type="button" className="btn btn--primary btn--ancho" disabled={nuevas === 0 || trabajando !== ''} onClick={() => void importar()}>
            {trabajando === 'importar' ? 'Importando…' : nuevas === 0 ? 'No hay nada que importar' : `Importar ${plural(nuevas, 'pregunta', 'preguntas')}`}
          </button>
        </section>
      )}

      <section className="grupo" aria-labelledby="t-exportar">
        <h2 id="t-exportar">Exportar</h2>
        <div className="tarjeta-form">
          <Filtros resumen={resumen} filtro={filtro} onCambio={setFiltro} />
          <div className="modo__botones">
            {(['json', 'csv'] as const).map((f) => (
              <button key={f} type="button" className="btn btn--tonal" disabled={trabajando !== ''} onClick={() => void hacer('exportar', () => api.descargarBanco(f, filtro))}>Exportar {f.toUpperCase()}</button>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
