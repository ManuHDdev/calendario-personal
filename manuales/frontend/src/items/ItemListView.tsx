import type { JSONContent } from '@tiptap/core';
import { useMemo, useState } from 'react';
import { ITEM_LABEL, splitSegments } from '../editor/itemCard';
import type { ImageSrcResolver } from '../editor/extensions';
import ManualView from '../editor/ManualView';
import type { ItemFlags, ManualKind } from '../types';
import { revealBadgeText, type RevealedClaim } from './claimReveal';
import { firstLine } from './itemTitle';

export interface ChecklistControls {
  checks: ItemFlags;
  /** False: ticks are shown read-only. */
  canCheck: boolean;
  onToggle: (itemId: string, checked: boolean) => void;
}

export interface GiftControls {
  claims: ItemFlags;
  /** Items reserved by this browser (it holds their secret). */
  mine: Set<string>;
  /** Items reserved through this same share link (from any device): they can be cancelled from here. */
  ownLink: ItemFlags;
  /** Item with a request in flight. */
  busy: string | null;
  onReserve: (itemId: string) => void;
  onRelease: (itemId: string) => void;
}

interface Props {
  content: JSONContent;
  resolveImageSrc: ImageSrcResolver;
  kind: ManualKind;
  checklist?: ChecklistControls;
  gift?: GiftControls;
  /** Owner view of a gift list: reservations old enough to be shown, by item id. */
  revealed?: Record<string, RevealedClaim>;
}


/**
 * Read-only rendering of a manual whose top-level item cards get per-kind controls (reserve a gift, tick a
 * task). Plain blocks and card bodies still go through the ProseMirror schema (ManualView), never innerHTML.
 */
export default function ItemListView({ content, resolveImageSrc, kind, checklist, gift, revealed }: Props) {
  const segments = useMemo(
    () => splitSegments(content).map((s) => ({ ...s, doc: { type: 'doc', content: s.content } as JSONContent })),
    [content],
  );
  const itemIds = segments.flatMap((s) => (s.kind === 'item' ? [s.itemId] : []));
  const done = checklist ? itemIds.filter((id) => checklist.checks[id]).length : 0;

  return (
    <div className="item-list">
      {kind === 'checklist' && checklist && itemIds.length > 0 && (
        <div className="item-progress" role="status" aria-label={`${done} de ${itemIds.length} hechas`}>
          <div className="item-progress__bar">
            <span style={{ width: `${(done / itemIds.length) * 100}%` }} />
          </div>
          <span className="item-progress__text">
            {done} / {itemIds.length}
          </span>
        </div>
      )}
      {segments.map((s, i) =>
        s.kind === 'blocks' ? (
          <ManualView key={`b${i}`} content={s.doc} resolveImageSrc={resolveImageSrc} />
        ) : (
          <ItemCardView
            key={s.itemId}
            itemId={s.itemId}
            title={firstLine(s.content)}
            kind={kind}
            checklist={checklist}
            gift={gift}
            revealed={revealed?.[s.itemId]}
          >
            <ManualView content={s.doc} resolveImageSrc={resolveImageSrc} />
          </ItemCardView>
        ),
      )}
    </div>
  );
}

function ItemCardView(props: {
  itemId: string;
  title: string;
  kind: ManualKind;
  checklist?: ChecklistControls;
  gift?: GiftControls;
  revealed?: RevealedClaim;
  children: React.ReactNode;
}) {
  const { itemId, title, kind, checklist, gift, revealed, children } = props;
  const [expanded, setExpanded] = useState(false);

  if (kind === 'checklist' && checklist) {
    const checked = checklist.checks[itemId] === true;
    return (
      <section className={`item-card${checked ? ' item-card--checked' : ''}`} data-item-id={itemId} aria-label={title}>
        <div className="item-card__header">
          <label className="item-card__check-label">
            <input
              type="checkbox"
              className="item-card__check"
              checked={checked}
              disabled={!checklist.canCheck}
              aria-label={`${checked ? 'Desmarcar' : 'Marcar como hecha'}: ${title}`}
              onChange={(e) => checklist.onToggle(itemId, e.target.checked)}
            />
            <span className="item-card__label">{checked ? 'Hecha' : ITEM_LABEL.checklist}</span>
          </label>
        </div>
        <div className="item-card__body">{children}</div>
      </section>
    );
  }

  if (kind === 'gift_list' && gift) {
    const reserved = gift.claims[itemId] === true;
    // Cancellable from here: this browser holds the secret, or it was reserved through this same link.
    const held = reserved && gift.mine.has(itemId);
    const viaLink = reserved && !held && gift.ownLink[itemId] === true;
    const mine = held || viaLink;
    const taken = reserved && !mine;
    const busy = gift.busy === itemId;
    const cls = mine ? ' item-card--mine' : taken ? ' item-card--reserved' : '';
    return (
      <section className={`item-card${cls}`} data-item-id={itemId} aria-label={title}>
        <div className="item-card__header">
          {held ? (
            <span className="item-badge item-badge--mine">Lo has reservado tú</span>
          ) : viaLink ? (
            <span className="item-badge item-badge--mine">Reservado con este enlace</span>
          ) : taken ? (
            <span className="item-badge">Reservado</span>
          ) : (
            <span className="item-card__label">{ITEM_LABEL.gift_list}</span>
          )}
          <span className="item-card__spacer" />
          {mine ? (
            <button type="button" className="btn btn--small" disabled={busy} onClick={() => gift.onRelease(itemId)}>
              Anular reserva
            </button>
          ) : taken ? (
            <button
              type="button"
              className="btn btn--small btn--ghost"
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? 'Ocultar' : 'Ver detalles'}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn--small btn--primary"
              disabled={busy}
              aria-label={`Reservar: ${title}`}
              onClick={() => gift.onReserve(itemId)}
            >
              Reservar
            </button>
          )}
        </div>
        {taken && !expanded ? (
          <p className="item-card__collapsed muted small">{title}</p>
        ) : (
          <div className="item-card__body">{children}</div>
        )}
      </section>
    );
  }

  if (kind === 'gift_list' && revealed) {
    return (
      <section className="item-card item-card--revealed" data-item-id={itemId} aria-label={title}>
        <div className="item-card__header">
          <span className="item-badge item-badge--revealed">{revealBadgeText(revealed)}</span>
        </div>
        <div className="item-card__body">{children}</div>
      </section>
    );
  }

  return (
    <section className="item-card" data-item-id={itemId} aria-label={title}>
      <div className="item-card__body">{children}</div>
    </section>
  );
}
