import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';

/** Clicks arriving this soon after opening belong to the gesture that opened the dialog. */
export const ARM_DELAY_MS = 600;

interface Props {
  titulo: string;
  /** Button that opened the dialog; gets the focus back on close. */
  trigger: HTMLElement;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

/**
 * Confirmation before marking a product as published. A double click on the trigger must never publish,
 * so confirming is disabled for ARM_DELAY_MS, multi-clicks are ignored, and the dialog sits away from the
 * bottom action bar. It cannot be sent twice.
 */
export default function ConfirmPublishDialog({ titulo, trigger, onCancel, onConfirm }: Props) {
  const [armed, setArmed] = useState(false);
  const [sending, setSending] = useState(false);
  const sent = useRef(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    cancelRef.current?.focus();
    const timer = setTimeout(() => setArmed(true), ARM_DELAY_MS);
    return () => {
      clearTimeout(timer);
      if (trigger.isConnected) trigger.focus();
    };
  }, [trigger]);

  const cancel = () => {
    if (!sent.current) onCancel();
  };

  // Esc and the focus trap listen on the document: disabling the buttons moves focus to <body>.
  const onKeyDown = useRef<(e: globalThis.KeyboardEvent | KeyboardEvent) => void>(() => undefined);
  onKeyDown.current = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      cancel();
      return;
    }
    if (e.key !== 'Tab') return;
    const buttons = Array.from(dialogRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
    e.preventDefault();
    if (buttons.length === 0) return;
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(at + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus();
  };
  useEffect(() => {
    const listener = (e: globalThis.KeyboardEvent) => onKeyDown.current(e);
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, []);

  // detail counts consecutive clicks: 2+ is a double click (0 means keyboard activation).
  const confirm = async (e: MouseEvent) => {
    if (!armed || e.detail > 1 || sent.current) return;
    sent.current = true;
    setSending(true);
    await onConfirm();
  };

  return (
    <div
      className="dialog-overlay"
      data-testid="dialog-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget && armed && e.detail <= 1) cancel();
      }}
    >
      <div ref={dialogRef} className="dialog" role="dialog" aria-modal="true" aria-labelledby="publish-dialog-title">
        <h2 id="publish-dialog-title">¿Marcar como publicado?</h2>
        <p className="dialog__product">{titulo}</p>
        <p className="muted small">Hazlo solo cuando la reseña ya esté publicada en Amazon.</p>
        <div className="dialog__actions">
          <button ref={cancelRef} type="button" className="btn" disabled={sending} onClick={cancel}>
            Cancelar
          </button>
          <button type="button" className="btn btn--primary" disabled={!armed || sending} onClick={(e) => void confirm(e)}>
            {sending ? 'Publicando…' : 'Sí, publicado'}
          </button>
        </div>
      </div>
    </div>
  );
}
