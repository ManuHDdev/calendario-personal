import { useState } from 'react';
import { NOMBRE_MOTIVO } from '../lib/formato';
import { reportar } from '../services/api';
import type { Motivo } from '../types';
import Dialog from './Dialog';
import FormDialog, { Campo } from './FormDialog';

export default function ReporteDialog({ preguntaId, onCerrar }: { preguntaId: number; onCerrar: () => void }) {
  const [motivo, setMotivo] = useState<Motivo | ''>('');
  const [comentario, setComentario] = useState('');
  const [enviado, setEnviado] = useState(false);

  if (enviado) {
    return (
      <Dialog title="Gracias por avisar" onClose={onCerrar}
        footer={<button type="button" className="btn btn--primary" onClick={onCerrar}>Cerrar</button>}>
        <p className="texto-suave" role="status">Se revisará la pregunta. Tu test no cambia.</p>
      </Dialog>
    );
  }
  return (
    <FormDialog
      titulo="Reportar pregunta"
      guardar="Enviar"
      onCerrar={onCerrar}
      onGuardar={async () => {
        if (!motivo) throw new Error('Elige un motivo');
        if (motivo === 'otro' && !comentario.trim()) throw new Error('Cuenta qué le pasa a la pregunta');
        await reportar(preguntaId, { motivo, comentario: comentario.trim() || null });
        setEnviado(true);
      }}
    >
      <Campo etiqueta="Motivo">
        <select className="input" value={motivo} onChange={(e) => setMotivo(e.target.value as Motivo)}>
          <option value="" disabled>Elige un motivo</option>
          {Object.entries(NOMBRE_MOTIVO).map(([id, texto]) => <option key={id} value={id}>{texto}</option>)}
        </select>
      </Campo>
      <Campo etiqueta="Comentario (opcional)">
        <textarea className="input" rows={3} maxLength={1000} value={comentario} onChange={(e) => setComentario(e.target.value)} />
      </Campo>
    </FormDialog>
  );
}
