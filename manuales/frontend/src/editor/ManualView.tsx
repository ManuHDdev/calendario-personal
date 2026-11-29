import type { JSONContent } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import { useEffect, useMemo } from 'react';
import { buildExtensions, type ImageSrcResolver } from './extensions';

interface Props {
  content: JSONContent;
  resolveImageSrc: ImageSrcResolver;
}

/**
 * Read-only rendering of a manual. Content goes through the same ProseMirror schema as the editor, so only
 * known nodes/marks and sanitized attributes ever reach the DOM (no innerHTML of stored HTML anywhere).
 */
export default function ManualView({ content, resolveImageSrc }: Props) {
  const extensions = useMemo(() => buildExtensions({ resolveImageSrc, editable: false }), [resolveImageSrc]);
  const editor = useEditor({ editable: false, extensions, content }, [extensions]);

  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.commands.setContent(content, { emitUpdate: false });
  }, [editor, content]);

  return <EditorContent editor={editor} className="doc doc--readonly" />;
}
