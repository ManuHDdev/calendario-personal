import type { FastifyInstance, FastifyRequest } from 'fastify';
import { isUuid, referencedImageIds } from '../domain/content';
import { FONT_MIME } from '../domain/fileTypes';
import type { FontRow } from '../domain/types';
import { HttpError } from '../errors';
import { RateLimiter } from '../services/rateLimiter';
import { resolveShareLink } from '../services/shareLinks';
import type { AppDeps } from './deps';
import { API_PREFIX } from './deps';
import { fontPath, imagePath, sendStored } from './files';

export interface PublicRateLimits {
  /** Requests per IP per window, any /public route. */
  max: number;
  windowMs: number;
  /** Unknown/revoked-token lookups per IP per window before the IP is blocked outright. */
  maxFailures: number;
  failureWindowMs: number;
}

export const DEFAULT_PUBLIC_LIMITS: PublicRateLimits = {
  max: 300,
  windowMs: 60_000,
  maxFailures: 20,
  failureWindowMs: 10 * 60_000,
};

/**
 * Public, no-auth routes for someone holding a share link. Mounted under /manuales/api/public.
 * The secret is the 256-bit token in the path (only its SHA-256 is stored). Every failure to resolve it is
 * the same 404. A viewer gets the title, the content and ONLY the images the current content references,
 * and only for the manual the link belongs to.
 */
export function publicRoutes(deps: AppDeps, limits: PublicRateLimits = DEFAULT_PUBLIC_LIMITS) {
  const { repo, store } = deps;
  const perIp = new RateLimiter(limits.max, limits.windowMs);
  const failures = new RateLimiter(limits.maxFailures, limits.failureWindowMs);

  async function resolve(request: FastifyRequest) {
    if (failures.blocked(request.ip).blocked) throw new HttpError(429, 'TooManyRequests', 'Too many requests');
    try {
      return await resolveShareLink(repo, (request.params as { token: string }).token);
    } catch (err) {
      if (err instanceof HttpError && err.statusCode === 404) failures.hit(request.ip);
      throw err;
    }
  }

  return async function (app: FastifyInstance): Promise<void> {
    app.addHook('onRequest', async (request, reply) => {
      const r = perIp.hit(request.ip);
      if (!r.allowed) {
        reply.header('Retry-After', String(r.retryAfterSec));
        throw new HttpError(429, 'TooManyRequests', 'Too many requests');
      }
      // The token must never be cached by intermediaries or leak through the Referer header.
      reply.header('Referrer-Policy', 'no-referrer').header('Cache-Control', 'no-store');
    });

    app.get('/:token', async (request) => {
      const { link, manual } = await resolve(request);
      await repo.touchShareLink(link.id);
      return { title: manual.title, content: manual.content, updatedAt: manual.updated_at };
    });

    app.get('/:token/images/:imageId', async (request, reply) => {
      const { manual } = await resolve(request);
      const imageId = (request.params as { imageId: string }).imageId;
      if (!isUuid(imageId) || !referencedImageIds(manual.content).has(imageId)) {
        throw new HttpError(404, 'NotFound', 'Image not found');
      }
      const img = await repo.getImage(imageId);
      if (!img || img.manual_id !== manual.id) throw new HttpError(404, 'NotFound', 'Image not found');
      // no-store from the hook stays: once a link is revoked, nothing should keep serving from caches.
      return sendStored(reply, store, imagePath(img.manual_id, img.filename), img.mime, 'no-store');
    });
  };
}

const FORMAT_HINT: Record<FontRow['format'], string> = {
  truetype: 'truetype',
  opentype: 'opentype',
  woff: 'woff',
  woff2: 'woff2',
};

/** One @font-face per uploaded face. Family names are restricted to [letters digits space - _] on upload. */
export function buildFontCss(fonts: FontRow[]): string {
  return fonts
    .map(
      (f) =>
        `@font-face {\n  font-family: "${f.family}";\n  src: url("${API_PREFIX}/fonts/${f.id}") format("${FORMAT_HINT[f.format]}");\n` +
        `  font-weight: ${f.weight};\n  font-style: ${f.style};\n  font-display: swap;\n}\n`,
    )
    .join('\n');
}

/**
 * Fonts are public on purpose: the public viewer has no account and must render the same typefaces as the
 * editor. They are typefaces the owner uploaded, not manual content, so exposing them leaks nothing private.
 */
export function fontRoutes(deps: AppDeps) {
  const { repo, store } = deps;
  return async function (app: FastifyInstance): Promise<void> {
    app.get('/fonts.css', async (_request, reply) => {
      const css = buildFontCss(await repo.listFonts());
      return reply
        .header('Content-Type', 'text/css; charset=utf-8')
        .header('X-Content-Type-Options', 'nosniff')
        // Revalidate every time: a newly uploaded font must show up without a hard reload.
        .header('Cache-Control', 'no-cache')
        .send(css);
    });

    app.get('/fonts/:id', async (request, reply) => {
      const id = (request.params as { id: string }).id;
      if (!isUuid(id)) throw new HttpError(404, 'NotFound', 'Font not found');
      const font = await repo.getFont(id);
      if (!font) throw new HttpError(404, 'NotFound', 'Font not found');
      // A font id is never reused (a re-upload gets a new UUID), so the bytes are immutable.
      return sendStored(reply, store, fontPath(font.filename), FONT_MIME[font.format], 'public, max-age=31536000, immutable');
    });
  };
}
