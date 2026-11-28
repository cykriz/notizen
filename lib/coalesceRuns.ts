export interface CoalescedRunner<T> {
  /** Starts a run, or joins the ONE follow-up queued behind the run in progress. */
  run: () => Promise<T>;
  /** Something changed under a run in progress: queue a follow-up. No-op when idle. */
  markDirty: () => void;
}

/**
 * At most one run at a time; every call made during a run shares ONE follow-up
 * run that starts after the current one ends. So each caller awaits a run that
 * started after its call — joining the run in progress would hand a caller that
 * just wrote to the server a result fetched before that write — and a burst of
 * calls costs at most two runs. A rejected run does not block later ones.
 */
export function coalesceRuns<T>(fn: () => Promise<T>): CoalescedRunner<T> {
  let running: Promise<T> | null = null;
  let next: Promise<T> | null = null;

  const start = (): Promise<T> => {
    const current = fn().finally(() => {
      if (running === current) {
        running = null;
      }
    });
    running = current;
    return current;
  };

  const queueFollowUp = (active: Promise<T>): Promise<T> => {
    next ??= active
      .catch(() => undefined)
      .then(() => {
        next = null;
        return start();
      });
    return next;
  };

  return {
    // A queued follow-up wins even when `running` already reads null: `.finally`
    // clears it before the run settles, so a caller resuming from its own await
    // would otherwise start a second run beside the follow-up.
    run: () => next ?? (running === null ? start() : queueFollowUp(running)),
    markDirty: () => {
      if (running !== null) {
        // Nobody awaits a dirty-mark; the follow-up's own failure is its caller's concern.
        queueFollowUp(running).catch(() => undefined);
      }
    },
  };
}
