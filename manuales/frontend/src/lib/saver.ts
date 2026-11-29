export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict';

export interface SaveOptions {
  /** The page is being closed: the request must survive the unload (fetch keepalive). */
  keepalive?: boolean;
}

/**
 * Debounced, serialized autosave. Only the latest payload is ever sent; a change made while a save is in
 * flight is queued and sent right after, so two saves never race and an older one can never land last.
 * A failed save keeps the payload: the next change, or `flush()` (Ctrl+S / the Guardar button), retries it.
 * An error for which `isFatal` returns true (e.g. a 409 conflict) stops the saver for good: nothing more is
 * sent, the status stays 'conflict' and the payload is kept so `hasPending()` still reports unsaved changes.
 */
export function createSaver<T>(opts: {
  save: (payload: T, options: SaveOptions) => Promise<void>;
  delayMs: number;
  onStatus: (status: SaveStatus, error?: string) => void;
  isFatal?: (err: unknown) => boolean;
}) {
  let pending: T | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight: Promise<void> | null = null;
  let stopped = false;

  async function run(options: SaveOptions = {}): Promise<void> {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (stopped) return;
    if (inFlight) {
      await inFlight;
      if (pending !== null && !inFlight) return run(options);
      return;
    }
    if (pending === null) return;
    const payload = pending;
    pending = null;
    opts.onStatus('saving');
    inFlight = (async () => {
      try {
        await opts.save(payload, options);
        opts.onStatus(pending === null ? 'saved' : 'dirty');
      } catch (err) {
        // Keep it unless something newer superseded it.
        if (pending === null) pending = payload;
        const message = err instanceof Error ? err.message : 'Error al guardar';
        if (opts.isFatal?.(err)) {
          stopped = true;
          opts.onStatus('conflict', message);
        } else {
          opts.onStatus('error', message);
        }
      }
    })();
    await inFlight;
    inFlight = null;
  }

  return {
    schedule(payload: T) {
      pending = payload;
      if (stopped) return;
      opts.onStatus('dirty');
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void run(), opts.delayMs);
    },
    /**
     * Saves now (if anything is pending) and resolves when done. When nothing is in flight the request is
     * started synchronously, which is what a beforeunload handler needs.
     */
    flush: (options?: SaveOptions) => run(options),
    hasPending: () => pending !== null || inFlight !== null,
    isStopped: () => stopped,
    cancel() {
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}

/**
 * Wraps a PUT that takes the `updated_at` the client last saw (optimistic concurrency) and returns the new
 * one: each save sends the value returned by the previous successful save.
 */
export function versionedSave<P>(
  initialUpdatedAt: string,
  send: (payload: P, baseUpdatedAt: string, options: SaveOptions) => Promise<{ updated_at: string }>,
  onSaved?: (updatedAt: string) => void,
) {
  let base = initialUpdatedAt;
  return {
    save: async (payload: P, options: SaveOptions = {}) => {
      const r = await send(payload, base, options);
      base = r.updated_at;
      onSaved?.(base);
    },
    current: () => base,
  };
}
