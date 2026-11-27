/**
 * Where the current plan mode round begins, and what happened inside it. Built on the line-level readers
 * in `plan-review-transcript.ts`; the decision it feeds lives in `plan-review-gate.ts`.
 */
import { type RoundRuns, parseSearchPrompt } from './plan-review-plan';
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
  };

  for (let i = 0; i < lines.length; i++) {
    for (const part of agentStarts(lines[i])) {
      const isReviewer = part.input?.subagent_type === REVIEWER_AGENT;
      const searchTier = isReviewer ? null : parseSearchPrompt(part.input?.prompt);

      state.everReviewed ||= isReviewer;

      if (i <= anchorIndex) {
        continue;
      }

      if (isReviewer) {
        state.lastReviewIndex = i;
      } else if (searchTier !== null) {
        state.lastSearchIndex = i;
        state.lastSearchTier = searchTier;
      }
    }
  }

  return state;
}
