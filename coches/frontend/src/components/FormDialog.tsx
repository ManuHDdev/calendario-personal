import { cloneElement, useId, useState, type FormEvent, type ReactElement, type ReactNode } from 'react';
import Dialog from './Dialog';

interface Props {
  titulo: string;
  guardar?: string;
  /** Validates and saves. Throw an Error to show its message; the caller closes the dialog on success. */
  onGuardar: () => Promise<void>;
  onCerrar: () => void;
  children: ReactNode;
}

export default function FormDialog({ titulo, guardar = 'Guardar', onGuardar, onCerrar, children }: Props) {
  const formId = useId();
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (guardando) return;
    setGuardando(true);
    setError('');
    try {
      await onGuardar();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido guardar');
      setGuardando(false);
    }
  };

  return (
    <Dialog
      title={titulo}
      onClose={onCerrar}
      dismissible={!guardando}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onCerrar} disabled={guardando}>Cancelar</button>
          <button type="submit" form={formId} className="btn btn--primary" disabled={guardando}>
            {guardando ? 'Guardando…' : guardar}
          </button>
        </>
      }
    >
      <form id={formId} className="form" onSubmit={enviar} noValidate>
        {children}
        {error && <p className="form-alert" role="alert">{error}</p>}
      </form>
    </Dialog>
  );
}

export function Campo({ etiqueta, ayuda, children }: { etiqueta: string; ayuda?: string; children: ReactElement }) {
  const id = useId();
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{etiqueta}</label>
      {cloneElement(children, { id, 'aria-describedby': ayuda ? `${id}-ayuda` : undefined })}
      {ayuda && <p className="field-hint" id={`${id}-ayuda`}>{ayuda}</p>}
    </div>
  );
}

/** Rejects NaN (what the readers in lib/formato return for text that is not a number). */
export function exigirNumero(valor: number | null, campo: string): number | null {
  if (Number.isNaN(valor)) throw new Error(`${campo}: escribe solo números`);
  return valor;
}
