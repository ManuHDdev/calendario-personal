import type { Editor } from '@tiptap/react';
import { useState, type CSSProperties } from 'react';
import { applyLink, removeLink } from './linkCommands';

/** Fixed position just under the selection; null when it cannot be measured (jsdom, hidden editor). */
function anchorStyle(editor: Editor): CSSProperties | undefined {
  try {
    const c = editor.view.coordsAtPos(editor.state.selection.from);
    if (!Number.isFinite(c.bottom) || (c.bottom === 0 && c.left === 0)) return undefined;
    return { position: 'fixed', top: c.bottom + 6, left: Math.max(8, Math.min(c.left, window.innerWidth - 340)) };
  } catch {
    return undefined;
  }
}

const keepFocus = (e: React.MouseEvent) => e.preventDefault();

/** Add / edit a link: URL box with Aplicar, Quitar enlace (when editing one) and Cancelar. */
export function LinkEditor({ editor, href, onClose }: { editor: Editor; href: string | null; onClose: () => void }) {
  const [value, setValue] = useState(href ?? '');
  const [invalid, setInvalid] = useState(false);

  function apply() {
    if (!applyLink(editor, value)) {
      setInvalid(true);
      return;
    }
    onClose();
  }

  return (
    <div className="link-popover" style={anchorStyle(editor)} role="dialog" aria-label={href ? 'Editar enlace' : 'Añadir enlace'}>
      <input
        className={`input link-popover__input${invalid ? ' input--invalid' : ''}`}
        aria-label="URL del enlace"
        placeholder="https://… o correo@ejemplo.com"
        autoFocus
        maxLength={2048}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setInvalid(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            apply();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onClose();
            editor.commands.focus();
          }
        }}
      />
      <button type="button" className="btn btn--primary" onClick={apply}>
        Aplicar
      </button>
      {href && (
        <button
          type="button"
          className="btn btn--danger"
          onClick={() => {
            removeLink(editor);
            onClose();
          }}
        >
          Quitar enlace
        </button>
      )}
      <button
        type="button"
        className="btn btn--ghost"
        onClick={() => {
          onClose();
          editor.commands.focus();
        }}
      >
        Cancelar
      </button>
      {invalid && (
        <p className="error link-popover__error" role="alert">
          Enlace no válido: solo direcciones web (http/https), correo (mailto:) o teléfono (tel:).
        </p>
      )}
    </div>
  );
}

/** Shown while the cursor is on a link: the editor never navigates on click, this offers Abrir instead. */
export function LinkBubble({ editor, href, onEdit }: { editor: Editor; href: string; onEdit: () => void }) {
  return (
    <div className="link-popover link-popover--bubble" style={anchorStyle(editor)} role="group" aria-label="Enlace">
      <span className="link-popover__href" title={href}>
        {href}
      </span>
      <button
        type="button"
        className="btn btn--ghost"
        onMouseDown={keepFocus}
        onClick={() => window.open(href, '_blank', 'noopener,noreferrer')}
      >
        Abrir
      </button>
      <button type="button" className="btn btn--ghost" onMouseDown={keepFocus} onClick={onEdit}>
        Editar
      </button>
      <button type="button" className="btn btn--ghost btn--danger" onMouseDown={keepFocus} onClick={() => removeLink(editor)}>
        Quitar
      </button>
    </div>
  );
}
