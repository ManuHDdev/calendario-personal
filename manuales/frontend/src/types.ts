import type { JSONContent } from '@tiptap/core';

export type ManualKind = 'manual' | 'gift_list' | 'checklist';

export const KIND_LABEL: Record<ManualKind, string> = {
  manual: 'Manual',
  gift_list: 'Lista de regalos',
  checklist: 'Lista de tareas',
};

/** `{ [itemId]: true }` — gift reservations or checklist ticks. */
export type ItemFlags = Record<string, true>;

export interface ManualSummary {
  id: string;
  title: string;
  kind: ManualKind;
  created_at: string;
  updated_at: string;
}

export interface Manual extends ManualSummary {
  content: JSONContent;
}

export interface ShareLinkInfo {
  id: string;
  label: string;
  createdAt: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
  active: boolean;
  /** Checklists: link holders may tick items ("Permitir tachar"). */
  allowCheck: boolean;
}

export interface CreatedShareLink extends ShareLinkInfo {
  token: string;
  /** Relative path, /manuales/p/<token>. */
  url: string;
}

export interface FontInfo {
  id: string;
  family: string;
  weight: number;
  style: 'normal' | 'italic';
  format: 'truetype' | 'opentype' | 'woff' | 'woff2';
  size: number;
  createdAt: string;
  url: string;
}

/** Item state a link holder sees (gift_list: claims + ownLinkClaims; checklist: checks + canCheck). */
export interface SharedItemState {
  kind: ManualKind;
  claims?: ItemFlags;
  /** Reservations made through the viewer's own link: any device using it may cancel them. */
  ownLinkClaims?: ItemFlags;
  checks?: ItemFlags;
  canCheck?: boolean;
}

export interface SharedManual extends SharedItemState {
  title: string;
  content: JSONContent;
  updatedAt: string;
}
