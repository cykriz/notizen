import type { ApiOperation, HttpMethod } from './types';
import type { PathDocs } from './openapiHelpers';

// Keeps the API-key surface, its docs and the code in step. Pure functions: the
// test (lib/apiSurface.test.ts) reads app/api/**/route.ts as text — importing a
// route would pull in next/headers — and feeds the parsed files in here.

export interface RouteFile {
  // OpenAPI-style path template, e.g. /api/notes/{id}
  path: string;
  methods: HttpMethod[];
  usesApiSession: boolean;
  // `export` lines the parser does not understand — never silently skipped.
  unknownExports: string[];
}

const METHOD_EXPORT = /^export (?:async )?function (GET|POST|PUT|PATCH|DELETE)\b/;
const API_SESSION_CALL = /\b(?:getApiSession|getNoteSession|getTrashedNoteSession)\(/;

/** `app/api/notes/[id]/route.ts` → `/api/notes/{id}`. */
export function routeTemplate(relPath: string): string {
  return `/${relPath.replace(/^app\//, '').replace(/\/route\.ts$/, '')}`.replace(/\[(\w+)\]/g, '{$1}');
}

export function parseRouteFile(relPath: string, source: string): RouteFile {
  const methods: HttpMethod[] = [];
  const unknownExports: string[] = [];
  for (const line of source.split('\n')) {
    if (!line.startsWith('export ')) {
      continue;
    }

    const match = METHOD_EXPORT.exec(line);
    if (match === null) {
      unknownExports.push(line.trim());
    } else {
      methods.push(match[1] as HttpMethod);
    }
  }

  return { path: routeTemplate(relPath), methods, usesApiSession: API_SESSION_CALL.test(source), unknownExports };
}

const key = (op: ApiOperation): string => `${op.method} ${op.path}`;

/** Every mismatch between route files, the two operation lists and the spec; [] = in step. */
export function compareApiSurface(
  routeFiles: RouteFile[],
  operations: readonly ApiOperation[],
  excluded: readonly ApiOperation[],
  specPaths: PathDocs,
): string[] {
  const issues: string[] = [];
  const allowed = new Set(operations.map(key));
  const denied = new Set(excluded.map(key));
  const routed = new Set<string>();

  for (const op of operations) {
    if (denied.has(key(op))) {
      issues.push(`${key(op)} is both allowed and excluded`);
    }
  }

  for (const file of routeFiles) {
    for (const line of file.unknownExports) {
      issues.push(`${file.path}: unrecognized export "${line}"`);
    }

    const keys = file.methods.map((method) => key({ method, path: file.path }));
    keys.forEach((k) => routed.add(k));
    const keyCount = keys.filter((k) => allowed.has(k)).length;

    for (const k of keys.filter((k) => !allowed.has(k) && !denied.has(k))) {
      issues.push(`${k} is in neither API_KEY_OPERATIONS nor API_KEY_EXCLUDED_OPERATIONS`);
    }

    if (keyCount > 0 && keyCount < keys.length) {
      issues.push(`${file.path} mixes key and excluded methods`);
    } else if (keyCount > 0 && !file.usesApiSession) {
      issues.push(`${file.path} serves key operations but does not use getApiSession`);
    } else if (keyCount === 0 && file.usesApiSession) {
      issues.push(`${file.path} uses getApiSession but has no key operation`);
    }
  }

  for (const k of [...allowed, ...denied].filter((k) => !routed.has(k))) {
    issues.push(`${k} is listed but no route exports it`);
  }

  const documented = Object.entries(specPaths).flatMap(([path, item]) =>
    Object.keys(item).map((method) => `${method.toUpperCase()} ${path}`),
  );
  for (const k of allowed) {
    if (!documented.includes(k)) {
      issues.push(`${k} is missing from the OpenAPI spec`);
    }
  }

  for (const k of documented.filter((k) => !allowed.has(k))) {
    issues.push(`${k} is documented but not in API_KEY_OPERATIONS`);
  }

  return issues;
}
