/**
 * The gate's filesystem reads of the plan file, kept apart so `decide` in `plan-review-gate.ts` stays pure.
 */
import { readFileSync, statSync } from 'node:fs';

/**
 * An empty or missing plan is nothing a review could apply to (research session). Otherwise what counts
 * is whether the plan was written during the current round — measured against the round start, not
 * against the reviewer's start (see `everReviewed` in `roundReviewState`).
 */
export function planNeedsReview(
  planFilePath: string,
  everReviewed: boolean,
  roundStartTs: string | null,
): boolean {
  const stats = statSync(planFilePath, { throwIfNoEntry: false });

  if (stats === undefined || !stats.isFile() || stats.size === 0) {
    return false;
  }

  if (!everReviewed) {
    return true;
  }

  // No or unparseable round start: `NaN` would make every comparison `false` and silently disable the
  // gate, so review instead of waving the plan through.
  const roundStart = roundStartTs === null ? Number.NaN : Date.parse(roundStartTs);

  if (Number.isNaN(roundStart)) {
    return true;
  }

  return stats.mtimeMs > roundStart;
}

export function readPlanText(planFilePath: string): string | null {
  try {
    return readFileSync(planFilePath, 'utf8');
  } catch {
    return null;
  }
}
