export interface DocNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  text?: string;
}

/** What the item cards of a manual mean. See infra/init.sql (manual.kind). */
export const MANUAL_KINDS = ['manual', 'gift_list', 'checklist'] as const;
export type ManualKind = (typeof MANUAL_KINDS)[number];

export interface ManualSummary {
  id: string;
  title: string;
  kind: ManualKind;
  created_at: string;
  updated_at: string;
}

export interface Manual extends ManualSummary {
  content: DocNode;
}

export interface ImageRow {
  id: string;
  manual_id: string;
  filename: string;
  mime: string;
  size: number;
  created_at: string;
  /** The upload this image was cropped from (null for an uncropped upload). Same manual by construction. */
  original_image_id: string | null;
}

export interface ShareLink {
  id: string;
  manual_id: string;
  token_hash: string;
  label: string;
  created_at: string;
  revoked_at: string | null;
  last_used_at: string | null;
  /** Checklists only: link holders may tick/untick items. */
  allow_check: boolean;
}

export type FontFormat = 'truetype' | 'opentype' | 'woff' | 'woff2';
export type FontStyle = 'normal' | 'italic';

export interface FontRow {
  id: string;
  family: string;
  weight: number;
  style: FontStyle;
  format: FontFormat;
  filename: string;
  size: number;
  created_at: string;
}
