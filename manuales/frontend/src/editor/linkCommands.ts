import type { Editor } from '@tiptap/core';
import { normalizeUserHref } from './links';

/** href of the link under the cursor/selection, or null. */
export function currentLinkHref(editor: Editor): string | null {
  if (!editor.isActive('link')) return null;
  const href = (editor.getAttributes('link') as { href?: unknown }).href;
  return typeof href === 'string' ? href : null;
}

/**
 * Applies what the user typed in the link box:
 * - cursor inside an existing link -> that whole link gets the new href;
 * - text selected -> the selection becomes the link text;
 * - nothing selected -> the URL itself is inserted as the link text (and typing afterwards is plain text).
 * Returns false, changing nothing, when the URL is not allowed.
 */
export function applyLink(editor: Editor, input: string): boolean {
  const href = normalizeUserHref(input);
  if (!href) return false;
  if (editor.isActive('link')) return editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
  if (editor.state.selection.empty) {
    return editor
      .chain()
      .focus()
      .insertContent({ type: 'text', text: input.trim(), marks: [{ type: 'link', attrs: { href } }] })
      .unsetMark('link')
      .run();
  }
  return editor.chain().focus().setLink({ href }).run();
}

/** Removes the link under the cursor (the whole link, not just the selected part of it). */
export function removeLink(editor: Editor): boolean {
  return editor.chain().focus().extendMarkRange('link').unsetLink().run();
}
