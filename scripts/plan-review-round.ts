/**
 * Where the current plan mode round begins, and what happened inside it. Built on the line-level readers
 * in `plan-review-transcript.ts`; the decision it feeds lives in `plan-review-gate.ts`.
 */
import {
  type MissingStep,
  type RoundRuns,
  type SearchFrame,
  missingSteps,
  parseSearchPrompt,
  problemSection,
} from './plan-review-plan';
import { withoutSection } from './plan-review-sections';
import {
  type ContentPart,
  type TranscriptLine,
  contentParts,
  isUserTurn,
} from './plan-review-transcript';

const REVIEWER_AGENT = 'plan-reviewer';
const AGENT_TOOL = 'Agent';
const EXIT_PLAN_MODE = 'ExitPlanMode';

function lastUserTurnIndex(lines: TranscriptLine[]): number {
  for (let i = lines.length - 1; i >= 0; i--) {
    if (isUserTurn(lines[i])) {
      return i;
    }
  }

  return -1;
}

/**
 * Anchored on the `tool_result`, not the `tool_use`: a result cannot exist yet while the hook runs, so the
 * current call cannot become its own anchor (that would be an endless loop).
 */
function lastCompletedExitPlanModeIndex(lines: TranscriptLine[]): number {
  const exitPlanModeIds = new Set<string>();
  let index = -1;

  for (let i = 0; i < lines.length; i++) {
    for (const part of contentParts(lines[i])) {
      const { id, tool_use_id: toolUseId } = part;

      if (part.type === 'tool_use' && part.name === EXIT_PLAN_MODE && id !== undefined) {
        exitPlanModeIds.add(id);
      }

      if (part.type === 'tool_result' && toolUseId !== undefined && exitPlanModeIds.has(toolUseId)) {
        index = i;
      }
    }
  }

  return index;
}

/** Start of the current round. One review from here on is enough — else every patch would re-gate. */
export function findAnchorIndex(lines: TranscriptLine[]): number {
  return Math.max(lastUserTurnIndex(lines), lastCompletedExitPlanModeIndex(lines));
}

/** The tool name matters: any other tool carrying a `subagent_type` must not pass as a review. */
function agentStarts(line: TranscriptLine): ContentPart[] {
  return contentParts(line).filter((part) => part.type === 'tool_use' && part.name === AGENT_TOOL);
}

export interface RoundReviewState extends RoundRuns {
  /** A reviewer run anywhere in the session. */
  everReviewed: boolean;
  /** Start of the current round; the plan file's mtime is compared against it. */
  roundStartTs: string | null;
  /** The latest search from an earlier round, with its line index; see `carryOverSearch`. */
  priorSearch: (SearchFrame & { index: number }) | null;
  /** The latest reviewer start from an earlier round — proof that the prior search was used. */
  priorReviewIndex: number;
}

/**
 * The facts the gate needs about subagent runs, in one pass. The reviewer is recognised by its
 * `subagent_type`; the alternatives search by the frame of the prompt the gate rendered, whatever agent
 * type carried it — so the `general-purpose` fallback counts before the new agent type resolves.
 *
 * `everReviewed` is a boolean rather than a timestamp on purpose: that timestamp would be the reviewer's
 * *start*, and findings get folded in afterwards, so "plan newer than the review" is the normal state
 * after any review that found something.
 */
export function roundReviewState(lines: TranscriptLine[]): RoundReviewState {
  const anchorIndex = findAnchorIndex(lines);
  const state: RoundReviewState = {
    lastSearchIndex: -1,
    lastSearchTier: null,
    lastReviewIndex: -1,
    everReviewed: false,
    roundStartTs: anchorIndex < 0 ? null : lines[anchorIndex].timestamp ?? null,
    priorSearch: null,
    priorReviewIndex: -1,
  };

  for (let i = 0; i < lines.length; i++) {
    for (const part of agentStarts(lines[i])) {
      const isReviewer = part.input?.subagent_type === REVIEWER_AGENT;
      const search = isReviewer ? null : parseSearchPrompt(part.input?.prompt);

      state.everReviewed ||= isReviewer;

      if (i <= anchorIndex) {
        state.priorSearch = search === null ? state.priorSearch : { ...search, index: i };
        state.priorReviewIndex = isReviewer ? i : state.priorReviewIndex;
        continue;
      }

      if (isReviewer) {
        state.lastReviewIndex = i;
      } else if (search !== null) {
        state.lastSearchIndex = i;
        state.lastSearchTier = search.tier;
      }
    }
  }

  return state;
}

/**
 * The search sees nothing but `## Problem`, so an earlier round's search still answers it while that
 * section is unchanged — re-running it would only repeat the same blind input. Only a search a reviewer
 * followed counts: a failed or `PROBLEM-INSUFFICIENT` run is never proven used. The reviewer itself is
 * not carried over: it reads the whole plan, which this round may have changed.
 */
export function carryOverSearch(state: RoundReviewState, problem: string | null): RoundRuns {
  const prior = state.priorSearch;

  if (state.lastSearchIndex >= 0 || prior?.problem !== problem) {
    return state;
  }

  if (state.priorReviewIndex < prior.index) {
    return state;
  }

  return { ...state, lastSearchIndex: prior.index, lastSearchTier: prior.tier };
}

/** The gate's rule for "this round is reviewed": every step since the anchor, or carried over. */
export function missingFor(state: RoundReviewState, planText: string): MissingStep[] {
  return missingSteps(carryOverSearch(state, problemSection(planText)), planText);
}

const CONTEXT_HEADING = '## Context';

/**
 * Whether an earlier `ExitPlanMode` call already carried this plan, reviewed, with only `## Context`
 * differing. The text is the copy the harness logs with each call (the model sends `{}`), and "reviewed"
 * is `missingFor` replayed on the transcript up to that call — so a call that passed only through
 * this carry-over does not count itself, but the reviewed call it matched still does.
 */
export function reviewedBefore(lines: TranscriptLine[], planFilePath: string, planText: string): boolean {
  const scope = withoutSection(planText, CONTEXT_HEADING);

  return lines.some((line, i) =>
    contentParts(line).some((part) => {
      const plan = part.input?.plan;

      if (part.type !== 'tool_use' || part.name !== EXIT_PLAN_MODE || plan === undefined) {
        return false;
      }

      if (part.input?.planFilePath !== planFilePath || withoutSection(plan, CONTEXT_HEADING) !== scope) {
        return false;
      }

      return missingFor(roundReviewState(lines.slice(0, i)), plan).length === 0;
    }));
}
