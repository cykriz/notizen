/**
 * Runtime paths: files whose content a language model reads at run time, in production — the API
 * self-description (`GET /api/help`, `GET /api/openapi.json`, built from every `route()` contract under
 * `app/api/` and the schemas it references) and the `notizen-api` skill that points a model at it.
 *
 * This list is the single source: `.claude/review/checks.md` § "Runtime Tokens" and the routing table in
 * `.claude/agents/review-changes.md` point here instead of repeating it. A plan whose `## Files` touches
 * one of these paths is searched at tier `full` (`planTier`) and must carry a `## Runtime cost` section
 * (`missingSteps`): whether the calls are lean is judged by the search and the reviewer — the gate only
 * makes sure there is something to judge.
 */
import { extractSection } from './plan-review-sections';

const RUNTIME_COST_HEADING = '## Runtime cost';

/** Prefixes relative to the repo root; a path matches when it contains one as a path segment run. */
const RUNTIME_PATH_PREFIXES = [
  'app/api/',
  'lib/openapi',
  'lib/apiRoute.ts',
  'lib/apiSchemas.ts',
  'lib/entitySchemas.ts',
  'lib/paperlessSchemas.ts',
  '.claude/skills/notizen-api/',
] as const;

/** Matched as a segment run, so an absolute path (`/repo/app/api/x`) counts and `myapp/api/` does not. */
export function isRuntimePath(path: string): boolean {
  return RUNTIME_PATH_PREFIXES.some((prefix) => path.startsWith(prefix) || path.includes(`/${prefix}`));
}

export function hasRuntimeCost(text: string): boolean {
  return extractSection(text, RUNTIME_COST_HEADING) !== null;
}
