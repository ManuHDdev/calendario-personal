import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSaver, versionedSave, type SaveStatus } from './saver';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup(save = vi.fn().mockResolvedValue(undefined)) {
  const statuses: SaveStatus[] = [];
  const saver = createSaver<number>({ save, delayMs: 1000, onStatus: (s) => statuses.push(s) });
  return { saver, save, statuses };
}

describe('createSaver', () => {
  it('debounces to a single save of the latest payload', async () => {
    const { saver, save, statuses } = setup();
    saver.schedule(1);
    saver.schedule(2);
    saver.schedule(3);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(3, {});
    expect(statuses[statuses.length - 1]).toBe('saved');
  });

  it('flush saves immediately', async () => {
    const { saver, save } = setup();
    saver.schedule(7);
    await saver.flush();
    expect(save).toHaveBeenCalledWith(7, {});
    await vi.advanceTimersByTimeAsync(2000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('never runs two saves at once; a change during a save is sent afterwards', async () => {
    let release!: () => void;
    const save = vi
      .fn()
      .mockImplementationOnce(() => new Promise<void>((r) => (release = r)))
      .mockResolvedValue(undefined);
    const { saver } = setup(save);
    saver.schedule(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledTimes(1);
    saver.schedule(2);
    const flushing = saver.flush();
    expect(save).toHaveBeenCalledTimes(1);
    release();
    await flushing;
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith(2, {});
  });

  it('keeps a failed payload and retries it on flush', async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
    const { saver, statuses } = setup(save);
    saver.schedule(5);
    await saver.flush();
    expect(statuses[statuses.length - 1]).toBe('error');
    expect(saver.hasPending()).toBe(true);
    await saver.flush();
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith(5, {});
    expect(statuses[statuses.length - 1]).toBe('saved');
    expect(saver.hasPending()).toBe(false);
  });

  it('stops for good on a fatal error (409 conflict) and keeps reporting unsaved changes', async () => {
    const conflict = Object.assign(new Error('Conflict'), { status: 409 });
    const save = vi.fn().mockRejectedValueOnce(conflict).mockResolvedValue(undefined);
    const statuses: SaveStatus[] = [];
    const saver = createSaver<number>({
      save,
      delayMs: 1000,
      onStatus: (st) => statuses.push(st),
      isFatal: (err) => (err as { status?: number }).status === 409,
    });
    saver.schedule(1);
    await saver.flush();
    expect(statuses[statuses.length - 1]).toBe('conflict');
    expect(saver.isStopped()).toBe(true);
    // Neither new edits nor Ctrl+S send anything any more.
    saver.schedule(2);
    await vi.advanceTimersByTimeAsync(5000);
    await saver.flush();
    expect(save).toHaveBeenCalledTimes(1);
    expect(statuses[statuses.length - 1]).toBe('conflict');
    expect(saver.hasPending()).toBe(true);
  });
});

describe('flush on page unload', () => {
  it('starts the keepalive save synchronously and passes the option through', () => {
    const { saver, save } = setup();
    saver.schedule(9);
    void saver.flush({ keepalive: true });
    // No await: a beforeunload handler gets no second chance.
    expect(save).toHaveBeenCalledWith(9, { keepalive: true });
  });
});

describe('versionedSave', () => {
  it('sends the updated_at returned by the previous save as the next base', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({ updated_at: 'v2' })
      .mockResolvedValueOnce({ updated_at: 'v3' });
    const onSaved = vi.fn();
    const v = versionedSave<string>('v1', send, onSaved);
    await v.save('a');
    await v.save('b');
    expect(send).toHaveBeenNthCalledWith(1, 'a', 'v1', {});
    expect(send).toHaveBeenNthCalledWith(2, 'b', 'v2', {});
    expect(onSaved).toHaveBeenLastCalledWith('v3');
    expect(v.current()).toBe('v3');
  });

  it('keeps the old base when a save fails', async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ updated_at: 'v2' });
    const v = versionedSave<string>('v1', send);
    await expect(v.save('a')).rejects.toThrow('offline');
    await v.save('a');
    expect(send).toHaveBeenLastCalledWith('a', 'v1', {});
  });
});
