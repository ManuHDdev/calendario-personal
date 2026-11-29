import type { JSONContent } from '@tiptap/core';

export interface ManualSummary {
  id: string;
  title: string;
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

export interface SharedManual {
  title: string;
  content: JSONContent;
  updatedAt: string;
}
