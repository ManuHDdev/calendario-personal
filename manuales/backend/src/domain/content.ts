import { HttpError } from '../errors';
import { LINK_REL, LINK_TARGET, isAllowedHref } from './links';
import type { DocNode } from './types';

/**
 * Node and mark types the editor (frontend/src/editor/extensions.ts) knows how to render. Anything else is
 * rejected on save, so stored content is always loadable by the editor and the public viewer: ProseMirror
 * refuses unknown types and we never want a manual that cannot be opened. Keep both lists in sync with the
 * frontend extensions.
 */
export const ALLOWED_NODES = new Set([
  'doc',
  'paragraph',
  'text',
  'heading',
  'bulletList',
  'orderedList',
  'listItem',
  'blockquote',
  'horizontalRule',
  'hardBreak',
  'codeBlock',
  'image',
  'itemCard',
]);

export const ALLOWED_MARKS = new Set(['bold', 'italic', 'underline', 'strike', 'code', 'textStyle', 'link']);

/** Serialized content budget. Images are stored as references, so text alone never gets near this. */
export const MAX_CONTENT_BYTES = 2 * 1024 * 1024;
const MAX_DEPTH = 64;

export const EMPTY_DOC: DocNode = { type: 'doc', content: [{ type: 'paragraph' }] };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

/** Item card ids are generated client-side with crypto.randomUUID(): lowercase UUID v4 only. */
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const isItemId = (v: unknown): v is string => typeof v === 'string' && UUID_V4_RE.test(v);

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function bad(message: string): never {
  throw new HttpError(400, 'InvalidContent', message);
}

/**
 * Link marks: the href must pass the allowlist (http/https/mailto/tel, see links.ts) or the whole save is
 * rejected, like any other invalid content. The other attrs are not trusted either: they are overwritten
 * with the fixed values the viewer renders (new tab, noopener/noreferrer/nofollow, no class, no title), so
 * nothing from a crafted request reaches the public page's <a> except a vetted href.
 */
function checkLink(mark: Record<string, unknown>): void {
  const href = (mark.attrs as Record<string, unknown> | undefined | null)?.href;
  if (!isAllowedHref(href)) bad('Links must be http(s), mailto or tel URLs (max 2048 characters)');
  mark.attrs = { href, target: LINK_TARGET, rel: LINK_REL, class: null, title: null };
}

/** Per-document validation state (item card ids must be unique within one document). */
interface CheckContext {
  itemIds: Set<string>;
}

/**
 * Item cards: a top-level card holding blocks, with a stable client-generated id. What an item means depends
 * on the manual's kind (a gift reserved by link holders, a task ticked off; nothing for a plain manual), and
 * that state lives in its own tables keyed by (manual_id, item_id), never in the content. Only allowed directly under the doc (no nesting, not inside lists/quotes), the id must be a UUID v4
 * and unique in the document (two cards sharing an id would share one reservation/check). Attrs are rewritten to
 * exactly { itemId } so nothing else from a crafted request is stored.
 */
function checkItemCard(node: Record<string, unknown>, depth: number, ctx: CheckContext): void {
  if (depth !== 1) bad('Item cards are only allowed at the top level');
  const itemId = (node.attrs as Record<string, unknown> | undefined | null)?.itemId;
  if (!isItemId(itemId)) bad('Item cards need a valid itemId (UUID v4)');
  if (ctx.itemIds.has(itemId)) bad('Duplicate item card itemId');
  ctx.itemIds.add(itemId);
  if (!Array.isArray(node.content) || node.content.length === 0) bad('Item cards must contain at least one block');
  node.attrs = { itemId };
}

function checkNode(node: unknown, depth: number, ctx: CheckContext): void {
  if (depth > MAX_DEPTH) bad('Content is nested too deeply');
  if (!isPlainObject(node)) bad('Every node must be an object');
  const { type, content, marks, attrs, text } = node;
  if (typeof type !== 'string' || !ALLOWED_NODES.has(type)) bad(`Unsupported node type: ${String(type)}`);
  if (attrs !== undefined && attrs !== null && !isPlainObject(attrs)) bad('Node attrs must be an object');
  if (text !== undefined && typeof text !== 'string') bad('Node text must be a string');
  if (type === 'image') {
    const id = (attrs as Record<string, unknown> | undefined)?.imageId;
    if (!isUuid(id)) bad('Image nodes need a valid imageId');
  }
  if (type === 'itemCard') checkItemCard(node, depth, ctx);
  if (marks !== undefined) {
    if (!Array.isArray(marks)) bad('Node marks must be an array');
    for (const m of marks) {
      if (!isPlainObject(m) || typeof m.type !== 'string' || !ALLOWED_MARKS.has(m.type)) {
        bad(`Unsupported mark: ${isPlainObject(m) ? String(m.type) : typeof m}`);
      }
      if (m.attrs !== undefined && m.attrs !== null && !isPlainObject(m.attrs)) bad('Mark attrs must be an object');
      if (m.type === 'link') checkLink(m);
    }
  }
  if (content !== undefined) {
    if (!Array.isArray(content)) bad('Node content must be an array');
    for (const child of content) checkNode(child, depth + 1, ctx);
  }
}

/** Validates a TipTap/ProseMirror JSON document. Throws 400 (or 413 when too large). */
export function validateContent(raw: unknown): DocNode {
  if (!isPlainObject(raw) || raw.type !== 'doc') bad('Content must be a TipTap document ({ type: "doc" })');
  if (Buffer.byteLength(JSON.stringify(raw), 'utf8') > MAX_CONTENT_BYTES) {
    throw new HttpError(413, 'PayloadTooLarge', 'Manual content exceeds 2 MB');
  }
  checkNode(raw, 0, { itemIds: new Set() });
  return raw as unknown as DocNode;
}

/** Every imageId referenced by the document (used to scope what a public link may load). */
export function referencedImageIds(doc: DocNode): Set<string> {
  const out = new Set<string>();
  const walk = (n: DocNode) => {
    if (n.type === 'image' && isUuid(n.attrs?.imageId)) out.add(n.attrs!.imageId as string);
    n.content?.forEach(walk);
  };
  walk(doc);
  return out;
}

/** Ids of the item cards currently in the document (top level only, where the validator allows them). */
export function itemIds(doc: DocNode): Set<string> {
  const out = new Set<string>();
  for (const n of doc.content ?? []) {
    if (n.type === 'itemCard' && isItemId(n.attrs?.itemId)) out.add(n.attrs!.itemId as string);
  }
  return out;
}

/**
 * Copy of the document with every image node whose imageId is a key of `map` pointing at the mapped id.
 * Everything else (other attrs, key order, unrelated nodes) is kept as is.
 */
export function remapImageIds(doc: DocNode, map: ReadonlyMap<string, string>): DocNode {
  const walk = (n: DocNode): DocNode => {
    const next: DocNode = { ...n };
    const id = n.attrs?.imageId;
    if (n.type === 'image' && typeof id === 'string' && map.has(id)) next.attrs = { ...n.attrs, imageId: map.get(id)! };
    if (n.content) next.content = n.content.map(walk);
    return next;
  };
  return walk(doc);
}
