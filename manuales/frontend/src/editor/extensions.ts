import type { Extensions } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import TextAlign from '@tiptap/extension-text-align';
import { TextStyle } from '@tiptap/extension-text-style';
import StarterKit from '@tiptap/starter-kit';
import { ItemCard, ItemDocument, type ItemCardController } from './itemCard';
import { LINK_REL, LINK_TARGET, toSafeHref } from './links';
import { SafeColor, SafeFontFamily, SafeFontSize } from './textStyle';

export type ImageSrcResolver = (imageId: string) => string;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isImageId = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

interface ManualImageOptions {
  resolveSrc: ImageSrcResolver;
}

/**
 * Images are stored as `{ imageId }`, never as a URL: the same manual is shown in the editor (authenticated
 * URL with ?token=) and on the public page (URL scoped to the share token), so the src is computed at render
 * time by `resolveSrc`. Pasted HTML <img> without data-image-id is ignored, so content never points at an
 * external URL (and the backend rejects image nodes without a valid imageId anyway).
 */
export const ManualImage = Image.extend<ManualImageOptions & Record<string, unknown>>({
  addOptions() {
    return { ...this.parent?.(), resolveSrc: () => '' } as never;
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      src: { default: null, rendered: false, parseHTML: () => null },
      imageId: {
        default: null,
        parseHTML: (el: HTMLElement) => (isImageId(el.dataset.imageId) ? el.dataset.imageId : null),
        renderHTML: (attrs: Record<string, unknown>) =>
          isImageId(attrs.imageId)
            ? { 'data-image-id': attrs.imageId, src: (this.options as unknown as ManualImageOptions).resolveSrc(attrs.imageId) }
            : {},
      },
    };
  },
  parseHTML() {
    return [{ tag: 'img[data-image-id]' }];
  },
});

/**
 * Links, hardened for a public page: every href (typed, autolinked, pasted, parsed from pasted HTML, or
 * loaded from storage) must pass the http/https/mailto/tel allowlist in links.ts — the same one the backend
 * enforces on save. rel/target/class/title are never read from pasted HTML: every link renders as a new-tab
 * `noopener noreferrer nofollow` link, matching what the backend stores.
 */
export const SafeLink = Link.extend({
  addAttributes() {
    return {
      href: { default: null, parseHTML: (el: HTMLElement) => toSafeHref(el.getAttribute('href')) },
      // Rendered from constants, not from the stored attrs, so even content that skipped the backend check
      // (or predates it) cannot open a link in the same tab or without noopener.
      target: { default: LINK_TARGET, parseHTML: () => LINK_TARGET, renderHTML: () => ({ target: LINK_TARGET }) },
      rel: { default: LINK_REL, parseHTML: () => LINK_REL, renderHTML: () => ({ rel: LINK_REL }) },
      class: { default: null, parseHTML: () => null, renderHTML: () => ({}) },
      title: { default: null, parseHTML: () => null, renderHTML: () => ({}) },
    };
  },
}).configure({
  // In the editor a click must not navigate (the link popover offers "Abrir"); in the read-only viewer the
  // plugin steps aside and the browser follows the <a target="_blank"> natively.
  openOnClick: false,
  autolink: true,
  linkOnPaste: true,
  defaultProtocol: 'https',
  isAllowedUri: (url) => toSafeHref(url) !== null,
  HTMLAttributes: { target: LINK_TARGET, rel: LINK_REL, class: null },
});

/**
 * The single extension list shared by the editor and the read-only viewer. The node/mark types it produces
 * MUST match ALLOWED_NODES/ALLOWED_MARKS in backend/src/domain/content.ts.
 */
export function buildExtensions(opts: {
  resolveImageSrc: ImageSrcResolver;
  editable: boolean;
  /** Editor only: label/checkbox state of item cards. Read-only views render cards themselves. */
  items?: ItemCardController;
}): Extensions {
  return [
    StarterKit.configure({
      // Replaced by ItemDocument (allows item cards at the top level only).
      document: false,
      // Replaced by SafeLink below (allowlisted hrefs only).
      link: false,
      heading: { levels: [1, 2, 3] },
    }),
    ItemDocument,
    ItemCard.configure({ controller: opts.items ?? null }),
    SafeLink,
    TextStyle,
    SafeFontFamily,
    SafeFontSize,
    SafeColor,
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    ManualImage.configure({
      resolveSrc: opts.resolveImageSrc,
      resize: opts.editable
        ? { enabled: true, directions: ['bottom-right', 'bottom-left'], minWidth: 40, minHeight: 40, alwaysPreserveAspectRatio: true }
        : false,
    } as never),
  ];
}

export const EMPTY_DOC = { type: 'doc', content: [{ type: 'paragraph' }] };
