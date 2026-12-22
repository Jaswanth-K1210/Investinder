import { beforeEach, describe, expect, it } from 'vitest';
import { createMemoryQueue, type JobHandlers, type MemoryQueue } from '../index';

type Jobs = { greet: { name: string }; tick: null };

describe('memory queue', () => {
  let time: number;
  let queue: MemoryQueue<Jobs>;
  let seen: string[];
  let handlers: JobHandlers<Jobs>;
  let errors: { attempt: number; final: boolean }[];

  beforeEach(() => {
    time = Date.parse('2026-12-23T00:00:00Z');
    seen = [];
    errors = [];
    queue = createMemoryQueue<Jobs>({
      now: () => new Date(time),
      onError: (job) => errors.push(job),
    });
    handlers = {
      greet: async ({ name }) => void seen.push(name),
      tick: async () => void seen.push('tick'),
    };
  });

  it('runs a job once', async () => {
    await queue.enqueue('greet', { name: 'Asha' });
    expect(await queue.runDue(handlers)).toBe(1);
    expect(await queue.runDue(handlers)).toBe(0);
    expect(seen).toEqual(['Asha']);
  });

  it('holds a delayed job until it is due', async () => {
    await queue.enqueue('greet', { name: 'later' }, { runAt: new Date(time + 1000) });
    await queue.runDue(handlers);
    expect(seen).toEqual([]);
    time += 1000;
    await queue.runDue(handlers);
    expect(seen).toEqual(['later']);
  });

  it('treats the same job id as one job, and can cancel it', async () => {
    await queue.enqueue('greet', { name: 'a' }, { jobId: 'x' });
    await queue.enqueue('greet', { name: 'b' }, { jobId: 'x' });
    await queue.runDue(handlers);
    expect(seen).toEqual(['a']);
    await queue.enqueue('greet', { name: 'c' }, { jobId: 'y' });
    await queue.cancel('y');
    await queue.runDue(handlers);
    expect(seen).toEqual(['a']);
  });

  it('retries with growing delays, then gives up', async () => {
    handlers.greet = async () => {
      throw new Error('no');
    };
    await queue.enqueue('greet', { name: 'x' }, { attempts: 3 });
    for (const wait of [0, 1000, 2000, 60_000]) {
      time += wait;
      await queue.runDue(handlers);
    }
    expect(errors.map(({ attempt, final }) => [attempt, final])).toEqual([
      [1, false],
      [2, false],
      [3, true],
    ]);
    expect(queue.pending()).toEqual([]);
  });

  it('repeats scheduled jobs', async () => {
    await queue.every('tick', 5000, null);
    for (let i = 0; i < 3; i += 1) {
      time += 5000;
      await queue.runDue(handlers);
    }
    expect(seen).toEqual(['tick', 'tick', 'tick']);
  });

  it('rejects job ids that Redis would misread', async () => {
    await expect(queue.enqueue('greet', { name: 'x' }, { jobId: 'a:b' })).rejects.toThrow(
      'Invalid',
    );
  });
});
