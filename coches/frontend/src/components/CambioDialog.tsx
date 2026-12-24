import { useState } from 'react';
import { hoyMadrid, leerCoste, leerEntero } from '../lib/formato';
import * as api from '../services/api';
import type { Cambio } from '../types';
import FormDialog, { Campo, exigirNumero } from './FormDialog';

interface Props {
  pieza: { id: number; nombre: string };
  /** Prefills the km of a new entry. */
  kmActual: number | null;
  /** Entry to edit; without it, a new one. */
  cambio?: Cambio;
  onGuardado: () => void;
  onCerrar: () => void;
}

export default function CambioDialog({ pieza, kmActual, cambio, onGuardado, onCerrar }: Props) {
  const hoy = hoyMadrid();
  const [fecha, setFecha] = useState(cambio?.fecha ?? hoy);
  const [km, setKm] = useState((cambio ? cambio.kilometros : kmActual)?.toString() ?? '');
  const [kmTocado, setKmTocado] = useState(false);
  const [coste, setCoste] = useState(cambio?.coste?.toString().replace('.', ',') ?? '');
  const [taller, setTaller] = useState(cambio?.taller ?? '');
  const [notas, setNotas] = useState(cambio?.notas ?? '');

  const cambiarFecha = (nueva: string) => {
    setFecha(nueva);
    // Today's km are only a sensible guess for today: an older entry must not inherit them silently.
    if (!cambio && !kmTocado) setKm(nueva === hoy ? kmActual?.toString() ?? '' : '');
  };

  const guardar = async () => {
    if (!fecha) throw new Error('Elige la fecha');
    if (fecha > hoy) throw new Error('La fecha no puede ser futura');
    const datos = {
      fecha,
      kilometros: exigirNumero(leerEntero(km), 'Kilómetros'),
      coste: exigirNumero(leerCoste(coste), 'Coste'),
      taller: taller.trim() || null,
      notas: notas.trim() || null,
    };
    if (cambio) await api.editarCambio(cambio.id, datos);
    else await api.crearCambio(pieza.id, datos);
    onGuardado();
  };

  return (
    <FormDialog titulo={cambio ? `Editar registro · ${pieza.nombre}` : pieza.nombre} guardar={cambio ? 'Guardar' : 'Registrar'} onGuardar={guardar} onCerrar={onCerrar}>
      <div className="form-fila">
        <Campo etiqueta="Fecha">
          <input className="input" type="date" value={fecha} max={hoy} onChange={(e) => cambiarFecha(e.target.value)} />
        </Campo>
        <Campo etiqueta="Kilómetros">
          <input className="input" value={km} onChange={(e) => { setKmTocado(true); setKm(e.target.value); }} inputMode="numeric" autoComplete="off" />
        </Campo>
      </div>
      <div className="form-fila">
        <Campo etiqueta="Coste en € (opcional)">
          <input className="input" value={coste} onChange={(e) => setCoste(e.target.value)} inputMode="decimal" autoComplete="off" />
        </Campo>
        <Campo etiqueta="Taller (opcional)">
          <input className="input" value={taller} onChange={(e) => setTaller(e.target.value)} maxLength={120} />
        </Campo>
      </div>
      <Campo etiqueta="Notas (opcional)">
        <textarea className="input" value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={2000} rows={2} placeholder="Marca, referencia…" />
      </Campo>
    </FormDialog>
  );
}
