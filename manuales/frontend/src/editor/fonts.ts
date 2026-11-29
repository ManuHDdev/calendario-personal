import { cssFamily } from './textStyle';

export interface FontOption {
  label: string;
  /** Value stored in the textStyle mark (a CSS font-family list). */
  value: string;
  custom?: boolean;
}

/** Fonts every device has (or a close fallback). Uploaded fonts are appended to these. */
export const SYSTEM_FONTS: FontOption[] = [
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Tahoma', value: 'Tahoma, Verdana, sans-serif' },
  { label: 'Trebuchet MS', value: '"Trebuchet MS", sans-serif' },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Times New Roman', value: '"Times New Roman", Times, serif' },
  { label: 'Garamond', value: 'Garamond, "Times New Roman", serif' },
  { label: 'Courier New', value: '"Courier New", Courier, monospace' },
  { label: 'Sistema', value: 'system-ui, sans-serif' },
];

/** Picker entries for uploaded fonts: one per family (several weights/styles share a family). */
export function customFontOptions(fonts: { family: string }[]): FontOption[] {
  const families = [...new Set(fonts.map((f) => f.family))].sort((a, b) => a.localeCompare(b, 'es'));
  return families.map((family) => ({ label: family, value: `${cssFamily(family)}, sans-serif`, custom: true }));
}

export const FONT_STYLESHEET_HREF = '/manuales/api/fonts.css';
const LINK_ID = 'manuales-fonts';

/**
 * Adds (or, with `reload`, refreshes) the <link> to the generated @font-face stylesheet. Used by the editor
 * AND the public page, so uploaded fonts render for viewers without an account.
 */
export function ensureFontStylesheet(doc: Document = document, reload = false): void {
  let link = doc.getElementById(LINK_ID) as HTMLLinkElement | null;
  if (!link) {
    link = doc.createElement('link');
    link.id = LINK_ID;
    link.rel = 'stylesheet';
    link.href = FONT_STYLESHEET_HREF;
    doc.head.appendChild(link);
    return;
  }
  if (reload) link.href = `${FONT_STYLESHEET_HREF}?v=${Date.now()}`;
}
