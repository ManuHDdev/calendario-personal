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
]);

export const ALLOWED_MARKS = new Set(['bold', 'italic', 'underline', 'strike', 'code', 'textStyle', 'link']);

/** Serialized content budget. Images are stored as references, so text alone never gets near this. */
export const MAX_CONTENT_BYTES = 2 * 1024 * 1024;
const MAX_DEPTH = 64;

export const EMPTY_DOC: DocNode = { type: 'doc', content: [{ type: 'paragraph' }] };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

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

function checkNode(node: unknown, depth: number): void {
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
    for (const child of content) checkNode(child, depth + 1);
  }
}

/** Validates a TipTap/ProseMirror JSON document. Throws 400 (or 413 when too large). */
export function validateContent(raw: unknown): DocNode {
  if (!isPlainObject(raw) || raw.type !== 'doc') bad('Content must be a TipTap document ({ type: "doc" })');
  if (Buffer.byteLength(JSON.stringify(raw), 'utf8') > MAX_CONTENT_BYTES) {
    throw new HttpError(413, 'PayloadTooLarge', 'Manual content exceeds 2 MB');
  }
  checkNode(raw, 0);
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
