/**
 * Review round cap — rule (c) of the gate: at most two `plan-reviewer` runs per searched problem.
 *
 * A blind reviewer finds new medium/low points on every run, so "review again after every change" never
 * terminates (measured in a sibling repo: 12 runs of ~100k tokens for one plan). The latest run after the
 * search therefore keeps counting after later plan changes, across rounds — except:
 *
 * - it is the **first** run and reported a `high` finding → a second run is required (`Round: 2`, the
 *   reviewer then reports `high` only);
 * - it answered `blocked` → denied until the user decided after its result: a typed turn or an
 *   `AskUserQuestion` answer (a `tool_result`, which `isUserTurn` rightly does not count as a turn);
 * - it still runs in the background → denied until its result is in.
 *
 * A new search (changed `## Problem`) resets the count: the runs are counted after the search's index.
 * After two runs, the second run's `high` findings reach the user as the gate's `systemMessage`
 * (`reviewNotice`) instead of a third run.
 *
 * Known limits: the verdict and severities are read from the reviewer's free text (tolerant of bullet and
 * bold prefixes) — a reviewer that drifts from its output format reads as "no high". And a run without
 * any `high` keeps counting however much the plan changes afterwards; that is the trade the cap makes.
 */
import { type TranscriptLine, contentParts } from './plan-review-transcript';

export const REVIEW_STEP = {
  PLAN_REVIEW: 'plan-review',
  ROUND_2: 'plan-review-round-2',
  BLOCKED: 'plan-review-blocked',
  PENDING: 'plan-review-pending',
} as const;
export type ReviewStep = (typeof REVIEW_STEP)[keyof typeof REVIEW_STEP];

/** One `plan-reviewer` start, with what its result said. */
export interface ReviewRun {
  index: number;
  /** `null` while no result is readable — a legacy line without id, or a failed run without a VERDICT. */
  verdict: string | null;
  /** Started in the background and its notification has not arrived yet. */
  pending: boolean;
  /** Line index of the result; `-1` when there is none. */
  resultIndex: number;
  /** The `F<n> | high | …` rows, verbatim. */
  highs: string[];
}

const ASYNC_LAUNCH = 'Async agent launched';
const NOTIFICATION_ORIGIN = 'task-notification';
const VERDICT_LINE = /^[\s>*_-]*VERDICT:[\s*]*(approve|revise|blocked|failed)\b/im;
const HIGH_ROW = /^[\s>*_-]*\**F\d+\**\s*\|\s*\**high\**\s*\|/i;
const TOOL_USE_ID = /<tool-use-id>([^<]+)<\/tool-use-id>/;
const RESULT_BODY = /<result>([\s\S]*?)<\/result>/;
const MAX_REVIEW_RUNS = 2;
const ASK_USER = 'AskUserQuestion';

function textOf(content: unknown): string {
  if (typeof content === 'string') {
    return content;
  }

  if (!Array.isArray(content)) {
    return '';
  }

  return content
    .map((part: unknown) => (typeof part === 'object' && part !== null && 'text' in part ? String(part.text) : ''))
    .join('\n');
}

interface Result {
  text: string;
  index: number;
}

/**
 * Result text per `tool_use` id: the `tool_result` of a foreground run, replaced by the
 * `<task-notification>` of a background run — whose `tool_result` is only the launch receipt.
 */
export function resultTexts(lines: TranscriptLine[]): Map<string, Result> {
  const results = new Map<string, Result>();

  lines.forEach((line, index) => {
    for (const part of contentParts(line)) {
      if (part.type === 'tool_result' && part.tool_use_id !== undefined) {
        results.set(part.tool_use_id, { text: textOf(part.content), index });
      }
    }

    if (line.origin?.kind !== NOTIFICATION_ORIGIN) {
      return;
    }

    const text = textOf(line.message?.content);
    const id = TOOL_USE_ID.exec(text)?.[1];

    if (id !== undefined) {
      results.set(id, { text: RESULT_BODY.exec(text)?.[1] ?? text, index });
    }
  });

  return results;
}

export function reviewRun(index: number, toolUseId: string | undefined, results: Map<string, Result>): ReviewRun {
  const result = toolUseId === undefined ? undefined : results.get(toolUseId);
  const text = result?.text ?? '';

  return {
    index,
    verdict: VERDICT_LINE.exec(text)?.[1]?.toLowerCase() ?? null,
    pending: text.startsWith(ASYNC_LAUNCH),
    resultIndex: result?.index ?? -1,
    highs: text.split('\n').filter((row) => HIGH_ROW.test(row)).map((row) => row.trim()),
  };
}

/** Line index of the last answered `AskUserQuestion`; `-1` when there is none. */
export function lastAnswerIndex(lines: TranscriptLine[]): number {
  const questionIds = new Set<string>();
  let index = -1;

  lines.forEach((line, i) => {
    for (const part of contentParts(line)) {
      if (part.type === 'tool_use' && part.name === ASK_USER && part.id !== undefined) {
        questionIds.add(part.id);
      }

      if (part.type === 'tool_result' && part.tool_use_id !== undefined && questionIds.has(part.tool_use_id)) {
        index = i;
      }
    }
  });

  return index;
}

function runsAfter(runs: ReviewRun[], searchIndex: number): ReviewRun[] {
  return runs.filter((run) => run.index > searchIndex);
}

/** The review steps still missing for the search at `searchIndex`; empty = rule (c) holds. */
export function reviewSteps(runs: ReviewRun[], searchIndex: number, lastDecisionIndex: number): ReviewStep[] {
  const after = runsAfter(runs, searchIndex);
  const latest = after.at(-1);

  if (latest === undefined) {
    return [REVIEW_STEP.PLAN_REVIEW];
  }

  if (latest.pending) {
    return [REVIEW_STEP.PENDING];
  }

  if (latest.verdict === 'blocked' && lastDecisionIndex < latest.resultIndex) {
    return [REVIEW_STEP.BLOCKED];
  }

  return after.length < MAX_REVIEW_RUNS && latest.highs.length > 0 ? [REVIEW_STEP.ROUND_2] : [];
}

/** What the user must see at approval: the capped run's `high` findings, never re-reviewed. */
export function reviewNotice(runs: ReviewRun[], searchIndex: number): string | null {
  const after = runsAfter(runs, searchIndex);
  const latest = after.at(-1);

  if (after.length < MAX_REVIEW_RUNS || latest === undefined || latest.highs.length === 0) {
    return null;
  }

  return [`Plan review capped after ${String(after.length)} runs — open high findings:`, ...latest.highs].join('\n');
}
