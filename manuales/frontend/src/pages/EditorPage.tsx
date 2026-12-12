import type { JSONContent } from '@tiptap/core';
import type { EditorView } from '@tiptap/pm/view';
import { EditorContent, useEditor, type Editor as TiptapEditor } from '@tiptap/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import ShareLinks from '../components/ShareLinks';
import CropDialog, { type CropDecision, type CropSource } from '../crop/CropDialog';
import { croppedFileName } from '../crop/cropMath';
import { applyImageIdMap, replaceImageId, selectedImage } from '../editor/imageNodes';
import { buildExtensions } from '../editor/extensions';
import { SYSTEM_FONTS, customFontOptions, ensureFontStylesheet, type FontOption } from '../editor/fonts';
import { contentItemIds, createItemController } from '../editor/itemCard';
import { byItem } from '../items/claimReveal';
import { TickTracker, withFlag } from '../items/tickSync';
import Toolbar from '../editor/Toolbar';
import { formatDate } from '../lib/format';
import { createSaver, versionedSave, type SaveStatus } from '../lib/saver';
import {
  ApiError,
  getChecks,
  getRevealedClaims,
  getImageInfo,
  getManual,
  imageSrc,
  listFonts,
  saveManual,
  setItemCheck,
  setManualKind,
  uploadImage,
} from '../services/api';
import { KIND_LABEL, type ItemFlags, type Manual, type ManualKind } from '../types';
import { OwnerReadView } from './ViewPage';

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
        <OwnerReadView manual={manual} canWrite={false} />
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
  const [kind, setKind] = useState<ManualKind>(manual.kind);
  const [checks, setChecks] = useState<ItemFlags>({});
  const [itemIds, setItemIds] = useState(() => contentItemIds(manual.content));
  const [itemError, setItemError] = useState<string | null>(null);
  const latest = useRef<{ title: string; content?: JSONContent }>({ title: manual.title });
  const lastContent = useRef<string | null>(null);
  const editorRef = useRef<TiptapEditor | null>(null);
  /** Set while applying a server image-id remap that only mirrors what was just saved (see adoptImageIds). */
  const remapIsSaved = useRef(false);

  /**
   * The server copied images pasted from another manual and saved the content pointing at the copies: point
   * the live document at them too, so later saves (and re-crops) use this manual's ids. When the document has
   * not changed since the saved payload, the remapped document IS what the server stored, so it must not be
   * scheduled again (that would be a pointless save and bump updated_at). When there are newer edits, the
   * remap goes through onUpdate like any change and replaces the pending payload, which would otherwise
   * still carry the old ids and make the server copy the images a second time.
   */
  const adoptImageIds = (savedContent: JSONContent | undefined, map: Record<string, string> | undefined) => {
    const ed = editorRef.current;
    if (!ed || ed.isDestroyed || !map || Object.keys(map).length === 0) return;
    remapIsSaved.current = savedContent !== undefined && lastContent.current === JSON.stringify(savedContent);
    try {
      applyImageIdMap(ed, map);
    } finally {
      remapIsSaved.current = false;
    }
  };
  const adoptRef = useRef(adoptImageIds);
  adoptRef.current = adoptImageIds;

  const saver = useMemo(() => {
    // Every save carries the updated_at of the last successful one, so a save made from a stale copy
    // (another tab or device saved in between) is refused with 409 instead of overwriting it.
    const versioned = versionedSave<{ title: string; content?: JSONContent }>(
      manual.updated_at,
      async (p, baseUpdatedAt, options) => {
        const r = await saveManual(manual.id, { ...p, baseUpdatedAt }, options);
        adoptRef.current(p.content, r.imageIdMap);
        return r;
      },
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

  // Checklist ticks live server-side (not in the content), so ticking never races content saves.
  const toggleCheck = useRef<(itemId: string, checked: boolean) => void>(() => undefined);
  const ticks = useRef(new TickTracker());
  // Created ONCE per editor: the extension list (and so the editor) depends on it. Kind and ticks change
  // in-session through the controller's store, which the card node views subscribe to; the `kind` state is
  // the single source of truth and is pushed into the controller by the effect below.
  const [items] = useState(() =>
    createItemController({ kind: manual.kind }, (itemId, checked) => toggleCheck.current(itemId, checked)),
  );
  useEffect(() => items.setKind(kind), [items, kind]);
  useEffect(() => items.setChecks(checks), [items, checks]);
  toggleCheck.current = async (itemId, checked) => {
    setItemError(null);
    // Optimistic; each answer settles only its own item, and only if not ticked again since (TickTracker).
    const seq = ticks.current.begin(itemId, checked);
    setChecks((c) => withFlag(c, itemId, checked));
    try {
      const { checks: server } = await setItemCheck(manual.id, itemId, checked);
      if (ticks.current.finish(itemId, seq)) setChecks((c) => withFlag(c, itemId, server[itemId] === true));
    } catch (e) {
      if (!ticks.current.finish(itemId, seq)) return;
      // An item added a moment ago is not in the saved content yet (404): save first.
      setItemError(
        e instanceof ApiError && e.status === 404
          ? 'Guarda el manual antes de marcar una tarea nueva.'
          : 'No se pudo guardar el estado de la tarea.',
      );
      getChecks(manual.id)
        .then((r) => setChecks(ticks.current.overlay(r.checks)))
        .catch(() => undefined);
    }
  };

  // Gift lists: reservations at least 2 weeks old show who reserved and through which link. Younger ones
  // never reach the browser.
  useEffect(() => {
    if (kind !== 'gift_list') {
      items.setRevealed({});
      return;
    }
    getRevealedClaims(manual.id)
      .then((list) => items.setRevealed(byItem(list)))
      .catch(() => setItemError('No se pudieron cargar las reservas antiguas.'));
  }, [items, manual.id, kind]);

  useEffect(() => {
    if (kind !== 'checklist') return;
    getChecks(manual.id)
      .then((r) => setChecks(ticks.current.overlay(r.checks)))
      .catch(() => setItemError('No se pudo cargar el estado de las tareas.'));
  }, [manual.id, kind]);

  async function changeKind(next: ManualKind) {
    const prev = kind;
    setKind(next);
    setItemError(null);
    try {
      await setManualKind(manual.id, next);
    } catch {
      setKind(prev);
      setItemError('No se pudo cambiar el tipo.');
    }
  }

  const extensions = useMemo(
    () => buildExtensions({ resolveImageSrc: imageSrc, editable: true, items }),
    [items],
  );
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
      setItemIds(contentItemIds(json));
      const serialized = JSON.stringify(json);
      if (serialized === lastContent.current) return;
      lastContent.current = serialized;
      latest.current = { ...latest.current, content: json };
      // Already stored by the server (image-id remap of the payload it just saved): nothing to send.
      if (remapIsSaved.current) return;
      saver.schedule(latest.current);
    },
  });

  editorRef.current = editor;

  const [cropRequest, setCropRequest] = useState<{
    source: CropSource;
    recrop: boolean;
    resolve: (d: CropDecision) => void;
  } | null>(null);
  const askCrop = (source: CropSource, recrop = false) =>
    new Promise<CropDecision>((resolve) => setCropRequest({ source, recrop, resolve }));

  // Every inserted image (button, paste, drop) goes through the crop dialog first. A crop uploads BOTH the
  // original and the crop (linked by originalImageId) so it can be re-cropped later without losing pixels;
  // only the crop is referenced by the content, so only the crop is ever public.
  insertImages.current = async (files: File[], pos?: number) => {
    if (!editor) return;
    setUploadError(null);
    for (const file of files) {
      const url = URL.createObjectURL(file);
      let decision: CropDecision;
      try {
        decision = await askCrop({ url, mime: file.type, name: file.name });
      } finally {
        URL.revokeObjectURL(url);
      }
      if (decision.kind === 'cancel') continue;
      setUploading((n) => n + 1);
      try {
        const original = await uploadImage(manual.id, file);
        const img =
          decision.kind === 'crop'
            ? await uploadImage(manual.id, decision.blob, {
                name: croppedFileName(file.name, decision.type),
                originalImageId: original.id,
              })
            : original;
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

  // "Recortar" on a selected image: always starts from the ORIGINAL upload, never from the current crop.
  async function recropSelected() {
    if (!editor) return;
    const selected = selectedImage(editor);
    if (!selected) return;
    setUploadError(null);
    try {
      const info = await getImageInfo(selected.imageId);
      const sourceId = info.originalImageId ?? selected.imageId;
      const mime = sourceId === selected.imageId ? info.mime : (await getImageInfo(sourceId)).mime;
      const decision = await askCrop({ url: imageSrc(sourceId), mime, name: selected.alt || 'imagen' }, true);
      if (decision.kind === 'cancel') return;
      let newId = sourceId;
      if (decision.kind === 'crop') {
        setUploading((n) => n + 1);
        try {
          newId = (
            await uploadImage(manual.id, decision.blob, {
              name: croppedFileName(selected.alt || 'imagen', decision.type),
              originalImageId: sourceId,
            })
          ).id;
        } finally {
          setUploading((n) => n - 1);
        }
      }
      if (newId !== selected.imageId && !replaceImageId(editor, selected.imageId, newId, selected.pos)) {
        setUploadError('La imagen ya no está en el manual.');
      }
    } catch (e) {
      setUploadError(`No se pudo recortar: ${e instanceof Error ? e.message : 'error desconocido'}`);
    }
  }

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
            <select
              className="tb-select"
              aria-label="Tipo"
              title="Tipo: manual, lista de regalos o lista de tareas"
              value={kind}
              onChange={(e) => void changeKind(e.target.value as ManualKind)}
            >
              {(Object.keys(KIND_LABEL) as ManualKind[]).map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </select>
            {kind === 'checklist' && itemIds.length > 0 && (
              <span className="item-progress__text" title="Tareas hechas">
                {itemIds.filter((i) => checks[i]).length} / {itemIds.length}
              </span>
            )}
            <Link to={`/m/${manual.id}/ver`} className="btn btn--ghost" onClick={flush}>
              Ver
            </Link>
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
      {editor && (
        <Toolbar
          editor={editor}
          fonts={fonts}
          onInsertImage={(f) => insertImages.current([f])}
          onCropImage={() => void recropSelected()}
          uploadingImage={uploading > 0}
          itemKind={kind}
        />
      )}
      {status === 'conflict' ? (
        <p className="error banner" role="alert">
          {CONFLICT_MESSAGE}
        </p>
      ) : (
        (saveError || uploadError || itemError) && (
          <p className="error banner" role="alert">
            {saveError
              ? `No se pudo guardar: ${saveError}. Se reintentará con el próximo cambio o al pulsar Guardar.`
              : (uploadError ?? itemError)}
          </p>
        )
      )}
      <main className="paper-wrap">
        <article className="paper">
          <EditorContent editor={editor} />
        </article>
      </main>
      {sharing && <ShareLinks manualId={manual.id} kind={kind} onClose={() => setSharing(false)} />}
      {cropRequest && (
        <CropDialog
          source={cropRequest.source}
          recrop={cropRequest.recrop}
          onDone={(d) => {
            setCropRequest(null);
            cropRequest.resolve(d);
          }}
        />
      )}
    </div>
  );
}
