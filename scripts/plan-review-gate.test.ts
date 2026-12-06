import { afterAll, describe, expect, test } from 'bun:test';

import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { denyPayload } from './plan-review-deny';
import { planNeedsReview } from './plan-review-file';
import { decide } from './plan-review-gate';
import {
  FALLBACK_PREFIX,
  MISSING_STEP,
  type RoundRuns,
  SEARCH_TIER,
  type SearchTier,
  hasVerdict,
  missingSteps,
  parseSearchPrompt,
  planTier,
  renderAltPrompt,
} from './plan-review-plan';
import { type RoundReviewState, findAnchorIndex, roundReviewState } from './plan-review-round';
import { extractSection, withoutSection } from './plan-review-sections';
import {
  type TranscriptLine,
  findPlanFilePath,
  isUserTurn,
  parseTranscript,
} from './plan-review-transcript';

const PLAN = '/Users/x/.claude/plans/my-plan.md';

/** Stubs for `decide`: "the plan needs a review" / "it doesn't". */
const NEEDS_REVIEW = () => true;
const NEEDS_NONE = () => false;

const PROBLEM = 'Notes can drift from their index.\n\n- G1: the index cannot silently diverge from the notes.';
const BIG_FILES = '## Files\n- `lib/a.ts` (new)\n- `lib/b.ts`';
const VERDICT = '## Alternatives\nBest found: none beyond the direct approach.\nVerdict: keep — prototype typechecks';

function planText(...sections: string[]): string {
  return ['# Plan', `## Problem\n${PROBLEM}`, ...sections].join('\n\n');
}

/** A plan with every section the gate reads, demanding a `full` search. */
const COMPLETE_PLAN = planText(BIG_FILES, VERDICT);
const readComplete = () => COMPLETE_PLAN;

function reviewedThisRound(state: RoundReviewState): boolean {
  return state.lastReviewIndex >= 0;
}

/**
 * Plan mode reminder as the transcript stores it. `planExists` is `false` here even though the plan
 * exists: the field is a snapshot from when the reminder was written and is wrong in both directions —
 * the gate must not rely on it.
 */
function planMode(planFilePath = PLAN): string {
  return JSON.stringify({
    type: 'attachment',
    attachment: { type: 'plan_mode', planFilePath, planExists: false, isSubAgent: false },
  });
}

function userTurn(text = 'build me this', origin?: unknown): string {
  return JSON.stringify({ type: 'user', origin, message: { content: [{ type: 'text', text }] } });
}

function agentCall(subagentType: string, timestamp?: string): string {
  return JSON.stringify({
    type: 'assistant',
    timestamp,
    message: {
      content: [{ type: 'tool_use', name: 'Agent', input: { subagent_type: subagentType } }],
    },
  });
}

/** The alternatives search as the protocol starts it: the gate-rendered prompt, any agent type. */
function searchCall(
  tier: SearchTier = SEARCH_TIER.FULL,
  subagentType = 'plan-alternatives',
  prefix = '',
  problem = PROBLEM,
): string {
  const prompt = `${prefix}${renderAltPrompt(problem, tier)}`;

  return JSON.stringify({
    type: 'assistant',
    message: {
      content: [{ type: 'tool_use', name: 'Agent', input: { subagent_type: subagentType, prompt } }],
    },
  });
}

/** `input` as the harness logs it: `plan` + `planFilePath`, filled in after the model's empty call. */
function exitPlanModeCall(id: string, input?: { plan?: string; planFilePath?: string }): string {
  return JSON.stringify({
    type: 'assistant',
    message: { content: [{ type: 'tool_use', name: 'ExitPlanMode', id, input }] },
  });
}

function toolResult(toolUseId: string, content = 'ok'): string {
  return JSON.stringify({
    type: 'user',
    message: { content: [{ type: 'tool_result', tool_use_id: toolUseId, content }] },
  });
}

/** System reminder injected by the harness: `type: "user"`, but not written by the user. */
function metaReminder(): string {
  return JSON.stringify({
    type: 'user',
    isMeta: true,
    message: { content: [{ type: 'text', text: '<system-reminder>…</system-reminder>' }] },
  });
}

/** Written when a background subagent finishes: `type: "user"` with a non-human origin. */
function taskNotification(): string {
  return JSON.stringify({
    type: 'user',
    origin: { kind: 'task-notification' },
    message: { content: [{ type: 'text', text: '<task-notification>…</task-notification>' }] },
  });
}

/** Replays earlier messages without a timestamp — must not be read as part of the conversation. */
function requestBlob(...parts: unknown[]): string {
  return JSON.stringify({ type: 'api-request-blob', message: { content: parts } });
}

function transcript(...lines: string[]): TranscriptLine[] {
  return parseTranscript(lines.join('\n'));
}

describe('parseTranscript', () => {
  test('skips empty and broken lines without throwing', () => {
    const lines = parseTranscript(['', '{broken', '   ', userTurn(), '{"unexpected":true}'].join('\n'));

    expect(lines).toHaveLength(2);
  });

  test('tolerates a truncated last line', () => {
    const lines = parseTranscript(`${userTurn()}\n${planMode().slice(0, 30)}`);

    expect(lines).toHaveLength(1);
  });

  test('a null field does not drop the line', () => {
    const raw = JSON.stringify({
      type: null,
      timestamp: null,
      attachment: null,
      isMeta: null,
      origin: null,
      message: { content: [{ type: 'tool_use', name: 'Agent', input: { subagent_type: 'plan-reviewer' } }] },
    });
    const lines = parseTranscript(raw);

    expect(lines).toHaveLength(1);
    expect(roundReviewState(lines).everReviewed).toBe(true);
  });

  test('a non-object content part does not drop the line', () => {
    const raw = JSON.stringify({
      type: 'assistant',
      message: {
        content: ['text', 42, null, { type: 'tool_use', name: 'Agent', input: { subagent_type: 'plan-reviewer' } }],
      },
    });

    expect(roundReviewState(parseTranscript(raw)).everReviewed).toBe(true);
  });

  test('tolerates message.content being a string instead of an array', () => {
    const lines = parseTranscript(JSON.stringify({ type: 'user', message: { content: 'text' } }));

    expect(lines).toHaveLength(1);
    expect(isUserTurn(lines[0])).toBe(true);
  });
});

describe('findPlanFilePath', () => {
  test('takes the last plan_mode entry', () => {
    const lines = transcript(planMode('/first.md'), userTurn(), planMode('/second.md'));

    expect(findPlanFilePath(lines)).toBe('/second.md');
  });

  test('returns null without a plan_mode entry', () => {
    expect(findPlanFilePath(transcript(userTurn()))).toBeNull();
  });
});

describe('isUserTurn', () => {
  test('recognises a real user turn (no origin, as in older transcripts)', () => {
    expect(isUserTurn(transcript(userTurn())[0])).toBe(true);
  });

  test('does not count a tool_result line as a user turn', () => {
    expect(isUserTurn(transcript(toolResult('toolu_1'))[0])).toBe(false);
  });

  test('does not count a task notification as a user turn', () => {
    expect(isUserTurn(transcript(taskNotification())[0])).toBe(false);
  });

  test('does not count an isMeta line as a user turn', () => {
    expect(isUserTurn(transcript(metaReminder())[0])).toBe(false);
  });

  test('counts a line with a human origin as a user turn', () => {
    expect(isUserTurn(transcript(userTurn('go', { kind: 'human' }))[0])).toBe(true);
  });

  test('an invalid origin kind does not drop the user turn', () => {
    expect(isUserTurn(transcript(userTurn('go', { kind: 42 }))[0])).toBe(true);
  });
});

describe('harness-written lines', () => {
  test('a background reviewer stays in its round despite reminder and task notification', () => {
    const body = [
      userTurn(),
      searchCall(),
      agentCall('plan-reviewer'),
      metaReminder(),
      taskNotification(),
    ];
    const lines = transcript(...body);

    expect(findAnchorIndex(lines)).toBe(0);
    expect(reviewedThisRound(roundReviewState(lines))).toBe(true);
    expect(decide({}, transcript(planMode(), ...body), NEEDS_REVIEW, readComplete).kind).toBe('skip');
  });

  test('a replayed ExitPlanMode result in a request blob does not move the anchor', () => {
    const ts = '2026-11-12T10:00:00.000Z';
    const timedResult = JSON.stringify({
      type: 'user',
      timestamp: ts,
      message: { content: [{ type: 'tool_result', tool_use_id: 'toolu_exit', content: 'rejected' }] },
    });
    const lines = transcript(
      userTurn(),
      exitPlanModeCall('toolu_exit'),
      timedResult,
      agentCall('plan-reviewer'),
      requestBlob({ type: 'tool_result', tool_use_id: 'toolu_exit', content: 'rejected' }),
    );

    expect(findAnchorIndex(lines)).toBe(2);
    expect(reviewedThisRound(roundReviewState(lines))).toBe(true);
    expect(roundReviewState(lines).roundStartTs).toBe(ts);
  });

  test('a reviewer start replayed in a request blob does not count', () => {
    const lines = transcript(
      userTurn(),
      requestBlob({ type: 'tool_use', name: 'Agent', input: { subagent_type: 'plan-reviewer' } }),
    );

    expect(roundReviewState(lines).everReviewed).toBe(false);
  });
});

describe('findAnchorIndex', () => {
  test('points at the last real user turn', () => {
    const lines = transcript(userTurn(), agentCall('Explore'), toolResult('toolu_9'));

    expect(findAnchorIndex(lines)).toBe(0);
  });

  test('moves past the tool_result of an ExitPlanMode attempt', () => {
    const lines = transcript(
      userTurn(),
      exitPlanModeCall('toolu_exit'),
      toolResult('toolu_exit', 'rejected'),
    );

    expect(findAnchorIndex(lines)).toBe(2);
  });

  test('ignores tool_results of other tools', () => {
    const lines = transcript(userTurn(), exitPlanModeCall('toolu_exit'), toolResult('toolu_read'));

    expect(findAnchorIndex(lines)).toBe(0);
  });

  test('the current ExitPlanMode call does not become its own anchor', () => {
    const lines = transcript(userTurn(), agentCall('plan-reviewer'), exitPlanModeCall('toolu_exit'));

    expect(findAnchorIndex(lines)).toBe(0);
    expect(reviewedThisRound(roundReviewState(lines))).toBe(true);
  });

  test('returns -1 for a transcript without an anchor', () => {
    expect(findAnchorIndex(transcript(agentCall('Explore')))).toBe(-1);
  });
});

describe('roundReviewState', () => {
  test('a reviewer start after the anchor counts for this round', () => {
    const state = roundReviewState(transcript(userTurn(), agentCall('plan-reviewer')));

    expect(reviewedThisRound(state)).toBe(true);
    expect(state.everReviewed).toBe(true);
  });

  test('a reviewer start before the anchor counts only as everReviewed', () => {
    const state = roundReviewState(transcript(agentCall('plan-reviewer'), userTurn()));

    expect(reviewedThisRound(state)).toBe(false);
    expect(state.everReviewed).toBe(true);
  });

  test('does not mistake other subagents for the reviewer', () => {
    const state = roundReviewState(transcript(userTurn(), agentCall('Explore'), agentCall('Plan')));

    expect(reviewedThisRound(state)).toBe(false);
    expect(state.everReviewed).toBe(false);
  });

  test('a tool_use with the reviewer subagent_type but another tool name does not count', () => {
    const raw = JSON.stringify({
      type: 'assistant',
      message: { content: [{ type: 'tool_use', name: 'Task', input: { subagent_type: 'plan-reviewer' } }] },
    });

    expect(roundReviewState(parseTranscript(raw)).everReviewed).toBe(false);
  });

  test('reports the anchor line timestamp as the round start', () => {
    const lines = transcript(
      JSON.stringify({
        type: 'user',
        timestamp: '2026-08-03T14:36:00.000Z',
        message: { content: [{ type: 'text', text: 'go' }] },
      }),
      agentCall('Explore'),
    );

    expect(roundReviewState(lines).roundStartTs).toBe('2026-08-03T14:36:00.000Z');
  });

  test('round start is null without an anchor or without a timestamp', () => {
    expect(roundReviewState(transcript(agentCall('Explore'))).roundStartTs).toBeNull();
    expect(roundReviewState(transcript(userTurn())).roundStartTs).toBeNull();
  });
});

describe('planNeedsReview', () => {
  const dir = mkdtempSync(join(tmpdir(), 'plan-review-'));
  const plan = join(dir, 'plan.md');

  writeFileSync(plan, '# Plan\n');

  /** Pins the plan file's mtime to a fixed point in time. */
  function setMtime(iso: string): void {
    const seconds = Date.parse(iso) / 1000;

    utimesSync(plan, seconds, seconds);
  }

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test('never reviewed: review needed regardless of the round start', () => {
    setMtime('2026-08-01T10:00:00.000Z');

    expect(planNeedsReview(plan, false, '2026-08-03T10:00:00.000Z')).toBe(true);
  });

  test('plan written during this round: review needed', () => {
    setMtime('2026-08-03T14:40:00.000Z');

    expect(planNeedsReview(plan, true, '2026-08-03T14:36:00.000Z')).toBe(true);
  });

  test('plan older than the round start: no review needed', () => {
    setMtime('2026-08-01T10:00:00.000Z');

    expect(planNeedsReview(plan, true, '2026-08-03T14:36:00.000Z')).toBe(false);
  });

  test('patched right after its own review, but before this round: no review needed', () => {
    // The regression this signature exists for: the main agent folds findings in *after* the reviewer
    // starts, so comparing against the reviewer's start would deny here forever.
    setMtime('2026-08-01T10:03:00.000Z');

    expect(planNeedsReview(plan, true, '2026-08-03T14:36:00.000Z')).toBe(false);
  });

  test('a missing round start leads to a review, not a silent skip', () => {
    setMtime('2026-08-01T10:00:00.000Z');

    expect(planNeedsReview(plan, true, null)).toBe(true);
  });

  test('an unparseable round start leads to a review, not a silent skip', () => {
    setMtime('2026-08-01T10:00:00.000Z');

    expect(planNeedsReview(plan, true, 'not-a-date')).toBe(true);
  });

  test('missing file: no review needed', () => {
    expect(planNeedsReview(join(dir, 'does-not-exist.md'), false, null)).toBe(false);
  });

  test('empty file: no review needed', () => {
    const empty = join(dir, 'empty.md');

    writeFileSync(empty, '');

    expect(planNeedsReview(empty, false, null)).toBe(false);
  });

  test('a directory is not a plan', () => {
    expect(planNeedsReview(dir, false, null)).toBe(false);
  });
});

describe('decide', () => {
  /** Search, then reviewer — every protocol step of one round. */
  const FULL_ROUND = [searchCall(), agentCall('plan-reviewer')];

  test('new plan, never reviewed → deny with every step missing', () => {
    const decision = decide({}, transcript(planMode(), userTurn()), NEEDS_REVIEW, () => planText(BIG_FILES));

    expect(decision).toEqual({
      kind: 'deny',
      planFilePath: PLAN,
      missing: [MISSING_STEP.ALTERNATIVES_SEARCH, MISSING_STEP.PLAN_REVIEW, MISSING_STEP.VERDICT],
      altPrompt: renderAltPrompt(PROBLEM, SEARCH_TIER.FULL),
    });
  });

  test('does not rely on planExists from the attachment', () => {
    expect(decide({}, transcript(planMode(), userTurn()), NEEDS_REVIEW, readComplete).kind).toBe('deny');
  });

  test('every step ran this round, plan patched afterwards → skip (terminates)', () => {
    const lines = transcript(planMode(), userTurn(), ...FULL_ROUND);

    // The plan was touched after the review — still no second deny.
    expect(decide({}, lines, NEEDS_REVIEW, readComplete).kind).toBe('skip');
  });

  test('review without a search → deny', () => {
    const lines = transcript(planMode(), userTurn(), agentCall('plan-reviewer'));
    const decision = decide({}, lines, NEEDS_REVIEW, readComplete);

    expect(decision).toMatchObject({ kind: 'deny', missing: [MISSING_STEP.ALTERNATIVES_SEARCH] });
  });

  test('review before the search → deny, the review is stale', () => {
    const lines = transcript(planMode(), userTurn(), agentCall('plan-reviewer'), searchCall());

    expect(decide({}, lines, NEEDS_REVIEW, readComplete)).toMatchObject({
      kind: 'deny',
      missing: [MISSING_STEP.PLAN_REVIEW],
    });
  });

  test('a short search when the plan demands full → deny', () => {
    const lines = transcript(planMode(), userTurn(), searchCall(SEARCH_TIER.SHORT), agentCall('plan-reviewer'));

    expect(decide({}, lines, NEEDS_REVIEW, readComplete)).toMatchObject({
      kind: 'deny',
      missing: [MISSING_STEP.ALTERNATIVES_SEARCH],
    });
  });

  test('a search from an earlier round counts while ## Problem is unchanged; the reviewer does not', () => {
    const lines = transcript(planMode(), userTurn(), ...FULL_ROUND, userTurn('tweak the plan'));

    expect(decide({}, lines, NEEDS_REVIEW, readComplete)).toMatchObject({
      kind: 'deny',
      missing: [MISSING_STEP.PLAN_REVIEW],
    });
    expect(decide({}, [...lines, ...transcript(agentCall('plan-reviewer'))], NEEDS_REVIEW, readComplete).kind)
      .toBe('skip');
  });

  test('a changed ## Problem invalidates the earlier round\'s search', () => {
    const stale = searchCall(SEARCH_TIER.FULL, 'plan-alternatives', '', 'An older problem.');
    const lines = transcript(planMode(), userTurn(), stale, agentCall('plan-reviewer'), userTurn('again'));

    expect(decide({}, lines, NEEDS_REVIEW, readComplete)).toMatchObject({
      kind: 'deny',
      missing: [MISSING_STEP.ALTERNATIVES_SEARCH, MISSING_STEP.PLAN_REVIEW],
    });
  });

  test('an earlier search no reviewer followed is not carried over (failed or PROBLEM-INSUFFICIENT)', () => {
    const lines = transcript(planMode(), userTurn(), searchCall(), userTurn('again'));

    expect(decide({}, lines, NEEDS_REVIEW, readComplete)).toMatchObject({
      kind: 'deny',
      missing: [MISSING_STEP.ALTERNATIVES_SEARCH, MISSING_STEP.PLAN_REVIEW],
    });
  });

  test('a carried-over short search still fails a plan that now demands full', () => {
    const shortRound = [searchCall(SEARCH_TIER.SHORT), agentCall('plan-reviewer')];
    const lines = transcript(planMode(), userTurn(), ...shortRound, userTurn('again'));

    expect(decide({}, lines, NEEDS_REVIEW, readComplete)).toMatchObject({
      kind: 'deny',
      missing: [MISSING_STEP.ALTERNATIVES_SEARCH, MISSING_STEP.PLAN_REVIEW],
    });
  });

  test('no verdict recorded in the plan → deny', () => {
    const lines = transcript(planMode(), userTurn(), ...FULL_ROUND);

    expect(decide({}, lines, NEEDS_REVIEW, () => planText(BIG_FILES))).toMatchObject({
      kind: 'deny',
      missing: [MISSING_STEP.VERDICT],
    });
  });

  test('no problem section → deny with only that step and no rendered prompt', () => {
    const lines = transcript(planMode(), userTurn(), ...FULL_ROUND);

    expect(decide({}, lines, NEEDS_REVIEW, () => `# Plan\n\n${BIG_FILES}\n\n${VERDICT}`)).toEqual({
      kind: 'deny',
      planFilePath: PLAN,
      missing: [MISSING_STEP.PROBLEM_SECTION],
      altPrompt: null,
    });
  });

  test('an unreadable plan fails open instead of denying forever', () => {
    expect(decide({}, transcript(planMode(), userTurn()), NEEDS_REVIEW, () => null).kind).toBe('skip');
  });

  test('the general-purpose fallback carrying the rendered prompt counts as a search', () => {
    const fallback = searchCall(SEARCH_TIER.FULL, 'general-purpose', `${FALLBACK_PREFIX}\n\n`);
    const lines = transcript(planMode(), userTurn(), fallback, agentCall('plan-reviewer'));

    expect(decide({}, lines, NEEDS_REVIEW, readComplete).kind).toBe('skip');
  });

  test('a search prompt with added text does not count', () => {
    const hinted = searchCall(SEARCH_TIER.FULL, 'plan-alternatives', 'Hint: try a route wrapper.\n');
    const lines = transcript(planMode(), userTurn(), hinted, agentCall('plan-reviewer'));

    expect(decide({}, lines, NEEDS_REVIEW, readComplete).kind).toBe('deny');
  });

  test('re-entry, previous round plan reviewed there and untouched → skip', () => {
    const lines = transcript(planMode(), ...FULL_ROUND, userTurn());

    expect(decide({}, lines, NEEDS_NONE, readComplete).kind).toBe('skip');
  });

  test('re-entry, plan written during this round → deny', () => {
    const lines = transcript(planMode(), ...FULL_ROUND, userTurn());

    expect(decide({}, lines, NEEDS_REVIEW, readComplete).kind).toBe('deny');
  });

  test('no plan written (research) → skip', () => {
    expect(decide({}, transcript(planMode(), userTurn()), NEEDS_NONE, readComplete).kind).toBe('skip');
  });

  test('skip when called from inside a subagent', () => {
    const lines = transcript(planMode(), userTurn());

    expect(decide({ agent_id: 'sub_1' }, lines, NEEDS_REVIEW, readComplete).kind).toBe('skip');
  });

  test('skip without a plan_mode entry', () => {
    expect(decide({}, transcript(userTurn()), NEEDS_REVIEW, readComplete).kind).toBe('skip');
  });

  test('a rejection followed by a plan change runs the review again, not the unchanged search', () => {
    const lines = transcript(
      planMode(),
      userTurn(),
      ...FULL_ROUND,
      exitPlanModeCall('toolu_exit'),
      toolResult('toolu_exit', 'rejected'),
    );

    expect(decide({}, lines, NEEDS_REVIEW, readComplete)).toMatchObject({
      kind: 'deny',
      missing: [MISSING_STEP.PLAN_REVIEW],
    });
  });

  test('a rejection without a plan change needs no new run', () => {
    const lines = transcript(
      planMode(),
      userTurn(),
      ...FULL_ROUND,
      exitPlanModeCall('toolu_exit'),
      toolResult('toolu_exit', 'rejected'),
    );

    expect(decide({}, lines, NEEDS_NONE, readComplete).kind).toBe('skip');
  });
});

describe('decide with the real planNeedsReview', () => {
  const dir = mkdtempSync(join(tmpdir(), 'plan-review-decide-'));
  const plan = join(dir, 'plan.md');

  writeFileSync(plan, '# Plan\n');

  function setMtime(iso: string): void {
    const seconds = Date.parse(iso) / 1000;

    utimesSync(plan, seconds, seconds);
  }

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  /** Round 1 reviews and patches the plan, round 2 opens with a fresh user turn. */
  function reEntry(): TranscriptLine[] {
    return transcript(
      planMode(plan),
      searchCall(),
      agentCall('plan-reviewer', '2026-08-01T10:00:00.000Z'),
      JSON.stringify({
        type: 'user',
        timestamp: '2026-08-03T14:36:00.000Z',
        message: { content: [{ type: 'text', text: 'new question, unrelated topic' }] },
      }),
    );
  }

  test('re-entry with the previous round plan patched after its review → skip', () => {
    setMtime('2026-08-01T10:03:00.000Z');

    expect(decide({}, reEntry(), planNeedsReview, readComplete).kind).toBe('skip');
  });

  test('re-entry with a plan written in this round → deny', () => {
    setMtime('2026-08-03T14:40:00.000Z');

    expect(decide({}, reEntry(), planNeedsReview, readComplete)).toMatchObject({ kind: 'deny', planFilePath: plan });
  });
});

describe('denyPayload', () => {
  const DENY = {
    kind: 'deny',
    planFilePath: PLAN,
    missing: [MISSING_STEP.ALTERNATIVES_SEARCH, MISSING_STEP.VERDICT],
    altPrompt: 'RENDERED',
  } as const;

  test('substitutes every placeholder at every occurrence', () => {
    const payload = denyPayload(
      'first {{PLAN_PATH}}, then {{PLAN_PATH}}; {{STATUS}}; {{ALT_FALLBACK_PREFIX}}; {{ALT_PROMPT}}',
      { ...DENY, missing: [...DENY.missing] },
    );

    expect(payload).toContain(PLAN);
    expect(payload).toContain('alternatives-search, alternatives-verdict');
    expect(payload).toContain('RENDERED');
    expect(payload).not.toContain('{{');
  });

  test('without a problem section the prompt slot says so instead of staying empty', () => {
    const payload = denyPayload('{{ALT_PROMPT}}', { ...DENY, missing: [], altPrompt: null });

    expect(payload).toContain('not rendered');
  });

  test('never allows and suppresses the hook output', () => {
    const decision = { ...DENY, missing: [...DENY.missing] };
    const parsed: unknown = JSON.parse(denyPayload('text', decision));

    expect(parsed).toMatchObject({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny' },
      suppressOutput: true,
    });
    expect(denyPayload('text', decision)).not.toContain('"allow"');
  });
});

describe('extractSection', () => {
  test('returns the body up to the next level-2 heading, keeping subheadings', () => {
    const text = '# T\n## Problem\nA\n### Sub\nB\n## Files\nC';

    expect(extractSection(text, '## Problem')).toBe('A\n### Sub\nB');
  });

  test('ignores headings inside code fences', () => {
    const text = '## Problem\nA\n```\n## Files\n```\nB\n## Files\nC';

    expect(extractSection(text, '## Problem')).toBe('A\n```\n## Files\n```\nB');
  });

  test('a missing or empty section is null', () => {
    expect(extractSection('## Files\nC', '## Problem')).toBeNull();
    expect(extractSection('## Problem\n\n## Files\nC', '## Problem')).toBeNull();
  });
});

describe('planTier', () => {
  const pad = (n: number) => Array.from({ length: n }, (_, i) => `line ${String(i)}`).join('\n');
  const plan = (files: string, filler = 0) => planText(`## Files\n${files}`, pad(filler));

  test('docs only → short, even across several files', () => {
    expect(planTier(plan('- `README.md`\n- `docs/setup.md`'))).toBe(SEARCH_TIER.SHORT);
  });

  test('prompt files under .claude/ or scripts/ are behaviour, not docs', () => {
    expect(planTier(plan('- `README.md`\n- `.claude/agents/x.md`'))).toBe(SEARCH_TIER.FULL);
    expect(planTier(plan('- `README.md`\n- `scripts/protocol.md`'))).toBe(SEARCH_TIER.FULL);
  });

  test('renames only → short', () => {
    expect(planTier(plan('- `lib/a.ts` (rename)\n- `lib/b.ts` (rename)'))).toBe(SEARCH_TIER.SHORT);
  });

  test('one existing file in a plan of at most 40 lines → short, beyond that → full', () => {
    expect(planTier(plan('- `lib/a.ts`', 30))).toBe(SEARCH_TIER.SHORT);
    expect(planTier(plan('- `lib/a.ts`', 40))).toBe(SEARCH_TIER.FULL);
  });

  test('writing the verdict does not raise the tier', () => {
    const withVerdict = `${plan('- `lib/a.ts`', 30)}\n\n${VERDICT}\n${pad(10)}`;

    expect(planTier(withVerdict)).toBe(SEARCH_TIER.SHORT);
  });

  test('an absolute path into .claude/ is not a doc', () => {
    expect(planTier(plan('- `README.md`\n- `/Users/x/repo/.claude/agents/x.md`'))).toBe(SEARCH_TIER.FULL);
  });

  test('a new file, a plan over 60 lines or no file list → full', () => {
    expect(planTier(plan('- `README.md` (new)'))).toBe(SEARCH_TIER.FULL);
    expect(planTier(plan('- `README.md`', 60))).toBe(SEARCH_TIER.FULL);
    expect(planTier(planText())).toBe(SEARCH_TIER.FULL);
  });
});

describe('hasVerdict', () => {
  test('needs a known verdict inside the alternatives section', () => {
    expect(hasVerdict(planText(VERDICT))).toBe(true);
    expect(hasVerdict(planText('## Alternatives\nVerdict: maybe'))).toBe(false);
    expect(hasVerdict(planText('## Notes\nVerdict: keep'))).toBe(false);
  });
});

describe('parseSearchPrompt', () => {
  test('round-trips the rendered prompt and its tier', () => {
    expect(parseSearchPrompt(renderAltPrompt(PROBLEM, SEARCH_TIER.SHORT))).toEqual({
      tier: SEARCH_TIER.SHORT,
      problem: PROBLEM,
    });
    expect(parseSearchPrompt(renderAltPrompt(PROBLEM, SEARCH_TIER.FULL))?.tier).toBe(SEARCH_TIER.FULL);
  });

  test('rejects text before or after the frame, except the fallback prefix', () => {
    const rendered = renderAltPrompt(PROBLEM, SEARCH_TIER.FULL);

    expect(parseSearchPrompt(`${FALLBACK_PREFIX}\n${rendered}`)?.tier).toBe(SEARCH_TIER.FULL);
    expect(parseSearchPrompt(`Use a wrapper.\n${rendered}`)).toBeNull();
    expect(parseSearchPrompt(`${rendered}\nUse a wrapper.`)).toBeNull();
    expect(parseSearchPrompt(undefined)).toBeNull();
  });
});

describe('missingSteps', () => {
  const runs = (overrides: Partial<RoundRuns>): RoundRuns => ({
    lastSearchIndex: 1,
    lastSearchTier: SEARCH_TIER.FULL,
    lastReviewIndex: 2,
    ...overrides,
  });

  test('nothing missing once search, later review and verdict are in place', () => {
    expect(missingSteps(runs({}), COMPLETE_PLAN)).toEqual([]);
  });

  test('a raised tier after a short search asks for one more search', () => {
    expect(missingSteps(runs({ lastSearchTier: SEARCH_TIER.SHORT }), COMPLETE_PLAN)).toEqual([
      MISSING_STEP.ALTERNATIVES_SEARCH,
    ]);
  });
});

describe('decide carries an earlier review over Context-only edits', () => {
  const APPROACH = '## Approach\nIndex rebuilt on every write.';
  const reviewed = planText('## Context\nMeasured: 40 ms.', APPROACH, BIG_FILES, VERDICT);
  const read = (text: string) => () => text;

  /** Round 1 reviews `plan` and calls `ExitPlanMode` with it; round 2 opens with a new user turn. */
  function priorRound(plan: string | undefined, opts: { reviewer?: boolean; path?: string } = {}): string[] {
    return [
      planMode(),
      userTurn(),
      searchCall(),
      ...(opts.reviewer === false ? [] : [agentCall('plan-reviewer')]),
      exitPlanModeCall('toolu_exit1', { plan, planFilePath: opts.path ?? PLAN }),
      toolResult('toolu_exit1', 'User chose to stay in plan mode'),
      userTurn('add the measurements'),
    ];
  }

  test('only ## Context changed → skip', () => {
    const edited = reviewed.replace('40 ms', '38 ms, p95 61 ms');

    expect(decide({}, transcript(...priorRound(reviewed)), NEEDS_REVIEW, read(edited)).kind).toBe('skip');
  });

  test.each([
    ['## Approach changed', reviewed.replace('every write', 'every read')],
    ['## Files changed', reviewed.replace('`lib/b.ts`', '`lib/c.ts`')],
    ['a new section', `${reviewed}\n\n## Risks\nNone.`],
    ['text before the first heading', `Draft\n${reviewed}`],
  ])('%s → deny with plan-review', (_, edited) => {
    expect(decide({}, transcript(...priorRound(reviewed)), NEEDS_REVIEW, read(edited))).toMatchObject({
      kind: 'deny',
      missing: [MISSING_STEP.PLAN_REVIEW],
    });
  });

  test.each([
    ['the earlier call carries no plan', priorRound(undefined)],
    ['the earlier call is for another plan', priorRound(reviewed, { path: '/other/plan.md' })],
    ['the plan was never reviewed', priorRound(reviewed, { reviewer: false })],
  ])('negative control: %s → deny', (_, lines) => {
    expect(decide({}, transcript(...lines), NEEDS_REVIEW, read(reviewed)).kind).toBe('deny');
  });

  test('negative control: the earlier round missed its verdict → deny', () => {
    const unvoted = reviewed.replace(VERDICT, '## Alternatives\nnone');

    expect(decide({}, transcript(...priorRound(unvoted)), NEEDS_REVIEW, read(unvoted)).kind).toBe('deny');
  });

  test('transitive: a round that passed by carry-over still leads back to the review', () => {
    const second = reviewed.replace('40 ms', '38 ms');
    const third = reviewed.replace('40 ms', '35 ms');
    const lines = transcript(
      ...priorRound(reviewed),
      exitPlanModeCall('toolu_exit2', { plan: second, planFilePath: PLAN }),
      toolResult('toolu_exit2', 'User chose to stay in plan mode'),
      userTurn('one more number'),
    );

    expect(decide({}, lines, NEEDS_REVIEW, read(third)).kind).toBe('skip');
  });
});

describe('withoutSection', () => {
  test('drops the section with its ### subsections, keeps the rest', () => {
    const text = '# Plan\nintro\n## Context\nwhy\n### Data\n40 ms\n## Approach\ndo it';

    expect(withoutSection(text, '## Context')).toBe('# Plan\nintro\n## Approach\ndo it');
  });

  test('a fenced heading is not a section', () => {
    const text = '## Approach\n```\n## Context\n```\ndo it';

    expect(withoutSection(text, '## Context')).toBe(text);
  });

  test('only the first matching section is removed', () => {
    expect(withoutSection('## Context\na\n## Context\nb', '## Context')).toBe('## Context\nb');
  });
});
