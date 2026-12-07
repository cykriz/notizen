/**
 * Renders the gate's deny reason: the protocol from `plan-review-protocol.md` with the plan path, the
 * missing steps and the search prompt filled in. The decision itself lives in `plan-review-gate.ts`.
 */
import { FALLBACK_PREFIX, type MissingStep } from './plan-review-plan';

const PLAN_PATH_PLACEHOLDER = '{{PLAN_PATH}}';
const STATUS_PLACEHOLDER = '{{STATUS}}';
const FALLBACK_PLACEHOLDER = '{{ALT_FALLBACK_PREFIX}}';
const ALT_PROMPT_PLACEHOLDER = '{{ALT_PROMPT}}';
const NO_ALT_PROMPT =
  '(not rendered: the plan has no `## Problem` section yet — add it, then call ExitPlanMode again)';

export interface DenyDecision {
  kind: 'deny';
  planFilePath: string;
  missing: MissingStep[];
  /** `null` while the plan has no `## Problem` section to render the prompt from. */
  altPrompt: string | null;
}

/**
 * Never `allow` — the "all good" path is no output (or a bare `systemMessage`, see `plan-review-gate.ts`),
 * so the user's approval dialog stays.
 */
export function denyPayload(protocol: string, decision: DenyDecision): string {
  const reason = protocol
    .replaceAll(PLAN_PATH_PLACEHOLDER, decision.planFilePath)
    .replaceAll(STATUS_PLACEHOLDER, decision.missing.join(', '))
    .replaceAll(FALLBACK_PLACEHOLDER, FALLBACK_PREFIX)
    .replaceAll(ALT_PROMPT_PLACEHOLDER, decision.altPrompt ?? NO_ALT_PROMPT);

  return JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: reason,
    },
    suppressOutput: true,
  });
}
