import { TimeoutError, withTimeout } from '@/utils/timeout';
import { describe, expect, it } from 'vitest';

describe('withTimeout', () => {
  it('passes results and errors through', async () => {
    await expect(withTimeout(Promise.resolve(1), 50)).resolves.toBe(1);
    await expect(withTimeout(Promise.reject(new Error('no')), 50)).rejects.toThrow('no');
  });

  it('rejects when the promise never settles', async () => {
    const stalled = withTimeout(new Promise(() => {}), 5, 'too slow');
    await expect(stalled).rejects.toBeInstanceOf(TimeoutError);
    await expect(stalled).rejects.toThrow('too slow');
  });
});
