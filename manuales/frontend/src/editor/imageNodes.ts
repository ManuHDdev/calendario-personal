import type { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';

/** imageId of the image node currently selected (clicked) in the editor, or null. */
export function selectedImage(editor: Editor): { imageId: string; pos: number; alt: string } | null {
  const sel = editor.state.selection;
  if (!(sel instanceof NodeSelection) || sel.node.type.name !== 'image') return null;
  const imageId = sel.node.attrs.imageId as unknown;
  if (typeof imageId !== 'string') return null;
  return { imageId, pos: sel.from, alt: String(sel.node.attrs.alt ?? '') };
}

/**
 * Points the image node holding `oldId` at `newId` (a re-crop). `hintPos` is where it was when the crop
 * started; if the document changed meanwhile, the first node with `oldId` is used instead. The stored
 * height is dropped because a crop changes the aspect ratio: the width the user chose with the resize
 * handles is kept and the height follows the new image. Returns false if the node is gone.
 */
export function replaceImageId(editor: Editor, oldId: string, newId: string, hintPos?: number): boolean {
  return editor
    .chain()
    .command(({ tr, state }) => {
      let pos: number | null = null;
      if (hintPos != null) {
        const at = state.doc.nodeAt(hintPos);
        if (at?.type.name === 'image' && at.attrs.imageId === oldId) pos = hintPos;
      }
      if (pos == null) {
        state.doc.descendants((n, p) => {
          if (pos == null && n.type.name === 'image' && n.attrs.imageId === oldId) pos = p;
          return pos == null;
        });
      }
      if (pos == null) return false;
      const node = state.doc.nodeAt(pos)!;
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, imageId: newId, height: null });
      return true;
    })
    .run();
}

/**
 * Points every image node whose imageId is a key of `map` at the mapped id (images the server copied into
 * this manual on save). Same picture, so width/height are kept. One transaction, kept out of the undo
 * history: undoing must not bring back the other manual's ids. Returns false when nothing matched.
 */
export function applyImageIdMap(editor: Editor, map: Record<string, string>): boolean {
  const { state } = editor;
  const tr = state.tr;
  state.doc.descendants((node, pos) => {
    const id = node.attrs.imageId as unknown;
    if (node.type.name === 'image' && typeof id === 'string' && Object.prototype.hasOwnProperty.call(map, id)) {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, imageId: map[id] });
    }
  });
  if (!tr.docChanged) return false;
  tr.setMeta('addToHistory', false);
  editor.view.dispatch(tr);
  return true;
}
