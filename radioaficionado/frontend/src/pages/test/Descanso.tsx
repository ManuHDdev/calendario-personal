import { useState, type ReactNode } from 'react';
import ConfirmDialog from '../../components/ConfirmDialog';
import Pagina from '../../components/Pagina';
import * as api from '../../services/api';
import type { Test } from '../../types';

/** Between the two parts: no timer is running. */
export default function Descanso({ test, onTest, aviso }: { test: Test; onTest: (t: Test) => void; aviso?: ReactNode }) {
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState('');
  const [confirmar, setConfirmar] = useState(false);
  const siguiente = test.partes.find((p) => p.estado === 'pendiente')!;
  const entregadas = test.partes.filter((p) => p.estado === 'entregada');

  const empezar = async () => {
    setTrabajando(true);
    setError('');
    try {
      onTest(await api.iniciarParte(test.id, siguiente.parte));
    } catch (e) {
      setError((e as Error).message);
      setTrabajando(false);
    }
  };

  return (
    <Pagina titulo="Descanso" volver={{ a: '/', texto: 'Inicio' }}>
      {aviso}
      <div className="centrado">
        <h1>{entregadas.map((p) => p.nombre).join(', ')}: entregada</h1>
        <p>Descansa lo que quieras. La corrección sale al terminar las dos partes.</p>
        <p>Siguiente: <strong>{siguiente.nombre}</strong>, {siguiente.total} preguntas en 45 minutos. El cronómetro empieza cuando pulses el botón.</p>
        {error && <p className="form-alert" role="alert">{error}</p>}
        <button type="button" className="btn btn--primary" disabled={trabajando} onClick={() => void empezar()}>{trabajando ? 'Un momento…' : `Empezar ${siguiente.nombre}`}</button>
        <button type="button" className="btn btn--texto" disabled={trabajando} onClick={() => setConfirmar(true)}>Terminar ahora</button>
      </div>
      {confirmar && (
        <ConfirmDialog title="Terminar el simulacro" confirmLabel="Terminar ahora" cancelLabel="Seguir" danger onClose={() => setConfirmar(false)}
          onConfirm={async () => onTest(await api.terminarTest(test.id))}>
          <p>{siguiente.nombre} contará con 0 aciertos y verás la corrección.</p>
        </ConfirmDialog>
      )}
    </Pagina>
  );
}
