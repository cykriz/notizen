import { describe, expect, test } from 'bun:test';

import fs from 'fs/promises';
import { API_KEY_EXCLUDED_OPERATIONS, API_KEY_OPERATIONS } from './apiKeyConstants';
import { compareApiSurface, parseRouteFile, routeTemplate, type RouteFile } from './apiSurface';
import { SPEC_PATHS } from './openapi';
import { toSchema } from './openapiHelpers';
import { CreateTodoSchema } from './apiSchemas';

// Only the API: app/serwist and app/share hold route.ts files that are not part of it.
async function readApiRoutes(): Promise<RouteFile[]> {
  const files: RouteFile[] = [];
  for await (const rel of new Bun.Glob('app/api/**/route.ts').scan('.')) {
    files.push(parseRouteFile(rel, await fs.readFile(rel, 'utf-8')));
  }

  return files;
}

describe('API surface', () => {
  test('route files, operation lists and the OpenAPI spec are in step', async () => {
    const routes = await readApiRoutes();
    expect(routes.length).toBeGreaterThan(10);
    expect(compareApiSurface(routes, API_KEY_OPERATIONS, API_KEY_EXCLUDED_OPERATIONS, SPEC_PATHS)).toEqual([]);
  });

  test('the quadrant alias renders as an enum in the spec', () => {
    const schema = toSchema(CreateTodoSchema) as { properties: { quadrant: { enum?: string[] } } };
    expect(schema.properties.quadrant.enum).toEqual(['do', 'inbox']);
  });

  test('routeTemplate turns dynamic segments into {params}', () => {
    expect(routeTemplate('app/api/trash/[type]/[id]/restore/route.ts')).toBe('/api/trash/{type}/{id}/restore');
  });

  test('an unrecognized export form is reported, not skipped', () => {
    const file = parseRouteFile('app/api/x/route.ts', 'export const GET = handler;\n');
    expect(file.unknownExports).toEqual(['export const GET = handler;']);
  });

  describe('negative controls — each mutation must be reported', () => {
    const notes = parseRouteFile('app/api/notes/route.ts', 'export async function GET() { getApiSession(); }');
    const settings = parseRouteFile('app/api/user/settings/route.ts', 'export async function GET() {}');
    const ops = [{ method: 'GET' as const, path: '/api/notes' }];
    const excluded = [{ method: 'GET' as const, path: '/api/user/settings' }];
    const spec = { '/api/notes': { get: { summary: 's', responses: {} } } };

    test('baseline is clean', () => {
      expect(compareApiSurface([notes, settings], ops, excluded, spec)).toEqual([]);
    });

    test('a missing EXCLUDED entry', () => {
      expect(compareApiSurface([notes, settings], ops, [], spec)).toContain(
        'GET /api/user/settings is in neither API_KEY_OPERATIONS nor API_KEY_EXCLUDED_OPERATIONS',
      );
    });

    test('a falsified spec path', () => {
      const wrong = { '/api/note': spec['/api/notes'] };
      expect(compareApiSurface([notes, settings], ops, excluded, wrong)).toContain(
        'GET /api/notes is missing from the OpenAPI spec',
      );
    });

    test('a deleted route whose operation is still listed', () => {
      expect(compareApiSurface([settings], ops, excluded, spec)).toContain(
        'GET /api/notes is listed but no route exports it',
      );
    });

    test('a spec entry without a key operation', () => {
      const extra = { ...spec, '/api/notes/{id}': { get: { summary: 's', responses: {} } } };
      expect(compareApiSurface([notes, settings], ops, excluded, extra)).toContain(
        'GET /api/notes/{id} is documented but not in API_KEY_OPERATIONS',
      );
    });

    test('a key route that does not use getApiSession', () => {
      const cookieOnly = { ...notes, usesApiSession: false };
      expect(compareApiSurface([cookieOnly, settings], ops, excluded, spec)).toContain(
        '/api/notes serves key operations but does not use getApiSession',
      );
    });

    test('an operation both allowed and excluded', () => {
      expect(compareApiSurface([notes, settings], ops, [...excluded, ops[0]], spec)).toContain(
        'GET /api/notes is both allowed and excluded',
      );
    });

    test('an unrecognized export in a route file', () => {
      const odd = { ...settings, unknownExports: ['export const GET = handler;'] };
      expect(compareApiSurface([notes, odd], ops, excluded, spec)).toContain(
        '/api/user/settings: unrecognized export "export const GET = handler;"',
      );
    });

    test('an excluded file that uses getApiSession', () => {
      const leaky = { ...settings, usesApiSession: true };
      expect(compareApiSurface([notes, leaky], ops, excluded, spec)).toContain(
        '/api/user/settings uses getApiSession but has no key operation',
      );
    });

    test('a file mixing key and excluded methods', () => {
      const mixed = parseRouteFile(
        'app/api/notes/route.ts',
        'export async function GET() { getApiSession(); }\nexport async function DELETE() {}',
      );
      const withDelete = [...excluded, { method: 'DELETE' as const, path: '/api/notes' }];
      expect(compareApiSurface([mixed, settings], ops, withDelete, spec)).toContain(
        '/api/notes mixes key and excluded methods',
      );
    });
  });
});
