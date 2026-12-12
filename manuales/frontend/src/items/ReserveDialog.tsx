import { useEffect, useState } from 'react';
import { CLAIMER_NAME_MAX, checkClaimerName, loadClaimerName } from './claimReveal';

interface Props {
  /** Title of the gift being reserved. */
  title: string;
  onConfirm: (name: string | null) => void;
  onCancel: () => void;
}

/**
 * Confirms a gift reservation and asks for an optional name, prefilled with the last one used in this browser.
 * Says plainly who will see the name and when.
 */
export default function ReserveDialog({ title, onConfirm, onCancel }: Props) {
  const [name, setName] = useState(loadClaimerName);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className="overlay" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <form
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="reserve-title"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const check = checkClaimerName(name);
          if (!check.ok) {
            setError(check.error);
            return;
          }
          onConfirm(check.name);
        }}
      >
        <header className="dialog__header">
          <h2 id="reserve-title">¿Reservar «{title}»?</h2>
        </header>
        <p className="muted small">Los demás lo verán como reservado, sin saber quién.</p>
        <label className="field">
          <span>Tu nombre (opcional)</span>
          <input
            className="input"
            autoFocus
            autoComplete="name"
            maxLength={CLAIMER_NAME_MAX * 2}
            value={name}
            aria-invalid={error ? true : undefined}
            aria-describedby="reserve-name-help"
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
          />
        </label>
        {error && (
          <p className="error small" role="alert">
            {error}
          </p>
        )}
        <p id="reserve-name-help" className="muted small">
          Nadie más lo verá. El dueño de la lista solo verá este enlace y tu nombre cuando pasen 2 semanas desde tu
          reserva.
        </p>
        <footer className="dialog__footer">
          <button type="button" className="btn" onClick={onCancel}>
            Cancelar
          </button>
          <button type="submit" className="btn btn--primary">
            Reservar
          </button>
        </footer>
      </form>
    </div>
  );
}
