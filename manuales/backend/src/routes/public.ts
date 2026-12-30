import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { parseClaimerName } from '../domain/claims';
import { isUuid, referencedImageIds } from '../domain/content';
import { FONT_MIME } from '../domain/fileTypes';
import type { FontRow, Manual, ShareLink } from '../domain/types';
import { HttpError } from '../errors';
import {
  checklistState,
  generateClaimSecret,
  giftClaimState,
  hashClaimSecret,
  isClaimSecretShaped,
  requireItem,
} from '../services/items';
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
  /** Gift reserve/release writes per IP per window (tight: each one changes what other guests see). */
  maxWrites?: number;
  writeWindowMs?: number;
  /**
   * Checklist ticks per IP per window. Much looser than gift writes: a family behind one NAT address ticking a
   * 30+ item list must not hit 429.
   */
  maxTicks?: number;
  tickWindowMs?: number;
}

export const DEFAULT_PUBLIC_LIMITS: Required<PublicRateLimits> = {
  max: 300,
  windowMs: 60_000,
  maxFailures: 20,
  failureWindowMs: 10 * 60_000,
  maxWrites: 30,
  writeWindowMs: 10 * 60_000,
  maxTicks: 300,
  tickWindowMs: 10 * 60_000,
};

const CLAIM_SECRET_HEADER = 'x-claim-secret';
const checkSchema = z.object({ checked: z.boolean() }).strict();
const releaseSchema = z.object({ claimSecret: z.string().optional() }).strict();
const claimSchema = z.object({ name: z.unknown().optional() }).strict();

/** Per-kind item state a link holder sees: which items are reserved, never by whom or when. */
async function itemState(deps: AppDeps, link: ShareLink, manual: Manual) {
  if (manual.kind === 'gift_list') return giftClaimState(deps.repo, manual, link.id);
  if (manual.kind === 'checklist') return { checks: await checklistState(deps.repo, manual), canCheck: link.allow_check };
  return {};
}

/**
 * Public, no-auth routes for someone holding a share link. Mounted under /manuales/api/public.
 * The secret is the 256-bit token in the path (only its SHA-256 is stored). Every failure to resolve it is
 * the same 404. A viewer gets the title, the content and ONLY the images the current content references,
 * and only for the manual the link belongs to.
 */
export function publicRoutes(deps: AppDeps, overrides: PublicRateLimits = DEFAULT_PUBLIC_LIMITS) {
  const { repo, store } = deps;
  const limits = { ...DEFAULT_PUBLIC_LIMITS, ...overrides };
  const perIp = new RateLimiter(limits.max, limits.windowMs);
  const failures = new RateLimiter(limits.maxFailures, limits.failureWindowMs);
  const writes = new RateLimiter(limits.maxWrites, limits.writeWindowMs);
  const ticks = new RateLimiter(limits.maxTicks, limits.tickWindowMs);

  /** Separate per-IP budgets for item writes, counted before the token is even resolved. */
  function countWrite(request: FastifyRequest, limiter: RateLimiter = writes): void {
    if (!limiter.hit(request.ip).allowed) throw new HttpError(429, 'TooManyRequests', 'Too many requests');
  }

  /** Item routes only exist for the matching kind; otherwise the same 404 as an unknown item. */
  function requireKind(manual: Manual, kind: Manual['kind']): void {
    if (manual.kind !== kind) throw new HttpError(404, 'NotFound', 'Item not found');
  }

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
      return {
        title: manual.title,
        kind: manual.kind,
        content: manual.content,
        updatedAt: manual.updated_at,
        ...(await itemState(deps, link, manual)),
      };
    });

    // Lightweight polling of item state (reservations / ticks) without the content.
    app.get('/:token/state', async (request) => {
      const { link, manual } = await resolve(request);
      return { kind: manual.kind, ...(await itemState(deps, link, manual)) };
    });

    // ── Gift lists: reserve / release ──────────────────────────────────────
    app.post('/:token/items/:itemId/claim', async (request, reply) => {
      countWrite(request);
      const { link, manual } = await resolve(request);
      requireKind(manual, 'gift_list');
      const itemId = requireItem(manual, (request.params as { itemId: string }).itemId);
      // Name and link are stored for the owner (revealed only after CLAIM_REVEAL_AFTER_DAYS), never sent back.
      const claimerName = parseClaimerName(claimSchema.parse(request.body ?? {}).name);
      const claimSecret = generateClaimSecret();
      const claimed = await repo.claimItem({
        manualId: manual.id,
        itemId,
        secretHash: hashClaimSecret(claimSecret),
        claimerName,
        shareLinkId: link.id,
      });
      if (!claimed) {
        return reply.code(409).send({ error: 'AlreadyReserved', message: 'Alguien se te ha adelantado' });
      }
      // The secret travels once, in this response body; the browser keeps it to be able to release.
      return reply.code(201).send({ claimSecret });
    });

    // Released by the browser that reserved (its secret, in a header or the JSON body, never in the URL: URLs
    // end up in logs and history) OR by anyone using the same share link the reservation was made through.
    app.delete('/:token/items/:itemId/claim', async (request, reply) => {
      countWrite(request);
      const { link, manual } = await resolve(request);
      requireKind(manual, 'gift_list');
      const itemId = requireItem(manual, (request.params as { itemId: string }).itemId);
      const header = request.headers[CLAIM_SECRET_HEADER];
      const secret = typeof header === 'string' ? header : releaseSchema.parse(request.body ?? {}).claimSecret;
      const secretHash = isClaimSecretShaped(secret) ? hashClaimSecret(secret) : null;
      const result = await repo.releaseClaim(manual.id, itemId, { secretHash, shareLinkId: link.id });
      if (result === 'not_found') throw new HttpError(404, 'NotFound', 'No reservation for this item');
      if (result === 'forbidden') throw new HttpError(403, 'Forbidden', 'Esta reserva no es tuya');
      return reply.code(204).send();
    });

    // ── Checklists: tick / untick (only links with "Permitir tachar") ──────
    app.put('/:token/items/:itemId/check', async (request) => {
      countWrite(request, ticks);
      const { link, manual } = await resolve(request);
      requireKind(manual, 'checklist');
      const itemId = requireItem(manual, (request.params as { itemId: string }).itemId);
      if (!link.allow_check) throw new HttpError(403, 'Forbidden', 'Este enlace no permite tachar');
      const { checked } = checkSchema.parse(request.body ?? {});
      await repo.setItemChecked(manual.id, itemId, checked);
      return { checks: await checklistState(repo, manual) };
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

const FONT_FAMILY_DISALLOWED = /[^A-Za-z0-9 _-]/g;

/**
 * Family names are restricted to [letters digits space - _] on upload. We strip
 * anything outside that set here too, so the generated public CSS can never be
 * injected (a stray `"` or `}` in a family name) regardless of what is stored.
 */
export function sanitizeFontFamily(family: string): string {
  const cleaned = family.replace(FONT_FAMILY_DISALLOWED, '').trim().slice(0, 100);
  return cleaned.length > 0 ? cleaned : 'Font';
}

/** One @font-face per uploaded face. weight/style/format are DB-constrained enums; family is sanitized. */
export function buildFontCss(fonts: FontRow[]): string {
  return fonts
    .map(
      (f) =>
        `@font-face {\n  font-family: "${sanitizeFontFamily(f.family)}";\n  src: url("${API_PREFIX}/fonts/${f.id}") format("${FORMAT_HINT[f.format]}");\n` +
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
