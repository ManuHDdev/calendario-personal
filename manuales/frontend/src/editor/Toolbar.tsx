import type { Editor } from '@tiptap/react';
import { useEditorState } from '@tiptap/react';
import { useEffect, useRef, useState } from 'react';
import type { ManualKind } from '../types';
import type { FontOption } from './fonts';
import { ITEM_LABEL, isInItemCard } from './itemCard';
import { currentLinkHref } from './linkCommands';
import { LinkBubble, LinkEditor } from './LinkPopover';
import {
  DEFAULT_FONT_SIZE_PT,
  FONT_SIZE_PRESETS,
  fontSizeToPt,
  parseFontSize,
  safeColor,
  stepFontSize,
} from './textStyle';

interface Props {
  editor: Editor;
  fonts: FontOption[];
  onInsertImage: (file: File) => void;
  /** Re-crop the selected image (from its original). */
  onCropImage?: () => void;
  uploadingImage?: boolean;
  /** Manual kind: lists get the item card button ("Regalo" / "Tarea"); plain manuals do not. */
  itemKind?: ManualKind;
}

type Block = 'paragraph' | 'h1' | 'h2' | 'h3' | 'blockquote' | 'codeBlock';

function Btn(props: { label: string; active?: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      className={`tb-btn${props.active ? ' tb-btn--active' : ''}`}
      title={props.label}
      aria-label={props.label}
      aria-pressed={props.active === undefined ? undefined : props.active}
      disabled={props.disabled}
      // Keep the editor selection: a mousedown on a button would otherwise blur the editor first.
      onMouseDown={(e) => e.preventDefault()}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  );
}

export default function Toolbar({ editor, fonts, onInsertImage, onCropImage, uploadingImage, itemKind = 'manual' }: Props) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const ts = e.getAttributes('textStyle') as { fontSize?: string; fontFamily?: string; color?: string };
      const block: Block = e.isActive('heading', { level: 1 })
        ? 'h1'
        : e.isActive('heading', { level: 2 })
          ? 'h2'
          : e.isActive('heading', { level: 3 })
            ? 'h3'
            : e.isActive('blockquote')
              ? 'blockquote'
              : e.isActive('codeBlock')
                ? 'codeBlock'
                : 'paragraph';
      return {
        bold: e.isActive('bold'),
        italic: e.isActive('italic'),
        underline: e.isActive('underline'),
        strike: e.isActive('strike'),
        bullet: e.isActive('bulletList'),
        ordered: e.isActive('orderedList'),
        align: (['left', 'center', 'right', 'justify'] as const).find((a) => e.isActive({ textAlign: a })) ?? 'left',
        block,
        fontSizePt: fontSizeToPt(ts.fontSize),
        fontFamily: ts.fontFamily ?? '',
        color: safeColor(ts.color) ?? '#000000',
        canUndo: e.can().undo(),
        canRedo: e.can().redo(),
        imageSelected: e.isActive('image'),
        linkHref: currentLinkHref(e),
        inItem: isInItemCard(e),
      };
    },
  });

  const [sizeText, setSizeText] = useState('');
  const [sizeInvalid, setSizeInvalid] = useState(false);
  useEffect(() => {
    setSizeText(s.fontSizePt == null ? '' : String(s.fontSizePt));
    setSizeInvalid(false);
  }, [s.fontSizePt]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [linkEditing, setLinkEditing] = useState(false);

  // Ctrl/Cmd+K while typing in the manual opens the link box (and keeps the browser's own shortcut away).
  useEffect(() => {
    const dom = editor.view.dom;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setLinkEditing(true);
      }
    };
    dom.addEventListener('keydown', onKey);
    return () => dom.removeEventListener('keydown', onKey);
  }, [editor]);

  const chain = () => editor.chain().focus();

  function applySize(text: string) {
    if (text.trim() === '') {
      chain().unsetFontSize().run();
      return;
    }
    const size = parseFontSize(text);
    if (!size) {
      setSizeInvalid(true);
      return;
    }
    setSizeInvalid(false);
    chain().setFontSize(size).run();
  }

  function step(direction: 1 | -1) {
    const next = stepFontSize(s.fontSizePt ?? DEFAULT_FONT_SIZE_PT, direction);
    chain().setFontSize(`${next}pt`).run();
  }

  function setBlock(b: Block) {
    const c = chain();
    if (b === 'paragraph') c.setParagraph().run();
    else if (b === 'blockquote') c.setParagraph().toggleBlockquote().run();
    else if (b === 'codeBlock') c.toggleCodeBlock().run();
    else c.setHeading({ level: Number(b.slice(1)) as 1 | 2 | 3 }).run();
  }

  const knownFont = fonts.some((f) => f.value === s.fontFamily);

  return (
    <div className="toolbar" role="toolbar" aria-label="Formato">
      <div className="tb-group">
        <Btn label="Deshacer" disabled={!s.canUndo} onClick={() => chain().undo().run()}>↶</Btn>
        <Btn label="Rehacer" disabled={!s.canRedo} onClick={() => chain().redo().run()}>↷</Btn>
      </div>

      <div className="tb-group">
        <select
          className="tb-select tb-select--block"
          aria-label="Estilo de párrafo"
          value={s.block}
          onChange={(e) => setBlock(e.target.value as Block)}
        >
          <option value="paragraph">Normal</option>
          <option value="h1">Título 1</option>
          <option value="h2">Título 2</option>
          <option value="h3">Título 3</option>
          <option value="blockquote">Cita</option>
          <option value="codeBlock">Código</option>
        </select>
        <select
          className="tb-select tb-select--font"
          aria-label="Fuente"
          value={s.fontFamily}
          style={s.fontFamily ? { fontFamily: s.fontFamily } : undefined}
          onChange={(e) => (e.target.value ? chain().setFontFamily(e.target.value).run() : chain().unsetFontFamily().run())}
        >
          <option value="">Fuente predeterminada</option>
          {!knownFont && s.fontFamily && <option value={s.fontFamily}>{s.fontFamily}</option>}
          {fonts.map((f) => (
            <option key={f.value} value={f.value} style={{ fontFamily: f.value }}>
              {f.label}
              {f.custom ? ' ★' : ''}
            </option>
          ))}
        </select>
      </div>

      <div className="tb-group tb-size">
        <Btn label="Reducir tamaño" onClick={() => step(-1)}>A−</Btn>
        <input
          className={`tb-size__input${sizeInvalid ? ' tb-size__input--invalid' : ''}`}
          aria-label="Tamaño de fuente (pt)"
          title={sizeInvalid ? 'Tamaño no válido (1-400, p. ej. 13 o 13.5)' : 'Tamaño en pt (escribe cualquier número)'}
          inputMode="decimal"
          list="font-size-presets"
          placeholder={String(DEFAULT_FONT_SIZE_PT)}
          value={sizeText}
          onChange={(e) => setSizeText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              applySize(sizeText);
            }
          }}
          onBlur={() => {
            const current = s.fontSizePt == null ? '' : String(s.fontSizePt);
            // Leaving the box empty or invalid just restores the current size; Enter on an empty box resets it.
            if (sizeText.trim() === '' || !parseFontSize(sizeText)) {
              setSizeText(current);
              setSizeInvalid(false);
            } else if (sizeText !== current) applySize(sizeText);
          }}
        />
        <datalist id="font-size-presets">
          {FONT_SIZE_PRESETS.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
        <Btn label="Aumentar tamaño" onClick={() => step(1)}>A+</Btn>
      </div>

      <div className="tb-group">
        <Btn label="Negrita (Ctrl+B)" active={s.bold} onClick={() => chain().toggleBold().run()}><b>N</b></Btn>
        <Btn label="Cursiva (Ctrl+I)" active={s.italic} onClick={() => chain().toggleItalic().run()}><i>K</i></Btn>
        <Btn label="Subrayado (Ctrl+U)" active={s.underline} onClick={() => chain().toggleUnderline().run()}><u>S</u></Btn>
        <Btn label="Tachado" active={s.strike} onClick={() => chain().toggleStrike().run()}><s>abc</s></Btn>
        <Btn label="Enlace (Ctrl+K)" active={!!s.linkHref} onClick={() => setLinkEditing(true)}>🔗</Btn>
        <label className="tb-color" title="Color del texto">
          <span style={{ borderBottomColor: s.color }}>A</span>
          <input
            type="color"
            aria-label="Color del texto"
            value={s.color}
            onChange={(e) => chain().setColor(e.target.value).run()}
          />
        </label>
      </div>

      <div className="tb-group">
        {(
          [
            ['left', 'Alinear a la izquierda', '⇤'],
            ['center', 'Centrar', '↔'],
            ['right', 'Alinear a la derecha', '⇥'],
            ['justify', 'Justificar', '☰'],
          ] as const
        ).map(([a, label, icon]) => (
          <Btn key={a} label={label} active={s.align === a} onClick={() => chain().setTextAlign(a).run()}>
            {icon}
          </Btn>
        ))}
      </div>

      <div className="tb-group">
        <Btn label="Lista con viñetas" active={s.bullet} onClick={() => chain().toggleBulletList().run()}>•≡</Btn>
        <Btn label="Lista numerada" active={s.ordered} onClick={() => chain().toggleOrderedList().run()}>1≡</Btn>
        <Btn label="Línea horizontal" onClick={() => chain().setHorizontalRule().run()}>―</Btn>
        <Btn label="Insertar imagen" disabled={uploadingImage} onClick={() => fileRef.current?.click()}>
          {uploadingImage ? '…' : '🖼'}
        </Btn>
        {onCropImage && (
          <Btn label="Recortar imagen (selecciona una imagen)" disabled={!s.imageSelected || uploadingImage} onClick={onCropImage}>
            ✂
          </Btn>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp"
          hidden
          data-testid="image-input"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) onInsertImage(f);
          }}
        />
        {itemKind !== 'manual' && (
          <Btn
            label={s.inItem ? `Quitar tarjeta de ${ITEM_LABEL[itemKind].toLowerCase()}` : `Convertir en ${ITEM_LABEL[itemKind].toLowerCase()}`}
            active={s.inItem}
            onClick={() => chain().toggleItemCard().run()}
          >
            {itemKind === 'gift_list' ? '🎁' : '☑'} {ITEM_LABEL[itemKind]}
          </Btn>
        )}
        <Btn label="Borrar formato" onClick={() => chain().unsetAllMarks().clearNodes().run()}>⌫</Btn>
      </div>

      {linkEditing ? (
        <LinkEditor editor={editor} href={s.linkHref} onClose={() => setLinkEditing(false)} />
      ) : (
        s.linkHref && <LinkBubble editor={editor} href={s.linkHref} onEdit={() => setLinkEditing(true)} />
      )}
    </div>
  );
}
