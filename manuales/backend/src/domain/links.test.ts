import { describe, expect, it } from 'vitest';
import { HttpError } from '../errors';
import { validateContent } from './content';
import { LINK_REL, MAX_HREF_LENGTH, isAllowedHref } from './links';

// Built from char codes so the invisible characters are explicit in the source.
const ch = (code: number) => String.fromCharCode(code);
const TAB = ch(9);
const LF = ch(10);
const CR = ch(13);
const NUL = ch(0);
const BACKSLASH = ch(92);
const ZWSP = ch(0x200b);
const NBSP = ch(0xa0);
const RLO = ch(0x202e);
const BOM = ch(0xfeff);

export const GOOD_HREFS = [
  'https://example.com',
  'http://example.com/a/b?c=d&e=f#g',
  'HTTPS://EXAMPLE.COM/Path',
  'https://sub.example.co.uk:8443/x',
  'https://xn--and-6ma2c.es/p%C3%A1gina',
  'mailto:ana@example.com',
  'mailto:ana@example.com?subject=Hola%20mundo',
  'tel:+34600111222',
  'tel:600-111-222',
];

export const BAD_HREFS = [
  'javascript:alert(1)',
  'JaVaScRiPt:alert(1)',
  ' javascript:alert(1)',
  `java${TAB}script:alert(1)`,
  `java${LF}script:alert(1)`,
  `java${CR}script:alert(1)`,
  `java${NUL}script:alert(1)`,
  `${ZWSP}javascript:alert(1)`,
  `${BOM}https://example.com`,
  `https://exa${NBSP}mple.com`,
  `https://example.com${RLO}moc.live`,
  'javascript://example.com/%0aalert(1)',
  'data:text/html,<script>alert(1)</script>',
  'data:image/png;base64,AAAA',
  'vbscript:msgbox(1)',
  'file:///etc/passwd',
  'blob:https://example.com/uuid',
  'ftp://example.com',
  '//evil.com',
  '///evil.com',
  `${BACKSLASH}${BACKSLASH}evil.com`,
  `https:${BACKSLASH}${BACKSLASH}evil.com`,
  `https:/${BACKSLASH}evil.com`,
  'https:evil.com',
  'https:/evil.com',
  'http://',
  'https://?x',
  '/relative/path',
  '#anchor',
  'example.com',
  'https://exa mple.com',
  'mailto:',
  'mailto:not-an-address',
  'mailto:a@b<script>',
  'tel:javascript:alert(1)',
  'tel:',
  '',
  `https://e.com/${'a'.repeat(MAX_HREF_LENGTH)}`,
];

describe('link href allowlist', () => {
  it.each(GOOD_HREFS)('accepts %s', (href) => expect(isAllowedHref(href)).toBe(true));
  it.each(BAD_HREFS.map((h) => [JSON.stringify(h), h]))('rejects %s', (_label, href) => expect(isAllowedHref(href)).toBe(false));
  it('rejects non-strings and caps the length at 2048', () => {
    for (const v of [undefined, null, 1, {}, ['https://example.com']]) expect(isAllowedHref(v)).toBe(false);
    const base = 'https://e.com/';
    expect(isAllowedHref(base + 'a'.repeat(MAX_HREF_LENGTH - base.length))).toBe(true);
    expect(isAllowedHref(base + 'a'.repeat(MAX_HREF_LENGTH - base.length + 1))).toBe(false);
  });
});

const docWithLink = (attrs: unknown) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'enlace', marks: [{ type: 'link', attrs }] }] }],
});
const linkAttrs = (doc: ReturnType<typeof validateContent>) => doc.content![0].content![0].marks![0].attrs;

describe('content validation with link marks', () => {
  it('accepts a safe link and pins rel/target, dropping any other attribute', () => {
    const doc = validateContent(
      docWithLink({ href: 'https://example.com', target: '_self', rel: 'opener', class: 'evil', title: 'x', onclick: 'alert(1)' }),
    );
    expect(linkAttrs(doc)).toEqual({ href: 'https://example.com', target: '_blank', rel: LINK_REL, class: null, title: null });
  });

  it.each(BAD_HREFS.slice(0, 20).map((h) => [JSON.stringify(h), h]))('rejects the save for href %s', (_l, href) => {
    const err = (() => {
      try {
        validateContent(docWithLink({ href }));
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).statusCode).toBe(400);
  });

  it('rejects link marks without attrs or href, and links nested deep in lists', () => {
    expect(() => validateContent(docWithLink(undefined))).toThrow(/Links/);
    expect(() => validateContent(docWithLink({}))).toThrow(/Links/);
    const nested = {
      type: 'doc',
      content: [
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }] }],
            },
          ],
        },
      ],
    };
    expect(() => validateContent(nested)).toThrow(/Links/);
  });
});
