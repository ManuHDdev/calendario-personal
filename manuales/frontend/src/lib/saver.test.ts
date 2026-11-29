import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSaver, type SaveStatus } from './saver';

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
    expect(save).toHaveBeenCalledWith(3);
    expect(statuses[statuses.length - 1]).toBe('saved');
  });

  it('flush saves immediately', async () => {
    const { saver, save } = setup();
    saver.schedule(7);
    await saver.flush();
    expect(save).toHaveBeenCalledWith(7);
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
    expect(save).toHaveBeenLastCalledWith(2);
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
    expect(save).toHaveBeenLastCalledWith(5);
    expect(statuses[statuses.length - 1]).toBe('saved');
    expect(saver.hasPending()).toBe(false);
  });
});
