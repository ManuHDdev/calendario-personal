import type { JSONContent } from '@tiptap/core';
import type { EditorView } from '@tiptap/pm/view';
import { EditorContent, useEditor } from '@tiptap/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import ShareLinks from '../components/ShareLinks';
import { buildExtensions } from '../editor/extensions';
import { SYSTEM_FONTS, customFontOptions, ensureFontStylesheet, type FontOption } from '../editor/fonts';
import ManualView from '../editor/ManualView';
import Toolbar from '../editor/Toolbar';
import { formatDate } from '../lib/format';
import { createSaver, versionedSave, type SaveStatus } from '../lib/saver';
import { ApiError, getManual, imageSrc, listFonts, saveManual, uploadImage } from '../services/api';
import type { Manual } from '../types';

const STATUS_TEXT: Record<SaveStatus, string> = {
  idle: '',
  dirty: 'Cambios sin guardar',
  saving: 'Guardando…',
  saved: 'Guardado',
  error: 'Error al guardar',
  conflict: 'Sin guardar',
};

export const CONFLICT_MESSAGE =
  'Este manual se ha modificado en otra pestaña o dispositivo. Recarga para ver la última versión.';

export const isConflict = (err: unknown) => err instanceof ApiError && err.status === 409;

const imageFiles = (list: FileList | null | undefined) =>
  Array.from(list ?? []).filter((f) => /^image\/(png|jpeg|gif|webp)$/.test(f.type));

export default function EditorPage({ canWrite }: { canWrite: boolean }) {
  const { id = '' } = useParams();
  const [manual, setManual] = useState<Manual | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    ensureFontStylesheet();
    setManual(null);
    getManual(id)
      .then(setManual)
      .catch((e) => setLoadError(e instanceof Error ? e.message : 'No se pudo cargar'));
  }, [id]);

  if (loadError) {
    return (
      <div className="page">
        <AppHeader title={<h1>Manual</h1>} backTo="/" />
        <main className="container"><p className="error" role="alert">{loadError}</p></main>
      </div>
    );
  }
  if (!manual) {
    return (
      <div className="page">
        <AppHeader title={<h1>Manual</h1>} backTo="/" />
        <main className="container"><p className="muted">Cargando…</p></main>
      </div>
    );
  }
  if (!canWrite) {
    return (
      <div className="page">
        <AppHeader title={<h1>{manual.title || 'Sin título'}</h1>} backTo="/" />
        <main className="paper-wrap">
          <article className="paper">
            <ManualView content={manual.content} resolveImageSrc={imageSrc} />
          </article>
        </main>
      </div>
    );
  }
  return <Editor key={manual.id} manual={manual} />;
}

function Editor({ manual }: { manual: Manual }) {
  const [title, setTitle] = useState(manual.title);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState(manual.updated_at);
  const [fonts, setFonts] = useState<FontOption[]>(SYSTEM_FONTS);
  const [uploading, setUploading] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const latest = useRef<{ title: string; content?: JSONContent }>({ title: manual.title });
  const lastContent = useRef<string | null>(null);

  const saver = useMemo(() => {
    // Every save carries the updated_at of the last successful one, so a save made from a stale copy
    // (another tab or device saved in between) is refused with 409 instead of overwriting it.
    const versioned = versionedSave<{ title: string; content?: JSONContent }>(
      manual.updated_at,
      (p, baseUpdatedAt, options) => saveManual(manual.id, { ...p, baseUpdatedAt }, options),
      setUpdatedAt,
    );
    return createSaver<{ title: string; content?: JSONContent }>({
      delayMs: 1200,
      save: versioned.save,
      isFatal: isConflict,
      onStatus: (s, err) => {
        setStatus(s);
        setSaveError(s === 'error' ? (err ?? null) : null);
      },
    });
  }, [manual.id, manual.updated_at]);

  useEffect(() => {
    listFonts()
      .then((list) => setFonts([...SYSTEM_FONTS, ...customFontOptions(list)]))
      .catch(() => undefined);
  }, []);

  const insertImages = useRef<(files: File[], pos?: number) => void>(() => undefined);

  const extensions = useMemo(() => buildExtensions({ resolveImageSrc: imageSrc, editable: true }), []);
  const editor = useEditor({
    extensions,
    content: manual.content,
    autofocus: 'end',
    editorProps: {
      attributes: { class: 'doc', spellcheck: 'true', 'aria-label': 'Contenido del manual' },
      handlePaste: (_view: EditorView, event: ClipboardEvent) => {
        const files = imageFiles(event.clipboardData?.files);
        if (files.length === 0) return false;
        insertImages.current(files);
        return true;
      },
      handleDrop: (view: EditorView, event: DragEvent, _slice, moved: boolean) => {
        if (moved) return false;
        const files = imageFiles(event.dataTransfer?.files);
        if (files.length === 0) return false;
        event.preventDefault();
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        insertImages.current(files, pos);
        return true;
      },
    },
    // Opening a manual can emit updates that change nothing (schema normalization, node views settling):
    // only real changes against the last known content are saved, so merely viewing never bumps updated_at.
    onCreate: ({ editor: e }) => {
      lastContent.current = JSON.stringify(e.getJSON());
    },
    onUpdate: ({ editor: e }) => {
      const json = e.getJSON();
      const serialized = JSON.stringify(json);
      if (serialized === lastContent.current) return;
      lastContent.current = serialized;
      latest.current = { ...latest.current, content: json };
      saver.schedule(latest.current);
    },
  });

  insertImages.current = async (files: File[], pos?: number) => {
    if (!editor) return;
    setUploadError(null);
    for (const file of files) {
      setUploading((n) => n + 1);
      try {
        const img = await uploadImage(manual.id, file);
        const node = { type: 'image', attrs: { imageId: img.id, alt: file.name.replace(/\.[^.]+$/, '') } };
        if (pos != null) editor.chain().focus().insertContentAt(pos, node).run();
        else editor.chain().focus().insertContent(node).run();
      } catch (e) {
        setUploadError(`${file.name}: ${e instanceof Error ? e.message : 'no se pudo subir'}`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  const flush = useCallback(() => void saver.flush(), [saver]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        flush();
      }
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (saver.hasPending()) {
        // keepalive: the PUT survives the tab closing (if the content fits the browser's 64 KiB limit).
        // The prompt stays anyway: a large save, or one queued behind a save in flight, may still be lost.
        void saver.flush({ keepalive: true });
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('beforeunload', onBeforeUnload);
      // Leaving the page (back to the list): send whatever is pending.
      void saver.flush();
    };
  }, [flush, saver]);

  function onTitle(v: string) {
    setTitle(v);
    latest.current = { ...latest.current, title: v.trim() || 'Sin título' };
    saver.schedule(latest.current);
  }

  return (
    <div className="page page--editor">
      <AppHeader
        backTo="/"
        title={
          <input
            className="title-input"
            aria-label="Título del manual"
            value={title}
            maxLength={200}
            placeholder="Sin título"
            onChange={(e) => onTitle(e.target.value)}
          />
        }
        actions={
          <>
            <span className={`save-status save-status--${status}`} title={saveError ?? `Última edición ${formatDate(updatedAt)}`}>
              {STATUS_TEXT[status]}
            </span>
            <button type="button" className="btn btn--ghost" onClick={flush} disabled={status === 'saving' || status === 'conflict'}>
              Guardar
            </button>
            <button type="button" className="btn btn--primary" onClick={() => setSharing(true)}>
              Compartir
            </button>
          </>
        }
      />
      {editor && <Toolbar editor={editor} fonts={fonts} onInsertImage={(f) => insertImages.current([f])} uploadingImage={uploading > 0} />}
      {status === 'conflict' ? (
        <p className="error banner" role="alert">
          {CONFLICT_MESSAGE}
        </p>
      ) : (
        (saveError || uploadError) && (
          <p className="error banner" role="alert">
            {saveError ? `No se pudo guardar: ${saveError}. Se reintentará con el próximo cambio o al pulsar Guardar.` : uploadError}
          </p>
        )
      )}
      <main className="paper-wrap">
        <article className="paper">
          <EditorContent editor={editor} />
        </article>
      </main>
      {sharing && <ShareLinks manualId={manual.id} onClose={() => setSharing(false)} />}
    </div>
  );
}
