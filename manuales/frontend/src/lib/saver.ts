export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

/**
 * Debounced, serialized autosave. Only the latest payload is ever sent; a change made while a save is in
 * flight is queued and sent right after, so two saves never race and an older one can never land last.
 * A failed save keeps the payload: the next change, or `flush()` (Ctrl+S / the Guardar button), retries it.
 */
export function createSaver<T>(opts: {
  save: (payload: T) => Promise<void>;
  delayMs: number;
  onStatus: (status: SaveStatus, error?: string) => void;
}) {
  let pending: T | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight: Promise<void> | null = null;

  async function run(): Promise<void> {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (inFlight) {
      await inFlight;
      if (pending !== null && !inFlight) return run();
      return;
    }
    if (pending === null) return;
    const payload = pending;
    pending = null;
    opts.onStatus('saving');
    inFlight = (async () => {
      try {
        await opts.save(payload);
        opts.onStatus(pending === null ? 'saved' : 'dirty');
      } catch (err) {
        // Keep it unless something newer superseded it.
        if (pending === null) pending = payload;
        opts.onStatus('error', err instanceof Error ? err.message : 'Error al guardar');
      }
    })();
    await inFlight;
    inFlight = null;
  }

  return {
    schedule(payload: T) {
      pending = payload;
      opts.onStatus('dirty');
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void run(), opts.delayMs);
    },
    /** Saves now (if anything is pending) and resolves when done. */
    flush: () => run(),
    hasPending: () => pending !== null || inFlight !== null,
    cancel() {
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}
