import { describe, expect, test } from 'bun:test';

import { z } from 'zod';
import { API_ROUTES } from './apiManifest';
import { getContract, HTTP_METHODS, route, type Access } from './apiRoute';
import { CreateTodoSchema } from './apiSchemas';
import { buildOpenApiSpec } from './openapi';
import { resolve } from './openapiDedupe';
import { toSchema } from './openapiHelpers';

// Keeps every API route, the manifest and the API-key surface in step. Each check is
// a pure function over modules, so each gets a negative control on a mutated input.

// Hand-written on purpose: widening the key's reach takes a second, deliberate edit
// here besides `access: 'key'` in the route.
const KEY_OPERATIONS = [
  'GET /api/notes',
  'POST /api/notes',
  'GET /api/notes/search',
  'GET /api/notes/{id}',
  'PUT /api/notes/{id}',
  'DELETE /api/notes/{id}',
  'GET /api/notes/{id}/attachments',
  'POST /api/notes/{id}/attachments',
  'GET /api/notes/{id}/attachments/{attId}/download',
  'GET /api/todos',
  'POST /api/todos',
  'GET /api/todos/{id}',
  'PUT /api/todos/{id}',
  'DELETE /api/todos/{id}',
  'GET /api/trash',
  'POST /api/trash/{type}/{id}/restore',
  'GET /api/openapi.json',
  'GET /api/help',
  'GET /api/paperless/documents',
  'POST /api/paperless/documents',
  'GET /api/paperless/documents/{id}',
  'GET /api/paperless/documents/{id}/{variant}',
];
const PUBLIC_OPERATIONS = ['POST /api/health'];

const METHODS = new Set<string>(HTTP_METHODS);
type Modules = Record<string, Record<string, unknown>>;

/** `app/api/notes/[id]/route.ts` → `/api/notes/{id}`. */
function routeTemplate(relPath: string): string {
  return `/${relPath.replace(/^app\//, '').replace(/\/route\.ts$/, '')}`.replace(/\[(\w+)\]/g, '{$1}');
}

function contractIssues(modules: Modules): string[] {
  return Object.entries(modules).flatMap(([path, module]) =>
    Object.entries(module).flatMap(([name, value]) => {
      if (!METHODS.has(name)) {
        return [`${path}: unexpected export "${name}"`];
      }

      return getContract(value) === undefined ? [`${name} ${path} has no route() contract`] : [];
    }),
  );
}

function manifestIssues(files: string[], manifest: Modules): string[] {
  const listed = Object.keys(manifest);
  return [
    ...files.filter((p) => !listed.includes(p)).map((p) => `${p} is missing from API_ROUTES`),
    ...listed.filter((p) => !files.includes(p)).map((p) => `${p} is in API_ROUTES but has no route file`),
  ];
}

function operations(manifest: Modules, access: Access): string[] {
  return Object.entries(manifest).flatMap(([path, module]) =>
    Object.entries(module)
      .filter(([, value]) => getContract(value)?.access === access)
      .map(([method]) => `${method} ${path}`),
  ).sort();
}

function listIssues(manifest: Modules, keyOps: string[], publicOps: string[]): string[] {
  const issues: string[] = [];
  for (const [access, expected] of [['key', keyOps], ['public', publicOps]] as const) {
    const actual = operations(manifest, access);
    issues.push(...actual.filter((op) => !expected.includes(op)).map((op) => `${op} is '${access}' but not listed`));
    issues.push(...expected.filter((op) => !actual.includes(op)).map((op) => `${op} is listed but not '${access}'`));
  }

  return issues;
}

// A key operation on a note id must run the scope check (route() scopedNote).
function scopeIssues(manifest: Modules): string[] {
  return Object.entries(manifest).flatMap(([path, module]) =>
    Object.entries(module)
      .filter(([, value]) => /^\/api\/(notes\/\{id\}|trash\/\{type\}\/\{id\})/.test(path) && getContract(value)?.access === 'key')
      .filter(([, value]) => getContract(value)?.scopedNote === undefined)
      .map(([method]) => `${method} ${path} reaches a note without scopedNote`),
  );
}

async function routeFiles(): Promise<string[]> {
  const files: string[] = [];
  // Only the API: app/serwist and app/share hold route.ts files that are not part of it.
  for await (const rel of new Bun.Glob('app/api/**/route.ts').scan('.')) {
    files.push(rel);
  }

  return files;
}

const ok = route({ access: 'key', summary: 's', responses: { 200: z.null() } }, ({ reply }) => reply(200, null));

// The notizen-api skill names no endpoint and defers every API fact to the spec.
// These are the facts a client cannot work correctly without, whether the skill or the
// conventions note it routes to relies on them; each must stay in it.
const SKILL_RELIES_ON = [
  { where: 'info.description', text: 'Notes outside the scope answer 404' },
  { where: 'info.description', text: 'Every tag the key assigns is placed under the scope; tags a note already carries stay unchanged' },
  { where: 'PUT /api/notes/{id}', text: 're-apply the change to it and retry once' },
  { where: 'PUT /api/notes/{id}', text: 'never deleted by a content change' },
  { where: 'PUT /api/todos/{id}', text: 're-apply the change to it and retry once' },
  { where: 'POST /api/todos', text: '"inbox" = "Eingang", "do" = "Erledigen"' },
  { where: 'GET /api/todos', text: '"inbox" = "Eingang", "do" = "Erledigen"' },
  { where: 'GET /api/todos', text: 'true = done' },
  { where: 'PUT /api/todos/{id}', text: 'true = done' },
  { where: 'POST /api/notes/{id}/attachments', text: 'field "file"' },
  { where: 'POST /api/paperless/documents', text: 'inbox tag' },
  { where: 'GET /api/notes/search', text: 'short hits' },
  { where: 'GET /api/notes/search', text: 'List mode: without q, up to `limit` notes on or under tag' },
  { where: 'GET /api/notes/{id}', text: 'Only the part under this heading' },
  { where: 'GET /api/notes/{id}', text: 'characters of the body' },
  { where: 'GET /api/notes/{id}', text: '`excerpt` instead of `content`' },
  { where: 'GET /api/todos', text: 'Only todos in this column' },
  { where: 'GET /api/todos', text: 'Only done (true) or open (false) todos' },
  { where: 'GET /api/todos', text: 'each todo then holds only id plus these' },
];

function missingGuidance(spec: Record<string, unknown>): string[] {
  const { info, paths } = spec as { info: unknown; paths: Record<string, Record<string, unknown> | undefined> };
  return SKILL_RELIES_ON.filter(({ where, text }) => {
    const [method, path] = where.split(' ');
    const source = where === 'info.description' ? info : paths[path]?.[method.toLowerCase()];
    return !JSON.stringify(source ?? null).includes(JSON.stringify(text).slice(1, -1));
  }).map(({ where, text }) => `${where} no longer says "${text}"`);
}

describe('API contract', () => {
  test('every route file exports only methods with a route() contract', async () => {
    const files = await routeFiles();
    expect(files.length).toBeGreaterThan(10);
    const modules = Object.fromEntries(
      await Promise.all(files.map(async (f) => [routeTemplate(f), (await import(`../${f}`)) as Record<string, unknown>])),
    ) as Modules;
    expect(contractIssues(modules)).toEqual([]);
    expect(manifestIssues(Object.keys(modules), API_ROUTES)).toEqual([]);
  });

  test('the key and public surfaces match the hand-written lists', () => {
    expect(listIssues(API_ROUTES, KEY_OPERATIONS, PUBLIC_OPERATIONS)).toEqual([]);
    expect(scopeIssues(API_ROUTES)).toEqual([]);
  });

  test('the spec documents exactly the key operations', () => {
    const { paths } = buildOpenApiSpec('x') as { paths: Record<string, Record<string, unknown>> };
    const documented = Object.entries(paths).flatMap(([p, ops]) => Object.keys(ops).map((m) => `${m.toUpperCase()} ${p}`));
    expect(documented.sort()).toEqual([...KEY_OPERATIONS].sort());
  });

  test('the spec carries every fact the notizen-api skill defers to it', () => {
    // Resolved: the GET /api/todos texts live in the Todo component behind a $ref.
    expect(missingGuidance(resolve(buildOpenApiSpec('x')))).toEqual([]);
    // The skill tells the user what is missing when the spec reports no scope.
    expect((buildOpenApiSpec('') as { info: { description: string } }).info.description).toContain('No tag scope is configured');
  });

  test('the quadrant alias renders as an enum in the spec', () => {
    const schema = toSchema(CreateTodoSchema) as { properties: { quadrant: { enum?: string[] } } };
    expect(schema.properties.quadrant.enum).toEqual(['do', 'inbox']);
  });

  describe('negative controls — each mutation must be reported', () => {
    const manifest: Modules = { '/api/notes': { GET: ok }, '/api/notes/{id}': { GET: ok } };

    test('a method without a contract', () => {
      expect(contractIssues({ '/api/x': { GET: () => new Response() } })).toEqual(['GET /api/x has no route() contract']);
    });

    test('a non-method export', () => {
      expect(contractIssues({ '/api/x': { helper: ok } })).toEqual(['/api/x: unexpected export "helper"']);
    });

    test('a route file missing from the manifest, and a stale manifest entry', () => {
      expect(manifestIssues(['/api/notes', '/api/y'], manifest)).toEqual([
        '/api/y is missing from API_ROUTES',
        '/api/notes/{id} is in API_ROUTES but has no route file',
      ]);
    });

    test('a key operation the list does not name, and a listed one that is not key', () => {
      expect(listIssues(manifest, ['GET /api/notes', 'GET /api/todos'], [])).toEqual([
        "GET /api/notes/{id} is 'key' but not listed",
        "GET /api/todos is listed but not 'key'",
      ]);
    });

    test('a route flipped to public', () => {
      const pub = route({ access: 'public', summary: 's', responses: { 200: z.null() } }, ({ reply }) => reply(200, null));
      expect(listIssues({ '/api/notes': { GET: pub } }, ['GET /api/notes'], [])).toEqual([
        "GET /api/notes is listed but not 'key'",
        "GET /api/notes is 'public' but not listed",
      ]);
    });

    test('a spec that drops a fact the skill relies on', () => {
      const spec = resolve(buildOpenApiSpec('x')) as { paths: Record<string, Record<string, { description?: string }>> };
      delete spec.paths['/api/notes/{id}'].put.description;
      expect(missingGuidance(spec)).toEqual([
        'PUT /api/notes/{id} no longer says "re-apply the change to it and retry once"',
        'PUT /api/notes/{id} no longer says "never deleted by a content change"',
      ]);
    });

    test('a key operation on a note id without scopedNote', () => {
      expect(scopeIssues(manifest)).toEqual(['GET /api/notes/{id} reaches a note without scopedNote']);
    });
  });
});
