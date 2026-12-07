/**
 * Plan-text reads and the gate's step rules, all pure: the fixed sections, the mechanical search tier,
 * the comparison verdict, the search prompt frame the gate renders and later recognises, and which
 * protocol steps a round still misses. What the sections must contain lives in
 * `.claude/plan-alternatives-criteria.md`; this module only parses.
 */
import { REVIEW_STEP, type ReviewRun, reviewSteps } from './plan-review-cap';
import { hasRuntimeCost, isRuntimePath } from './plan-review-runtime';
import { extractSection } from './plan-review-sections';

const PROBLEM_HEADING = '## Problem';
const FILES_HEADING = '## Files';
const ALTERNATIVES_HEADING = '## Alternatives';

export const SEARCH_TIER = { SHORT: 'short', FULL: 'full' } as const;
export type SearchTier = (typeof SEARCH_TIER)[keyof typeof SEARCH_TIER];

export const MISSING_STEP = {
  PROBLEM_SECTION: 'problem-section',
  ALTERNATIVES_SEARCH: 'alternatives-search',
  ...REVIEW_STEP,
  VERDICT: 'alternatives-verdict',
  RUNTIME_COST: 'runtime-cost',
} as const;
export type MissingStep = (typeof MISSING_STEP)[keyof typeof MISSING_STEP];

const SHORT_PLAN_MAX_LINES = 60;
const SINGLE_FILE_MAX_LINES = 40;
const NEW_MARKER = '(new)';
const RENAME_MARKER = '(rename)';
/** Prompt files are behaviour, not docs — matched as a path segment, so absolute paths can't slip by. */
const BEHAVIOUR_DIR = /(^|\/)(\.claude|scripts)\//;
const VERDICT_LINE = /^(?:- )?Verdict: (?:keep|adopted|user)\b/m;

const PROMPT_PREAMBLE = 'PLAN-ALTERNATIVES SEARCH: the plan\'s solution is withheld on purpose.';
const PROMPT_PROBLEM_START = '--- PROBLEM ---';
const PROMPT_END = '--- END PROBLEM ---';
const TIER_LINE = /^Tier: (short|full)$/;

/** The only text allowed before the preamble: the fallback when the agent type does not resolve yet. */
export const FALLBACK_PREFIX =
  'Read `.claude/agents/plan-alternatives.md`; the body from the frontmatter onwards is YOUR instruction set.';

interface FileEntry {
  path: string;
  isNew: boolean;
  isRename: boolean;
}

function fileEntries(section: string): FileEntry[] {
  const entries: FileEntry[] = [];

  for (const line of section.split('\n')) {
    const match = /^\s*- `([^`]+)`(.*)$/.exec(line);

    if (match !== null) {
      entries.push({
        path: match[1],
        isNew: match[2].includes(NEW_MARKER),
        isRename: match[2].includes(RENAME_MARKER),
      });
    }
  }

  return entries;
}

function nonEmptyLines(text: string): number {
  return text.split('\n').filter((line) => line.trim().length > 0).length;
}

function isDocPath(path: string): boolean {
  return path.endsWith('.md') && !BEHAVIOUR_DIR.test(path);
}

/**
 * The tier the plan demands — the single source of this rule; the criteria file and `CLAUDE.md` point
 * here. `short` needs a declared file list without new files, a plan within `SHORT_PLAN_MAX_LINES`, and
 * either docs only, renames only, or one file in a plan within `SINGLE_FILE_MAX_LINES`. Everything else is
 * `full`, and so is any plan touching a runtime path (`plan-review-runtime.ts`). Lines are counted without
 * `## Alternatives`: writing the verdict must not raise the tier.
 */
export function planTier(text: string): SearchTier {
  const section = extractSection(text, FILES_HEADING);
  const entries = section === null ? [] : fileEntries(section);
  const alternatives = extractSection(text, ALTERNATIVES_HEADING);
  // The `+ 1` is the section's heading line.
  const lines = nonEmptyLines(text) - (alternatives === null ? 0 : nonEmptyLines(alternatives) + 1);

  if (entries.length === 0 || entries.some((entry) => entry.isNew || isRuntimePath(entry.path))) {
    return SEARCH_TIER.FULL;
  }

  if (lines > SHORT_PLAN_MAX_LINES) {
    return SEARCH_TIER.FULL;
  }

  const docsOnly = entries.every((entry) => isDocPath(entry.path));
  const renamesOnly = entries.every((entry) => entry.isRename);
  const singleSmall = entries.length === 1 && lines <= SINGLE_FILE_MAX_LINES;

  return docsOnly || renamesOnly || singleSmall ? SEARCH_TIER.SHORT : SEARCH_TIER.FULL;
}

/** Whether the plan touches a runtime path and so owes a `## Runtime cost` section it lacks. */
function lacksRuntimeCost(text: string): boolean {
  const section = extractSection(text, FILES_HEADING);
  const touches = section !== null && fileEntries(section).some((entry) => isRuntimePath(entry.path));

  return touches && !hasRuntimeCost(text);
}

export function problemSection(text: string): string | null {
  return extractSection(text, PROBLEM_HEADING);
}

export function hasVerdict(text: string): boolean {
  return VERDICT_LINE.test(extractSection(text, ALTERNATIVES_HEADING) ?? '');
}

export function renderAltPrompt(problem: string, tier: SearchTier): string {
  return [PROMPT_PREAMBLE, `Tier: ${tier}`, PROMPT_PROBLEM_START, problem, PROMPT_END].join('\n');
}

/** A search prompt the gate rendered: its tier and the `## Problem` text it carried. */
export interface SearchFrame {
  tier: SearchTier;
  problem: string;
}

/**
 * The frame of a search prompt, or `null` when the prompt is not one the gate rendered. Anything outside
 * the frame — other than the fallback prefix — disqualifies it: that is where solution hints would go.
 */
export function parseSearchPrompt(prompt: string | undefined): SearchFrame | null {
  let rest = prompt?.trim() ?? '';

  if (rest.startsWith(FALLBACK_PREFIX)) {
    rest = rest.slice(FALLBACK_PREFIX.length).trim();
  }

  const lines = rest.split('\n');
  const tier = TIER_LINE.exec(lines[1] ?? '');

  if (lines[0] !== PROMPT_PREAMBLE || tier === null || lines[2] !== PROMPT_PROBLEM_START) {
    return null;
  }

  if (lines.at(-1) !== PROMPT_END || lines.indexOf(PROMPT_END) !== lines.length - 1) {
    return null;
  }

  const parsedTier = tier[1] === SEARCH_TIER.SHORT ? SEARCH_TIER.SHORT : SEARCH_TIER.FULL;

  return { tier: parsedTier, problem: lines.slice(3, -1).join('\n').trim() };
}

/** What the gate needs from the transcript; indices are line positions, `-1` = none since the anchor
 * and none carried over (`carryOverSearch`). */
export interface RoundRuns {
  lastSearchIndex: number;
  lastSearchTier: SearchTier | null;
  /** Every `plan-reviewer` run in the session; `reviewSteps` counts those after the search. */
  reviews: ReviewRun[];
  /** The user's latest say: a typed turn or an answered `AskUserQuestion` — what clears `blocked`. */
  lastDecisionIndex: number;
}

/** Every protocol step not done since the anchor (or carried over); empty = the gate lets it through. */
export function missingSteps(runs: RoundRuns, planText: string): MissingStep[] {
  if (problemSection(planText) === null) {
    return [MISSING_STEP.PROBLEM_SECTION];
  }

  const missing: MissingStep[] = [];
  const tierTooLow = runs.lastSearchTier === SEARCH_TIER.SHORT && planTier(planText) === SEARCH_TIER.FULL;

  // A search still to come makes every review before it stale, so it always brings a review with it.
  if (runs.lastSearchIndex < 0 || tierTooLow) {
    missing.push(MISSING_STEP.ALTERNATIVES_SEARCH, MISSING_STEP.PLAN_REVIEW);
  } else {
    missing.push(...reviewSteps(runs.reviews, runs.lastSearchIndex, runs.lastDecisionIndex));
  }

  if (!hasVerdict(planText)) {
    missing.push(MISSING_STEP.VERDICT);
  }

  if (lacksRuntimeCost(planText)) {
    missing.push(MISSING_STEP.RUNTIME_COST);
  }

  return missing;
}
