import { describe, expect, test } from 'bun:test';

import { buildOpenApiSpec } from './openapi';
import { COMPACT_HEADINGS, renderCompact, type CompactSpec } from './openapiCompact';
import { RESPONSE_REF } from './openapiDedupe';
import type { JsonSchema } from './openapiHelpers';

// Lossless check of the compact view against the served spec, generic over every
// operation (new routes need no list): each operation's parameters, status codes,
// summary and descriptions must appear in ITS OWN block — names like `id` or codes
// like 404 recur across operations, so a whole-text search could not see a drop.
// Descriptions inside a shared schema are checked against its "Schemas" line.

const OPERATION_LINE = /^(GET|POST|PUT|PATCH|DELETE) (\S+) \| /;

function parse(text: string): { header: string; blocks: Map<string, string>; schemas: Map<string, string> } {
  const [header, rest = ''] = text.split(`\n${COMPACT_HEADINGS.operations}\n`);
  const [operations, schemaPart = ''] = rest.split(`\n${COMPACT_HEADINGS.schemas}\n`);
  const blocks = new Map<string, string>();
  let key = '';
  for (const line of operations.split('\n')) {
    const match = OPERATION_LINE.exec(line);
    key = match === null ? key : `${match[1]} ${match[2]}`;
    blocks.set(key, `${blocks.get(key) ?? ''}${line}\n`);
  }

  const schemas = new Map(schemaPart.split('\n').filter((l) => l.includes(' = ')).map((l) => [l.slice(0, l.indexOf(' = ')), l]));
  return { header, blocks, schemas };
}

/** Every summary/description string under `node`, with shared responses inlined and shared schemas left out. */
function texts(node: unknown, components: JsonSchema): string[] {
  if (node === null || typeof node !== 'object') {
    return [];
  }

  const ref = (node as { $ref?: unknown }).$ref;
  if (typeof ref === 'string') {
    return ref.startsWith(RESPONSE_REF) ? texts((components.responses as JsonSchema)[ref.slice(RESPONSE_REF.length)], components) : [];
  }

  return Object.entries(node).flatMap(([key, value]) =>
    (key === 'summary' || key === 'description') && typeof value === 'string' ? [value] : texts(value, components));
}

function compactIssues(spec: CompactSpec, text: string): string[] {
  const { header, blocks, schemas } = parse(text);
  const issues: string[] = [];
  for (const needle of [`v${spec.info.version}`, spec.info.description]) {
    if (!header.includes(needle)) {
      issues.push(`header lacks "${needle}"`);
    }
  }

  for (const [path, ops] of Object.entries(spec.paths)) {
    for (const [method, op] of Object.entries(ops)) {
      const key = `${method.toUpperCase()} ${path}`;
      const block = blocks.get(key);
      if (block === undefined) {
        issues.push(`${key} is missing`);
        continue;
      }

      const params = (op.parameters ?? []) as { name: string; in: string; required: boolean }[];
      const required = params.map((p) => `${p.name}:${p.in}${p.required ? '*' : ''} `);
      const fields = Object.keys(((Object.values((op.requestBody as { content?: JsonSchema } | undefined)?.content ?? {})[0] as { schema?: { properties?: object } } | undefined)?.schema?.properties) ?? {});
      const codes = Object.keys(op.responses as object).map((code) => new RegExp(`(\\| |; )${code}[ :;\\n]`));
      issues.push(
        ...required.filter((p) => !block.includes(p)).map((p) => `${key} lacks parameter "${p.trim()}"`),
        ...fields.filter((f) => !block.includes(`${f}:`)).map((f) => `${key} lacks body field "${f}"`),
        ...codes.filter((c) => !c.test(`${block.split('\n')[0]  }\n`)).map((c) => `${key} lacks status ${c.source}`),
        ...texts(op, spec.components).filter((t) => !block.includes(t)).map((t) => `${key} lacks "${t}"`),
      );
    }
  }

  for (const [name, schema] of Object.entries(spec.components.schemas as JsonSchema)) {
    const line = schemas.get(name);
    issues.push(...(line === undefined ? [`schema ${name} is missing`] : texts(schema, {}).filter((t) => !line.includes(t)).map((t) => `schema ${name} lacks "${t}"`)));
  }

  return issues;
}

describe('compact API view', () => {
  const spec = buildOpenApiSpec('corpus');
  const text = renderCompact(spec);

  test('carries every operation, parameter, status code and description of the full spec', () => {
    expect(compactIssues(spec, text)).toEqual([]);
  });

  test('is under half the size of the full spec', () => {
    expect(text.length).toBeLessThan(JSON.stringify(spec).length * 0.5);
  });

  test('every operation line has exactly five columns', () => {
    const lines = text.split('\n').filter((line) => OPERATION_LINE.test(line));
    expect(lines.length).toBeGreaterThan(20);
    expect(lines.filter((line) => line.split(' | ').length !== 5)).toEqual([]);
  });

  test('names shared shapes instead of repeating them', () => {
    expect(text).toContain('200 OK: Todo[]');
    expect(text).toContain('\nTodo = {');
  });

  describe('negative controls — each drop must be reported', () => {
    test('a parameter that exists only once', () => {
      expect(compactIssues(spec, text.replace('page_size:query', 'pagesize:query'))).toEqual([
        'GET /api/paperless/documents lacks parameter "page_size:query"',
      ]);
    });

    test('a description nested in an inline response schema', () => {
      expect(compactIssues(spec, text.replace('Total number of matching documents', 'Total'))).toEqual([
        'GET /api/paperless/documents lacks "Total number of matching documents"',
      ]);
    });

    test('a description inside a shared schema', () => {
      // Only in the Schemas part: the same text also sits inline in request bodies.
      const [operations, schemas] = text.split(`\n${COMPACT_HEADINGS.schemas}\n`);
      const done = 'true = done (ticked off); unrelated to the "do" column';
      const mutated = `${operations}\n${COMPACT_HEADINGS.schemas}\n${schemas.replace(` (${done})`, '')}`;
      expect(compactIssues(spec, mutated)).toEqual([`schema Todo lacks "${done}"`]);
    });

    test('a status code of one operation, while others still have it', () => {
      const line = text.split('\n').find((l) => l.startsWith('GET /api/notes/{id} | ')) ?? '';
      expect(line).not.toBe('');
      expect(compactIssues(spec, text.replace(line, line.replace(/; 404[^;]*/, '')))).toContain(
        String.raw`GET /api/notes/{id} lacks status (\| |; )404[ :;\n]`,
      );
    });

    test('the scope description in the header', () => {
      expect(compactIssues(spec, text.replace('Notes outside the scope answer 404.', ''))).toHaveLength(1);
    });
  });
});
