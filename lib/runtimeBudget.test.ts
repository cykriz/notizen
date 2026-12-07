import { describe, expect, test } from 'bun:test';

import { buildOpenApiSpec } from './openapi';
import { renderCompact } from './openapiCompact';
import budget from './runtimeBudget.json';

/**
 * Byte budgets for what a language model reads at run time (the runtime paths in
 * `scripts/plan-review-runtime.ts`): growth past a budget fails here, and raising one is a diff to
 * `runtimeBudget.json` that the review sees. Whether the growth pays for itself is the reviewer's call
 * (`.claude/review/checks.md` § "Runtime Tokens"); this only makes sure nobody grows it unnoticed.
 */
const bytes = (text: string) => Buffer.byteLength(text);

describe('runtime token budgets', () => {
  const spec = buildOpenApiSpec('corpus');

  test('GET /api/help stays within its budget', () => {
    expect(bytes(renderCompact(spec))).toBeLessThanOrEqual(budget.apiHelp);
  });

  test('GET /api/openapi.json stays within its budget', () => {
    expect(bytes(JSON.stringify(spec))).toBeLessThanOrEqual(budget.openApiSpec);
  });

  test('the notizen-api skill stays within its budget', async () => {
    const skill = await Bun.file(`${import.meta.dir}/../.claude/skills/notizen-api/SKILL.md`).text();

    expect(bytes(skill)).toBeLessThanOrEqual(budget.notizenApiSkill);
  });
});
