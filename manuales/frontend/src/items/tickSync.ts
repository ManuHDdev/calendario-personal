import type { ItemFlags } from '../types';

/** `flags` with `itemId` set (true) or removed (false). Never mutates `flags`. */
export function withFlag(flags: ItemFlags, itemId: string, on: boolean): ItemFlags {
  const next = { ...flags };
  if (on) next[itemId] = true;
  else delete next[itemId];
  return next;
}

/**
 * Keeps optimistic checklist ticks consistent when requests overlap (fast clicking, slow network).
 * The server answers every tick with the whole map, but that map is a snapshot taken when THAT request ran:
 * applying it wholesale lets an older answer undo a newer optimistic tick on another item. So:
 * - each answer only settles its own item;
 * - an answer for an item that was ticked again since is ignored (the newer request will settle it);
 * - while a tick is in flight, any full map (poll, reload) keeps the optimistic value for that item.
 */
export class TickTracker {
  private seq = 0;
  private readonly pending = new Map<string, { seq: number; checked: boolean }>();

  /** Registers a tick about to be sent; returns its sequence number. */
  begin(itemId: string, checked: boolean): number {
    const seq = ++this.seq;
    this.pending.set(itemId, { seq, checked });
    return seq;
  }

  /**
   * Call when the request finishes (ok or not). True when it is still the latest tick of that item, i.e. its
   * outcome should be applied; the item is then no longer pending.
   */
  finish(itemId: string, seq: number): boolean {
    if (this.pending.get(itemId)?.seq !== seq) return false;
    this.pending.delete(itemId);
    return true;
  }

  /** A full map from the server with the in-flight optimistic ticks laid on top. */
  overlay(flags: ItemFlags): ItemFlags {
    let out = flags;
    for (const [itemId, { checked }] of this.pending) out = withFlag(out, itemId, checked);
    return out;
  }
}
