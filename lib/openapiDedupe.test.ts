import { describe, expect, test } from 'bun:test';

import { buildInlineSpec, buildOpenApiSpec } from './openapi';
import { dedupe, resolve } from './openapiDedupe';

// dedupe() may only shorten the spec, never change it: resolving every $ref must give
// back the inline document exactly.

describe('openapi dedupe', () => {
  for (const scope of ['corpus', '']) {
    test(`resolves to the inline spec (scope "${scope}")`, () => {
      expect(resolve(buildOpenApiSpec(scope))).toEqual(buildInlineSpec(scope));
    });
  }

  test('is shorter and puts the error body behind one $ref', () => {
    const inline = JSON.stringify(buildInlineSpec('corpus'));
    const deduped = JSON.stringify(buildOpenApiSpec('corpus'));
    expect(deduped.length).toBeLessThan(inline.length * 0.75);
    expect(deduped.split('"additionalProperties":false').length).toBeLessThan(inline.split('"additionalProperties":false').length);
  });

  test('the shared 401 becomes R401_1', () => {
    expect(Object.keys(buildOpenApiSpec('corpus').components.responses as object)).toContain('R401_1');
  });

  test('negative control — a changed component no longer resolves to the inline spec', () => {
    const spec = buildOpenApiSpec('corpus');
    const todo = (spec.components.schemas as Record<string, { properties: Record<string, unknown> }>).Todo;
    todo.properties.title = { type: 'number' };
    expect(resolve(spec)).not.toEqual(buildInlineSpec('corpus'));
  });

  test('negative control — a spec without repeats stays unchanged', () => {
    const spec = { paths: { '/x': { get: { summary: 's', responses: { 200: { description: 'OK' } } } } } };
    const deduped = dedupe(spec);
    expect(deduped.paths).toEqual(spec.paths);
    expect(deduped.components).toEqual({ schemas: {}, responses: {} });
  });
});
