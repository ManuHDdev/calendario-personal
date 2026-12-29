import { useState } from 'react';
import Dialog from '../../components/Dialog';
import FormDialog, { Campo } from '../../components/FormDialog';
import { Cargando, ErrorCarga } from '../../components/Pagina';
import { Imagen } from '../../components/Pregunta';
import { LETRAS, NOMBRE_ESTADO } from '../../lib/formato';
import { useCarga } from '../../lib/useCarga';
import * as api from '../../services/api';
import type { Estado, Parte, Pregunta, PreguntaInput, Resumen, Similar } from '../../types';

const MAX_IMAGEN = 400 * 1024;
const TIPOS = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'];

const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
const nueva = (): PreguntaInput => ({
  clave: null, parte: 'tecnica', tema: 't1', enunciado: '', imagen: null, opciones: ['', '', '', ''], correcta: 0,
  explicacion: '', fuente: 'propia', url: null, referencia: null, fecha: hoy(), estado: 'borrador', nota: null,
});
function aInput({ id: _id, opciones, correctaId, ...p }: Pregunta): PreguntaInput {
  return { ...p, opciones: opciones.map((o) => o.texto), correcta: opciones.findIndex((o) => o.id === correctaId) };
}
const leerImagen = (archivo: File) =>
  new Promise<string>((resolve, reject) => {
    if (!TIPOS.includes(archivo.type)) return reject(new Error('Usa una imagen PNG, JPEG, WebP, GIF o SVG'));
    if (archivo.size > MAX_IMAGEN) return reject(new Error('La imagen pesa más de 400 KB'));
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('No se ha podido leer la imagen'));
    r.readAsDataURL(archivo);
  });

interface Props {
  /** Null: new question. */
  id: number | null;
  resumen: Resumen;
  onGuardada: () => void;
  onCerrar: () => void;
}

export default function PreguntaDialog(props: Props) {
  const { datos, error, recargar } = useCarga(`p-${props.id}`, async () => (props.id === null ? nueva() : aInput(await api.obtenerPregunta(props.id))));
  if (datos) return <Formulario {...props} inicial={datos} />;
  return (
    <Dialog title="Editar pregunta" onClose={props.onCerrar}>
      {error ? <ErrorCarga error={error} onReintentar={recargar} /> : <Cargando />}
    </Dialog>
  );
}

function Formulario({ id, resumen, inicial, onGuardada, onCerrar }: Props & { inicial: PreguntaInput }) {
  const [p, setP] = useState(inicial);
  const [similares, setSimilares] = useState<Similar[]>([]);
  const [errorImagen, setErrorImagen] = useState('');
  const cambiar = (c: Partial<PreguntaInput>) => {
    setP((x) => ({ ...x, ...c }));
    if (c.enunciado !== undefined || c.opciones || c.correcta !== undefined) setSimilares([]);
  };
  const temas = resumen.temas.filter((t) => t.parte === p.parte);

  const guardar = async () => {
    try {
      const forzar = similares.length > 0;
      if (id === null) await api.crearPregunta(p, forzar);
      else await api.editarPregunta(id, p, forzar);
    } catch (e) {
      if (e instanceof api.ApiError && e.codigo === 'PosibleDuplicada') setSimilares(e.datos.similares as Similar[]);
      throw e;
    }
    onGuardada();
  };

  return (
    <FormDialog titulo={id === null ? 'Nueva pregunta' : `Editar pregunta #${id}`} guardar={similares.length ? 'Guardar igualmente' : 'Guardar'}
      onGuardar={guardar} onCerrar={onCerrar}>
      <Campo etiqueta="Enunciado">
        <textarea className="input" rows={3} maxLength={2000} value={p.enunciado} onChange={(e) => cambiar({ enunciado: e.target.value })} />
      </Campo>
      <fieldset className="form">
        <legend className="field-label">Opciones. Marca la correcta.</legend>
        {p.opciones.map((o, i) => (
          <div key={i} className="opcion-editar">
            <input type="radio" name="correcta" aria-label={`La opción ${LETRAS[i]} es la correcta`} checked={p.correcta === i} onChange={() => cambiar({ correcta: i })} />
            <textarea className="input" rows={1} maxLength={600} aria-label={`Opción ${LETRAS[i]}`} placeholder={`Opción ${LETRAS[i]}`} value={o}
              onChange={(e) => cambiar({ opciones: p.opciones.map((x, k) => (k === i ? e.target.value : x)) })} />
          </div>
        ))}
      </fieldset>
      <Campo etiqueta="Explicación">
        <textarea className="input" rows={3} maxLength={4000} value={p.explicacion} onChange={(e) => cambiar({ explicacion: e.target.value })} />
      </Campo>
      <Campo etiqueta="Parte">
        <select className="input" value={p.parte} onChange={(e) => {
          const parte = e.target.value as Parte;
          cambiar({ parte, tema: resumen.temas.find((t) => t.parte === parte)!.id });
        }}>
          {resumen.partes.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
        </select>
      </Campo>
      <Campo etiqueta="Tema">
        <select className="input" value={p.tema} onChange={(e) => cambiar({ tema: e.target.value })}>
          {temas.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
        </select>
      </Campo>
      <Campo etiqueta={p.parte === 'normativa' ? 'Referencia (norma y artículo)' : 'Referencia (opcional)'}>
        <input className="input" maxLength={500} value={p.referencia ?? ''} onChange={(e) => cambiar({ referencia: e.target.value })} />
      </Campo>
      <Campo etiqueta="Fuente" ayuda="Las preguntas propias llevan «propia».">
        <input className="input" maxLength={200} value={p.fuente} onChange={(e) => cambiar({ fuente: e.target.value })} />
      </Campo>
      <Campo etiqueta="Dirección web de la fuente (opcional)">
        <input className="input" type="url" maxLength={1000} placeholder="https://" value={p.url ?? ''} onChange={(e) => cambiar({ url: e.target.value })} />
      </Campo>
      <Campo etiqueta="Imagen (opcional)" ayuda="PNG, JPEG, WebP, GIF o SVG de hasta 400 KB.">
        <input className="input input--archivo" type="file" accept={TIPOS.join(',')} onChange={async (e) => {
          const archivo = e.target.files?.[0];
          if (!archivo) return;
          setErrorImagen('');
          try {
            cambiar({ imagen: await leerImagen(archivo) });
          } catch (err) {
            setErrorImagen((err as Error).message);
          }
        }} />
      </Campo>
      {errorImagen && <p className="form-alert" role="alert">{errorImagen}</p>}
      {p.imagen && (
        <div>
          <Imagen src={p.imagen} />
          <button type="button" className="btn btn--texto" onClick={() => cambiar({ imagen: null })}>Quitar imagen</button>
        </div>
      )}
      <div className="form-fila">
        <Campo etiqueta="Fecha">
          <input className="input" type="date" value={p.fecha} onChange={(e) => cambiar({ fecha: e.target.value })} />
        </Campo>
        <Campo etiqueta="Estado">
          <select className="input" value={p.estado} onChange={(e) => cambiar({ estado: e.target.value as Estado })}>
            {Object.entries(NOMBRE_ESTADO).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
          </select>
        </Campo>
      </div>
      <Campo etiqueta="Nota interna (opcional)" ayuda="Por ejemplo, por qué es dudosa. Solo la ven los administradores.">
        <textarea className="input" rows={2} maxLength={2000} value={p.nota ?? ''} onChange={(e) => cambiar({ nota: e.target.value })} />
      </Campo>
      <Campo etiqueta="Clave (opcional)" ayuda="Identifica la pregunta al importar.">
        <input className="input" maxLength={80} value={p.clave ?? ''} onChange={(e) => cambiar({ clave: e.target.value })} />
      </Campo>
      {similares.length > 0 && (
        <div className="aviso-info">
          <p>Preguntas parecidas:</p>
          <ul>{similares.map((s) => <li key={s.ref}>#{s.ref} ({NOMBRE_ESTADO[s.estado]}, {Math.round(s.similitud * 100)} %): {s.enunciado}</li>)}</ul>
        </div>
      )}
    </FormDialog>
  );
}
