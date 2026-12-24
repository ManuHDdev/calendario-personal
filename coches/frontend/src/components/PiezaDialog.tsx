import { useState } from 'react';
import { CATEGORIAS, leerEntero } from '../lib/formato';
import * as api from '../services/api';
import type { Categoria, Pieza } from '../types';
import FormDialog, { Campo, exigirNumero } from './FormDialog';

interface Props {
  cocheId: number;
  /** Part to edit; without it, a new one. */
  pieza?: Pieza;
  onGuardado: () => void;
  onCerrar: () => void;
}

export default function PiezaDialog({ cocheId, pieza, onGuardado, onCerrar }: Props) {
  const [nombre, setNombre] = useState(pieza?.nombre ?? '');
  const [categoria, setCategoria] = useState<Categoria>(pieza?.categoria ?? 'otros');
  const [km, setKm] = useState(pieza?.intervaloKm?.toString() ?? '');
  const [meses, setMeses] = useState(pieza?.intervaloMeses?.toString() ?? '');

  const guardar = async () => {
    if (!nombre.trim()) throw new Error('Ponle un nombre a la pieza');
    const datos = {
      nombre,
      categoria,
      intervaloKm: exigirNumero(leerEntero(km), 'Kilómetros'),
      intervaloMeses: exigirNumero(leerEntero(meses), 'Meses'),
    };
    if (pieza) await api.editarPieza(pieza.id, datos);
    else await api.crearPieza(cocheId, datos);
    onGuardado();
  };

  return (
    <FormDialog titulo={pieza ? 'Editar pieza' : 'Añadir pieza'} guardar={pieza ? 'Guardar' : 'Añadir'} onGuardar={guardar} onCerrar={onCerrar}>
      <Campo etiqueta="Nombre">
        <input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={60} placeholder="Embrague" autoComplete="off" />
      </Campo>
      <Campo etiqueta="Categoría">
        <select className="input input--select" value={categoria} onChange={(e) => setCategoria(e.target.value as Categoria)}>
          {CATEGORIAS.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
      </Campo>
      <fieldset className="recordatorio">
        <legend className="field-label">Recordatorio (opcional)</legend>
        <div className="form-fila">
          <Campo etiqueta="Cada (km)">
            <input className="input" value={km} onChange={(e) => setKm(e.target.value)} inputMode="numeric" autoComplete="off" />
          </Campo>
          <Campo etiqueta="Cada (meses)">
            <input className="input" value={meses} onChange={(e) => setMeses(e.target.value)} inputMode="numeric" autoComplete="off" />
          </Campo>
        </div>
        <p className="field-hint">Avisa con lo que llegue antes. Mira el intervalo en el manual del coche.</p>
      </fieldset>
    </FormDialog>
  );
}
