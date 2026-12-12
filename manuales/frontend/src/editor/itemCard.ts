import { Node, type Editor, type JSONContent } from '@tiptap/core';
import { Fragment, NodeRange, Slice, type Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state';
import { revealBadgeText, type RevealedClaim } from '../items/claimReveal';
import type { ManualKind } from '../types';

/**
 * Item cards: a top-level card of rich blocks (paragraphs, images, lists...) with a stable `itemId`. What it
 * means depends on the manual's kind — a gift that link holders reserve, a task that gets ticked off, or
 * nothing for a plain manual — and that state lives server-side keyed by itemId, never in the content.
 * Mirrors the backend rules (backend/src/domain/content.ts): top level only, UUID v4 id, unique per doc.
 */

export const ITEM_CARD = 'itemCard';

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const isItemId = (v: unknown): v is string => typeof v === 'string' && UUID_V4_RE.test(v);

/** Lowercase UUID v4. crypto.randomUUID needs a secure context; fall back to getRandomValues. */
export function newItemId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Label of the card (and of the toolbar button) for each kind. */
export const ITEM_LABEL: Record<ManualKind, string> = { manual: 'Elemento', gift_list: 'Regalo', checklist: 'Tarea' };

/**
 * State the editor's card node views show (checklist checkbox, label). The extension list is built once,
 * so this is a small mutable store the editor page updates; node views subscribe to it.
 */
export interface ItemCardController {
  kind(): ManualKind;
  isChecked(itemId: string): boolean;
  /** Gift lists: a reservation old enough for the owner to see (absent for younger ones or none). */
  revealed?(itemId: string): RevealedClaim | undefined;
  /** Absent: the checkbox is read-only. */
  toggle?: (itemId: string, checked: boolean) => void;
  subscribe(listener: () => void): () => void;
}

export function createItemController(
  initial: { kind: ManualKind; checks?: Record<string, true> },
  toggle?: (itemId: string, checked: boolean) => void,
) {
  let kind = initial.kind;
  let checks = initial.checks ?? {};
  let revealed: Record<string, RevealedClaim> = {};
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  return {
    kind: () => kind,
    isChecked: (id: string) => checks[id] === true,
    revealed: (id: string) => revealed[id],
    toggle,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setKind(k: ManualKind) {
      kind = k;
      emit();
    },
    setChecks(c: Record<string, true>) {
      checks = c;
      emit();
    },
    setRevealed(r: Record<string, RevealedClaim>) {
      revealed = r;
      emit();
    },
  };
}

/** Top-level doc node: cards may only sit directly under it (they are not in the `block` group). */
export const ItemDocument = Node.create({
  name: 'doc',
  topNode: true,
  content: `(block | ${ITEM_CARD})+`,
});

/** Gives every card a valid id and makes ids unique (first occurrence in document order keeps its id). */
function fixIds(state: EditorState): Transaction | null {
  const seen = new Set<string>();
  let tr: Transaction | null = null;
  state.doc.forEach((node, offset) => {
    if (node.type.name !== ITEM_CARD) return;
    const id = node.attrs.itemId as unknown;
    if (isItemId(id) && !seen.has(id)) {
      seen.add(id);
      return;
    }
    const fresh = newItemId();
    seen.add(fresh);
    tr = (tr ?? state.tr).setNodeMarkup(offset, undefined, { ...node.attrs, itemId: fresh });
  });
  return tr;
}

/** Copies of cards already in the document get new ids (a cut-and-paste move keeps its id). */
function regenerateDuplicates(fragment: Fragment, existing: Set<string>): Fragment {
  const out: PMNode[] = [];
  fragment.forEach((node) => {
    if (node.type.name === ITEM_CARD && (!isItemId(node.attrs.itemId) || existing.has(node.attrs.itemId as string))) {
      out.push(node.type.create({ ...node.attrs, itemId: newItemId() }, node.content, node.marks));
    } else out.push(node);
  });
  return Fragment.from(out);
}

export function docItemIds(doc: PMNode): Set<string> {
  const ids = new Set<string>();
  doc.forEach((n) => {
    if (n.type.name === ITEM_CARD && isItemId(n.attrs.itemId)) ids.add(n.attrs.itemId as string);
  });
  return ids;
}

/** Position of the top-level card containing the selection, or null. */
function enclosingCard(state: EditorState): { pos: number; node: PMNode } | null {
  const { $from } = state.selection;
  if ($from.depth >= 1) {
    const node = $from.node(1);
    if (node.type.name === ITEM_CARD) return { pos: $from.before(1), node };
  }
  // A whole card selected as a node.
  const sel = state.selection as { node?: PMNode; from: number };
  if (sel.node?.type.name === ITEM_CARD) return { pos: sel.from, node: sel.node };
  return null;
}

export const isInItemCard = (editor: Editor) => enclosingCard(editor.state) !== null;

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    itemCard: {
      /** Wraps the top-level blocks touched by the selection in a card, or unwraps the card the cursor is in. */
      toggleItemCard: () => ReturnType;
    };
  }
}

export const ItemCard = Node.create<{ controller: ItemCardController | null }>({
  name: ITEM_CARD,
  content: 'block+',
  defining: true,

  addOptions() {
    return { controller: null };
  },

  addAttributes() {
    return {
      itemId: {
        default: null,
        parseHTML: (el: HTMLElement) => (isItemId(el.dataset.itemId) ? el.dataset.itemId : null),
        renderHTML: (attrs: Record<string, unknown>) => (isItemId(attrs.itemId) ? { 'data-item-id': attrs.itemId } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-item-card]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', { ...HTMLAttributes, 'data-item-card': '', class: 'item-card' }, ['div', { class: 'item-card__body' }, 0]];
  },

  addCommands() {
    return {
      toggleItemCard:
        () =>
        ({ state, tr, dispatch }) => {
          const card = enclosingCard(state);
          if (card) {
            if (dispatch) tr.replaceWith(card.pos, card.pos + card.node.nodeSize, card.node.content);
            return true;
          }
          const { $from, $to } = state.selection;
          // Top-level blocks covering the selection (a cursor in a list item wraps the whole list).
          const start = $from.depth >= 1 ? $from.before(1) : $from.pos;
          const end = $to.depth >= 1 ? $to.after(1) : $to.pos;
          if (end <= start) {
            // Gap cursor or similar: insert an empty card.
            const empty = this.type.create({ itemId: newItemId() }, state.schema.nodes.paragraph.create());
            if (dispatch) tr.insert(start, empty);
            return true;
          }
          const range = new NodeRange(tr.doc.resolve(start), tr.doc.resolve(end), 0);
          if (dispatch) tr.wrap(range, [{ type: this.type, attrs: { itemId: newItemId() } }]);
          return true;
        },
    };
  },

  addNodeView() {
    const controller = this.options.controller;
    if (!controller) return null as never;
    return ({ node: initial }) => {
      let node = initial;
      const dom = document.createElement('div');
      dom.className = 'item-card';
      dom.dataset.itemCard = '';
      const header = document.createElement('div');
      header.className = 'item-card__header';
      header.contentEditable = 'false';
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.className = 'item-card__check';
      const label = document.createElement('span');
      label.className = 'item-card__label';
      const badge = document.createElement('span');
      badge.className = 'item-badge item-badge--revealed';
      header.append(check, label, badge);
      const body = document.createElement('div');
      body.className = 'item-card__body';
      dom.append(header, body);

      const render = () => {
        const kind = controller.kind();
        const id = node.attrs.itemId as string | null;
        const checked = kind === 'checklist' && !!id && controller.isChecked(id);
        label.textContent = ITEM_LABEL[kind];
        check.hidden = kind !== 'checklist';
        check.checked = checked;
        check.disabled = !controller.toggle || !id;
        check.setAttribute('aria-label', checked ? 'Desmarcar tarea' : 'Marcar tarea como hecha');
        dom.classList.toggle('item-card--checked', checked);
        const claim = kind === 'gift_list' && id ? controller.revealed?.(id) : undefined;
        badge.hidden = !claim;
        badge.textContent = claim ? revealBadgeText(claim) : '';
        if (id) dom.dataset.itemId = id;
      };
      check.addEventListener('change', () => {
        const id = node.attrs.itemId as string | null;
        if (id && controller.toggle) controller.toggle(id, check.checked);
      });
      const unsubscribe = controller.subscribe(render);
      render();

      return {
        dom,
        contentDOM: body,
        update: (next: PMNode) => {
          if (next.type !== node.type) return false;
          node = next;
          render();
          return true;
        },
        stopEvent: (event: Event) => header.contains(event.target as globalThis.Node),
        ignoreMutation: (m) => header.contains(m.target as globalThis.Node),
        destroy: unsubscribe,
      };
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('itemCardIds'),
        appendTransaction: (trs, _old, state) => (trs.some((t) => t.docChanged) ? fixIds(state) : null),
        props: {
          transformPasted: (slice, view) =>
            new Slice(regenerateDuplicates(slice.content, docItemIds(view.state.doc)), slice.openStart, slice.openEnd),
        },
      }),
    ];
  },
});

/** Splits a document into runs of plain blocks and top-level cards (used by the read-only list views). */
export type DocSegment = { kind: 'blocks'; content: JSONContent[] } | { kind: 'item'; itemId: string; content: JSONContent[] };

export function splitSegments(doc: JSONContent): DocSegment[] {
  const out: DocSegment[] = [];
  for (const node of doc.content ?? []) {
    if (node.type === ITEM_CARD && isItemId(node.attrs?.itemId)) {
      out.push({ kind: 'item', itemId: node.attrs!.itemId as string, content: node.content ?? [] });
    } else {
      const last = out[out.length - 1];
      if (last?.kind === 'blocks') last.content.push(node);
      else out.push({ kind: 'blocks', content: [node] });
    }
  }
  return out;
}

/** Ids of the cards in a JSON document, in order. */
export const contentItemIds = (doc: JSONContent): string[] =>
  splitSegments(doc).flatMap((s) => (s.kind === 'item' ? [s.itemId] : []));
