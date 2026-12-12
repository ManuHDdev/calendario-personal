import type { JSONContent } from '@tiptap/core';
import { ITEM_LABEL, splitSegments } from '../editor/itemCard';

/** Plain text of a card's first block (shortened), for accessible names and dialogs. */
export function firstLine(content: JSONContent[]): string {
  const text = (n: JSONContent): string => n.text ?? (n.content ?? []).map(text).join('');
  for (const block of content) {
    const t = text(block).trim();
    if (t) return t.length > 60 ? `${t.slice(0, 57)}…` : t;
  }
  return ITEM_LABEL.manual;
}

/** Title of the item card `itemId` in a document. */
export function contentItemTitle(doc: JSONContent, itemId: string): string {
  const seg = splitSegments(doc).find((s) => s.kind === 'item' && s.itemId === itemId);
  return firstLine(seg?.content ?? []);
}
