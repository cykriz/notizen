import { describe, expect, test } from 'bun:test';

import { REVIEW_STEP, reviewNotice, reviewRun, resultTexts, reviewSteps } from './plan-review-cap';
import { decide } from './plan-review-gate';
import { MISSING_STEP, SEARCH_TIER, planTier, renderAltPrompt } from './plan-review-plan';
import { isRuntimePath } from './plan-review-runtime';
import { parseTranscript } from './plan-review-transcript';

const PLAN = '/Users/x/.claude/plans/cap-plan.md';
const PROBLEM = 'Notes can drift from their index.\n\n- G1: the index cannot silently diverge from the notes.';
const FILES = '## Files\n- `lib/a.ts` (new)';
const VERDICT = '## Alternatives\nVerdict: keep — prototype typechecks';
const PLAN_TEXT = ['# Plan', `## Problem\n${PROBLEM}`, FILES, VERDICT].join('\n\n');
const NEEDS_REVIEW = () => true;
const read = (text = PLAN_TEXT) => () => text;

const HIGH_RESULT = 'VERDICT: revise\nF1 | high | Scope | x | too much | Fix: cut | Evidence: a:1 | Confidence: certain';
const CLEAN_RESULT = 'VERDICT: approve\nSCOPE: fine';

const line = (value: unknown) => JSON.stringify(value);
const planMode = () => line({ type: 'attachment', attachment: { type: 'plan_mode', planFilePath: PLAN } });
const userTurn = (text = 'go') => line({ type: 'user', message: { content: [{ type: 'text', text }] } });

function search(problem = PROBLEM): string {
  const prompt = renderAltPrompt(problem, SEARCH_TIER.FULL);

  return line({
    type: 'assistant',
    message: { content: [{ type: 'tool_use', name: 'Agent', input: { subagent_type: 'plan-alternatives', prompt } }] },
  });
}

function reviewer(id: string): string {
  return line({
    type: 'assistant',
    message: {
      content: [{ type: 'tool_use', name: 'Agent', id, input: { subagent_type: 'plan-reviewer', prompt: PLAN } }],
    },
  });
}

function result(id: string, text: string): string {
  return line({
    type: 'user',
    message: { content: [{ type: 'tool_result', tool_use_id: id, content: [{ type: 'text', text }] }] },
  });
}

/** A background run's completion, as the harness writes it: string content, non-human origin. */
function notification(id: string, text: string): string {
  const body = `<task-notification>\n<tool-use-id>${id}</tool-use-id>\n<result>${text}</result>\n</task-notification>`;

  return line({ type: 'user', origin: { kind: 'task-notification' }, message: { content: body } });
}

const run = (id: string, text: string) => [reviewer(id), result(id, text)];
const transcript = (...lines: string[]) => parseTranscript(lines.join('\n'));

describe('review cap', () => {
  test('one clean run keeps counting after plan changes and a new round', () => {
    const lines = transcript(planMode(), userTurn(), search(), ...run('r1', CLEAN_RESULT), userTurn('tweak'));

    expect(decide({}, lines, NEEDS_REVIEW, read()).kind).toBe('skip');
  });

  test('a first run with a high finding demands a second run', () => {
    const lines = transcript(planMode(), userTurn(), search(), ...run('r1', HIGH_RESULT));

    expect(decide({}, lines, NEEDS_REVIEW, read())).toMatchObject({ kind: 'deny', missing: [MISSING_STEP.ROUND_2] });
  });

  test('a second run with a high finding passes and shows the finding to the user', () => {
    const lines = transcript(planMode(), userTurn(), search(), ...run('r1', HIGH_RESULT), ...run('r2', HIGH_RESULT));
    const decision = decide({}, lines, NEEDS_REVIEW, read());

    expect(decision.kind).toBe('notice');
    expect(decision.kind === 'notice' ? decision.message : '').toContain('F1 | high');
  });

  test('blocked denies until a user turn follows its result', () => {
    const blocked = transcript(planMode(), userTurn(), search(), ...run('r1', 'VERDICT: blocked'));

    expect(decide({}, blocked, NEEDS_REVIEW, read())).toMatchObject({ missing: [MISSING_STEP.BLOCKED] });
    expect(decide({}, [...blocked, ...transcript(userTurn('do it anyway'))], NEEDS_REVIEW, read()).kind).toBe('skip');
  });

  test('an AskUserQuestion answer after a blocked result is the user deciding, too', () => {
    const ask = line({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'AskUserQuestion', id: 'q1' }] } });
    const lines = transcript(planMode(), userTurn(), search(), ...run('r1', 'VERDICT: blocked'), ask, result('q1', 'A'));

    expect(decide({}, lines, NEEDS_REVIEW, read()).kind).toBe('skip');
    expect(decide({}, lines.slice(0, -1), NEEDS_REVIEW, read())).toMatchObject({ missing: [MISSING_STEP.BLOCKED] });
  });

  test('a background run counts only once its notification is in, and is read from it', () => {
    const launched = transcript(planMode(), userTurn(), search(), reviewer('r1'), result('r1', 'Async agent launched'));

    expect(decide({}, launched, NEEDS_REVIEW, read())).toMatchObject({ missing: [MISSING_STEP.PENDING] });

    const done = [...launched, ...transcript(notification('r1', HIGH_RESULT))];

    expect(decide({}, done, NEEDS_REVIEW, read())).toMatchObject({ missing: [MISSING_STEP.ROUND_2] });
  });

  // Within a round a corrected `## Problem` keeps its search on purpose (no byte comparison) — so: next round.
  test('a changed ## Problem in a later round resets the count: new search and a fresh review', () => {
    const runs = [...run('r1', CLEAN_RESULT), ...run('r2', CLEAN_RESULT)];
    const lines = transcript(planMode(), userTurn(), search(), ...runs, userTurn('new angle'));
    const changed = PLAN_TEXT.replace(PROBLEM, 'Another problem.');

    expect(decide({}, lines, NEEDS_REVIEW, read(changed))).toMatchObject({
      missing: [MISSING_STEP.ALTERNATIVES_SEARCH, MISSING_STEP.PLAN_REVIEW],
    });

    const searched = [...lines, ...transcript(search('Another problem.'))];

    expect(decide({}, searched, NEEDS_REVIEW, read(changed))).toMatchObject({ missing: [MISSING_STEP.PLAN_REVIEW] });
  });

  test('a third run is never demanded', () => {
    const runs = [0, 1].map((i) => ({ ...reviewRun(i + 1, `r${String(i)}`, new Map()), highs: ['F1 | high |'] }));

    expect(reviewSteps(runs, 0, -1)).toEqual([]);
    expect(reviewNotice(runs, 0)).toContain('capped after 2 runs');
  });

  test('verdict and high rows are read tolerantly (bullet and bold prefixes)', () => {
    const text = '- **VERDICT:** revise\n- **F2** | **high** | Scope | …';
    const results = resultTexts(transcript(result('r1', text)));

    expect(reviewRun(0, 'r1', results)).toMatchObject({ verdict: 'revise', highs: ['- **F2** | **high** | Scope | …'] });
    expect(reviewSteps([reviewRun(0, 'r1', results)], -1, -1)).toEqual([REVIEW_STEP.ROUND_2]);
  });
});

describe('runtime paths', () => {
  test('runtime path detection works on relative and absolute paths, not on look-alikes', () => {
    expect(isRuntimePath('app/api/help/route.ts')).toBe(true);
    expect(isRuntimePath('/repo/lib/openapiCompact.ts')).toBe(true);
    expect(isRuntimePath('.claude/skills/notizen-api/SKILL.md')).toBe(true);
    expect(isRuntimePath('myapp/api/x.ts')).toBe(false);
    expect(isRuntimePath('lib/noteSort.ts')).toBe(false);
  });

  test('a plan touching a runtime path is searched at full, even a one-liner', () => {
    expect(planTier('## Files\n- `app/api/help/route.ts`')).toBe(SEARCH_TIER.FULL);
    expect(planTier('## Files\n- `lib/noteSort.ts`')).toBe(SEARCH_TIER.SHORT);
  });

  test('a plan touching a runtime path without ## Runtime cost → deny with runtime-cost', () => {
    const runtimePlan = PLAN_TEXT.replace('`lib/a.ts` (new)', '`lib/openapiCompact.ts`');
    const lines = transcript(planMode(), userTurn(), search(), ...run('r1', CLEAN_RESULT));

    expect(decide({}, lines, NEEDS_REVIEW, read(runtimePlan))).toMatchObject({ missing: [MISSING_STEP.RUNTIME_COST] });
    expect(decide({}, lines, NEEDS_REVIEW, read(`${runtimePlan}\n\n## Runtime cost\n1 call, 9 KB`)).kind).toBe('skip');
    expect(decide({}, lines, NEEDS_REVIEW, read()).kind).toBe('skip');
  });
});
