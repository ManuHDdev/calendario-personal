import { useState } from 'react';
import { leerEntero } from '../lib/formato';
import * as api from '../services/api';
import type { Coche, CocheInput } from '../types';
import FormDialog, { Campo, exigirNumero } from './FormDialog';

interface Props {
  /** Car to edit; without it, a new one. */
  coche?: Coche;
  onGuardado: (coche: Coche) => void;
  onCerrar: () => void;
}

export default function CocheDialog({ coche, onGuardado, onCerrar }: Props) {
  const [nombre, setNombre] = useState(coche?.nombre ?? '');
  const [matricula, setMatricula] = useState(coche?.matricula ?? '');
  const [km, setKm] = useState(coche?.kilometros?.toString() ?? '');
  const [notas, setNotas] = useState(coche?.notas ?? '');

  const guardar = async () => {
    if (!nombre.trim()) throw new Error('Ponle un nombre al coche');
    if (!matricula.trim()) throw new Error('Escribe la matrícula');
    const datos: CocheInput = {
      nombre, matricula, kilometros: exigirNumero(leerEntero(km), 'Kilómetros'), notas: notas.trim() || null,
    };
    if (!coche) return onGuardado(await api.crearCoche(datos));
    // Untouched km are not sent: a change registered elsewhere may have raised them meanwhile.
    const { kilometros, ...resto } = datos;
    onGuardado(await api.editarCoche(coche.id, kilometros === coche.kilometros ? resto : datos));
  };

  return (
    <FormDialog titulo={coche ? 'Editar coche' : 'Añadir coche'} guardar={coche ? 'Guardar' : 'Añadir'} onGuardar={guardar} onCerrar={onCerrar}>
      <Campo etiqueta="Nombre">
        <input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={60} placeholder="Golf" autoComplete="off" />
      </Campo>
      <Campo etiqueta="Matrícula">
        <input className="input input--matricula" value={matricula} onChange={(e) => setMatricula(e.target.value)} maxLength={20} placeholder="1234 BCD" autoComplete="off" autoCapitalize="characters" spellCheck={false} />
      </Campo>
      <Campo etiqueta="Kilómetros (opcional)">
        <input className="input" value={km} onChange={(e) => setKm(e.target.value)} inputMode="numeric" autoComplete="off" />
      </Campo>
      <Campo etiqueta="Notas (opcional)">
        <textarea className="input" value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={2000} rows={3} />
      </Campo>
    </FormDialog>
  );
}
