import { useState } from 'react';
import { leerEntero } from '../lib/formato';
import * as api from '../services/api';
import type { Coche } from '../types';
import FormDialog, { Campo, exigirNumero } from './FormDialog';

export default function KmDialog({ coche, onGuardado, onCerrar }: { coche: Coche; onGuardado: () => void; onCerrar: () => void }) {
  const [km, setKm] = useState(coche.kilometros?.toString() ?? '');
  const guardar = async () => {
    const kilometros = exigirNumero(leerEntero(km), 'Kilómetros');
    // Untouched km are not sent: a change registered elsewhere may have raised them meanwhile.
    if (kilometros !== coche.kilometros) await api.editarCoche(coche.id, { kilometros });
    onGuardado();
  };
  return (
    <FormDialog titulo="Kilómetros actuales" onGuardar={guardar} onCerrar={onCerrar}>
      <Campo etiqueta="Kilómetros">
        <input className="input" value={km} onChange={(e) => setKm(e.target.value)} onFocus={(e) => e.target.select()} inputMode="numeric" autoComplete="off" />
      </Campo>
    </FormDialog>
  );
}
