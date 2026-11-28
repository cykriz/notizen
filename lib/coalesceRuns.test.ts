import { describe, expect, test } from 'bun:test';
import { coalesceRuns } from './coalesceRuns';

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

function harness() {
  let active = 0;
  let maxActive = 0;
  let starts = 0;
  const events: string[] = [];
  const runner = coalesceRuns(async () => {
    starts++;
    const id = starts;
    events.push(`start${String(id)}`);
    active++;
    maxActive = Math.max(maxActive, active);
    await tick();
    active--;
    return id;
  });
  return { runner, events, stats: () => ({ maxActive, starts }) };
}

describe('coalesceRuns', () => {
  test('never runs twice in parallel and coalesces a burst into two runs', async () => {
    const h = harness();
    const results = await Promise.all([1, 2, 3, 4, 5].map(() => h.runner.run()));

    expect(h.stats()).toEqual({ maxActive: 1, starts: 2 });
    expect(results).toEqual([1, 2, 2, 2, 2]);
  });

  test('a caller during a run awaits a run that started after its call', async () => {
    const h = harness();
    const first = h.runner.run();
    h.events.push('call');
    const second = h.runner.run();
    await Promise.all([first, second]);

    expect(h.events).toEqual(['start1', 'call', 'start2']);
    expect(await second).toBe(2);
  });

  test('a caller re-running right after its await joins the queued follow-up', async () => {
    const h = harness();
    const first = h.runner.run();
    const resumed = first.then(() => h.runner.run());
    const queued = h.runner.run();
    await Promise.all([resumed, queued]);

    expect(h.stats()).toEqual({ maxActive: 1, starts: 2 });
  });

  test('a rejected run does not wedge the runner', async () => {
    let calls = 0;
    const runner = coalesceRuns(async () => {
      calls++;
      await tick();
      if (calls === 1) {
        throw new Error('first run fails');
      }

      return calls;
    });
    const failed = runner.run().catch(() => -1);
    const followUp = runner.run();

    expect(await failed).toBe(-1);
    expect(await followUp).toBe(2);
    expect(await runner.run()).toBe(3);
  });

  test('markDirty queues a follow-up only while a run is in progress', async () => {
    const h = harness();
    h.runner.markDirty();
    expect(h.stats().starts).toBe(0);

    const first = h.runner.run();
    h.runner.markDirty();
    await first;
    await tick();
    await tick();

    expect(h.stats().starts).toBe(2);
  });
});
