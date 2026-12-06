import type { z } from 'zod';
import {
  ApiAttachmentSchema,
  ApiNoteSchema,
  ApiNoteSummarySchema,
  ApiTodoSchema,
  ErrorSchema,
  NoteConflictSchema,
  NoteSearchHitSchema,
  SuccessSchema,
  TodoConflictSchema,
} from './entitySchemas';
import { toSchema, type JsonSchema } from './openapiHelpers';

// Shortens the inline spec (lib/openapi.ts) without changing what it says: a subtree
// is only replaced by a $ref when it is deep-equal to the component it points at, so
// resolve(dedupe(spec)) is the inline spec again (lib/openapiDedupe.test.ts). A shape
// missing from SHARED_SCHEMAS only means less saving, never a different document.

const SHARED_SCHEMAS: Record<string, z.ZodType> = {
  Error: ErrorSchema,
  Success: SuccessSchema,
  Attachment: ApiAttachmentSchema,
  NoteSummary: ApiNoteSummarySchema,
  Note: ApiNoteSchema,
  Todo: ApiTodoSchema,
  NoteConflict: NoteConflictSchema,
  TodoConflict: TodoConflictSchema,
  NoteSearchHit: NoteSearchHitSchema,
};

export const SCHEMA_REF = '#/components/schemas/';
export const RESPONSE_REF = '#/components/responses/';

type Spec = Record<string, unknown> & { paths: Record<string, Record<string, JsonSchema>>; components?: JsonSchema };
type Responses = Record<string, unknown>;

function mapTree(node: unknown, visit: (value: unknown) => unknown): unknown {
  if (node === null || typeof node !== 'object') {
    return node;
  }

  return Array.isArray(node)
    ? node.map((item) => visit(item))
    : Object.fromEntries(Object.entries(node).map(([key, value]) => [key, visit(value)]));
}

/** Replaces every subtree equal to a shared schema with a $ref; returns the components it used. */
function refSchemas(paths: unknown): { paths: unknown; schemas: Record<string, unknown> } {
  const byJson = new Map(Object.entries(SHARED_SCHEMAS).map(([name, schema]) => [JSON.stringify(toSchema(schema)), name]));
  const used = new Map<string, unknown>();
  const walk = (node: unknown, self?: string): unknown => {
    const name = typeof node === 'object' && node !== null ? byJson.get(JSON.stringify(node)) : undefined;
    if (name !== undefined && name !== self) {
      used.set(name, node);
      return { $ref: SCHEMA_REF + name };
    }

    return mapTree(node, (child) => walk(child));
  };

  const result = walk(paths);
  // Components reference each other too (Note → Attachment): walking one can add
  // another to `used`, so repeat until every used component has been walked.
  const walked = new Map<string, unknown>();
  let pending = [...used.keys()];
  while (pending.length > 0) {
    for (const name of pending) {
      walked.set(name, walk(used.get(name), name));
    }

    pending = [...used.keys()].filter((name) => !walked.has(name));
  }

  // In SHARED_SCHEMAS order, so the served document does not depend on walk order.
  const ordered = Object.keys(SHARED_SCHEMAS).filter((name) => walked.has(name));
  return { paths: result, schemas: Object.fromEntries(ordered.map((name) => [name, walked.get(name)])) };
}

/** Every response object used at least twice moves to components.responses, named R<status>_<n>. */
function refResponses(paths: Spec['paths']): { paths: Spec['paths']; responses: Record<string, unknown> } {
  const operations = Object.values(paths).flatMap((ops) => Object.values(ops));
  const counts = new Map<string, number>();
  for (const op of operations) {
    for (const response of Object.values(op.responses as Responses)) {
      const json = JSON.stringify(response);
      counts.set(json, (counts.get(json) ?? 0) + 1);
    }
  }

  const names = new Map<string, string>();
  const responses: Record<string, unknown> = {};
  const nameFor = (status: string, response: unknown): string | undefined => {
    const json = JSON.stringify(response);
    if ((counts.get(json) ?? 0) < 2) {
      return undefined;
    }

    if (!names.has(json)) {
      const name = `R${status}_${String([...names.values()].filter((n) => n.startsWith(`R${status}_`)).length + 1)}`;
      names.set(json, name);
      responses[name] = response;
    }

    return names.get(json);
  };

  const result = Object.fromEntries(Object.entries(paths).map(([path, ops]) => [path, Object.fromEntries(
    Object.entries(ops).map(([method, op]) => [method, {
      ...op,
      responses: Object.fromEntries(Object.entries(op.responses as Responses).map(([status, response]) => {
        const name = nameFor(status, response);
        return [status, name === undefined ? response : { $ref: RESPONSE_REF + name }];
      })),
    }]),
  )]));
  return { paths: result, responses };
}

export function dedupe<S extends Spec>(spec: S): S & { components: JsonSchema } {
  const shared = refSchemas(spec.paths);
  const { paths, responses } = refResponses(shared.paths as Spec['paths']);
  return { ...spec, paths, components: { ...spec.components, schemas: shared.schemas, responses } };
}

/** Inlines every $ref and drops the components dedupe() added — the inverse of dedupe(). */
export function resolve<S extends Spec>(spec: S): S {
  const lookup = (ref: string): unknown => ref.slice(2).split('/').reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], spec);
  const walk = (node: unknown): unknown => {
    const ref = (node as { $ref?: unknown } | null)?.$ref;
    return typeof ref === 'string' ? walk(lookup(ref)) : mapTree(node, walk);
  };

  const { schemas: _schemas, responses: _responses, ...components } = spec.components ?? {};
  return { ...(walk({ ...spec, components: undefined }) as S), components };
}
