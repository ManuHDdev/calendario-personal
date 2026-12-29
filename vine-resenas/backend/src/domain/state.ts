import { HttpError } from '../errors';
import type { Estado, Product } from './types';

/**
 * Allowed state transitions (same-state is always a no-op and allowed).
 *
 *   pendiente --> listo --> resena_generada --> publicado
 *   (listo --> publicado is also allowed: published by hand, no generated review)
 *
 *   en_espera (stand-by) <-> pendiente and <-> listo. A parked product keeps all
 *   its feedback/media/stars. Leaving en_espera is allowed to pendiente or listo
 *   (listo needs feedback + stars like always; the "resume" action picks listo
 *   when the product is ready and pendiente otherwise).
 *
 * - `listo` is set only by a user/Claude through an explicit action (listo
 *   endpoint or PUT estado), never as a side effect of autosaving.
 * - `resena_generada` is reached ONLY through the review endpoint
 *   (`repo.setResena`), which does not go through this table.
 * - `publicado` is reached ONLY from `listo` or `resena_generada` via the publicado
 *   endpoint. It can be reopened if marked by mistake: to `resena_generada` (a review
 *   exists) or to `listo` (published by hand, no review was ever stored).
 * - `publicado -> pendiente` is deliberately NOT in this table: it only happens through
 *   the dedicated reopen action (`assertCanReopen`), so PUT estado cannot do it.
 */
const ALLOWED: Record<Estado, readonly Estado[]> = {
  pendiente: ['listo', 'en_espera'],
  listo: ['pendiente', 'en_espera', 'publicado'],
  en_espera: ['pendiente', 'listo'],
  resena_generada: ['pendiente', 'listo', 'publicado'],
  publicado: ['resena_generada', 'listo'],
};

export function canTransition(from: Estado, to: Estado): boolean {
  return from === to || ALLOWED[from].includes(to);
}

/** A product is ready for Claude to write the review once it has feedback and stars. */
export function isReadyForReview(p: Pick<Product, 'feedback' | 'estrellas'>): boolean {
  return p.feedback.trim() !== '' && p.estrellas !== null;
}

/** Throws 409 when moving `product` to `to` is not allowed. */
export function assertTransition(
  product: Pick<Product, 'estado' | 'feedback' | 'estrellas'>,
  to: Estado,
): void {
  if (!canTransition(product.estado, to)) {
    const hint =
      to === 'publicado'
        ? ' (only a product in listo or resena_generada can be marked as publicado)'
        : to === 'resena_generada'
          ? ' (resena_generada is only reached by storing a review via PUT .../resena)'
          : '';
    throw new HttpError(409, 'InvalidTransition', `Cannot move from ${product.estado} to ${to}${hint}`);
  }
  if (to === 'listo' && product.estado !== 'listo' && !isReadyForReview(product)) {
    throw new HttpError(409, 'ProductIncomplete', 'Feedback and stars are required before marking as listo');
  }
}

/**
 * The reopen action (`POST .../reabrir`) takes a product marked as published by mistake back to
 * `pendiente`. It only applies to `publicado`; unlike `canTransition`, same-state is not a no-op.
 */
export function assertCanReopen(product: Pick<Product, 'estado'>): void {
  if (product.estado !== 'publicado') {
    throw new HttpError(409, 'InvalidTransition', `Cannot reopen from ${product.estado}; product is not publicado`);
  }
}

/** Where "Sacar de espera" lands: listo when the product meets the listo preconditions, pendiente otherwise. */
export function resumeTarget(p: Pick<Product, 'feedback' | 'estrellas'>): Estado {
  return isReadyForReview(p) ? 'listo' : 'pendiente';
}

/**
 * The review endpoint never touches an already published product, nor a parked one:
 * en_espera -> resena_generada is forbidden, a product only leaves stand-by via "Sacar de espera".
 */
export function assertCanStoreReview(product: Pick<Product, 'estado'>): void {
  if (product.estado === 'publicado') {
    throw new HttpError(409, 'InvalidTransition', 'Product is already publicado');
  }
  if (product.estado === 'en_espera') {
    throw new HttpError(
      409,
      'InvalidTransition',
      'Product is en_espera; take it out of stand-by first (Sacar de espera) before storing a review',
    );
  }
}

/**
 * Extra rule for the free-form `estado` of `PUT /v1/products/:asin`: it may only
 * move among pendiente/listo/en_espera. `resena_generada` and `publicado` have dedicated
 * endpoints; the one exception is reopening a published product back to
 * `resena_generada` (reopening to `listo` is covered by the generic branch), which has no other route.
 */
export function assertEstadoViaPut(from: Estado, to: Estado): void {
  if (from === to || to === 'pendiente' || to === 'listo' || to === 'en_espera') return;
  if (to === 'resena_generada' && from === 'publicado') return;
  const via = to === 'publicado' ? 'POST .../publicado' : 'PUT .../resena';
  throw new HttpError(409, 'InvalidTransition', `estado ${to} cannot be set via PUT; use ${via}`);
}
