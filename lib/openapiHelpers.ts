import { z } from 'zod';
import type { RawContent, RouteContract } from './apiRoute';
import { hasEtag, NOT_MODIFIED_DESCRIPTION } from './apiEtag';
import { ErrorSchema } from './entitySchemas';

// Turns one route() contract (lib/apiRoute.ts) into an OpenAPI 3.1 operation. Every
// schema is the one the route validates with, so the spec cannot drift.

export type JsonSchema = Record<string, unknown>;

/** zod → JSON Schema. A z.preprocess (e.g. the quadrant alias) renders as its output type. */
export function toSchema(schema: z.ZodType): JsonSchema {
  const json = z.toJSONSchema(schema, {
    io: 'input',
    unrepresentable: 'any',
    override: (ctx) => {
      const def = ctx.zodSchema._zod.def as { type: string; in?: z.ZodType; out?: z.ZodType };
      if (def.type === 'pipe' && def.in?._zod.def.type === 'transform' && def.out !== undefined) {
        const { $schema: _ignored, ...out } = z.toJSONSchema(def.out) as JsonSchema;
        Object.assign(ctx.jsonSchema, out);
      }
    },
  }) as JsonSchema;
  const { $schema: _ignored, ...rest } = json;
  return rest;
}

const STATUS_TEXT: Record<number, string> = { 200: 'OK', 201: 'Created', 404: 'Not found', 409: 'Conflict' };

function parameters(where: 'path' | 'query' | 'header', schema: z.ZodObject | undefined): JsonSchema[] {
  return Object.entries(schema?.shape ?? {}).map(([name, field]) => ({
    name,
    in: where,
    required: where === 'path' || !(field as z.ZodType).safeParse(undefined).success,
    schema: toSchema(field as z.ZodType),
  }));
}

function response(status: number, value: z.ZodType | RawContent): JsonSchema {
  if (value instanceof z.ZodType) {
    return { description: STATUS_TEXT[status] ?? String(status), content: { 'application/json': { schema: toSchema(value) } } };
  }

  return value.contentType === undefined
    ? { description: value.description }
    : { description: value.description, content: { [value.contentType]: { schema: value.contentType.startsWith('text/') ? { type: 'string' } : { type: 'string', format: 'binary' } } } };
}

function requestBody(contract: RouteContract): JsonSchema | undefined {
  if (contract.body !== undefined) {
    return { required: true, content: { 'application/json': { schema: toSchema(contract.body) } } };
  }

  return contract.form === undefined
    ? undefined
    : { required: true, content: { 'multipart/form-data': { schema: toSchema(contract.form) } } };
}

// Path, query and header values always arrive as strings, and path params are always
// present: an input that accepts any string (and, for query/headers, absence) can
// never answer 400.
function canReject(schema: z.ZodObject | undefined, alwaysPresent: boolean): boolean {
  if (schema === undefined) {
    return false;
  }

  const anyStrings = Object.fromEntries(Object.keys(schema.shape).map((k) => [k, 'x']));
  return !schema.safeParse(anyStrings).success || (!alwaysPresent && !schema.safeParse({}).success);
}

/**
 * The errors route() itself produces: 401 always, 400 when an input can fail
 * validation, 404 when it runs the note scope check. Any other 404 is declared by the
 * route in its own `responses`.
 */
function standardErrors(contract: RouteContract): Record<number, JsonSchema> {
  const error = (description: string) => ({ description, content: { 'application/json': { schema: toSchema(ErrorSchema) } } });
  const errors: Record<number, JsonSchema> = { 401: error('Missing or invalid key') };
  if (contract.body !== undefined || contract.form !== undefined || canReject(contract.params, true) || canReject(contract.query, false) || canReject(contract.headers, false)) {
    errors[400] = error('Invalid input');
  }

  if (contract.scopedNote !== undefined) {
    errors[404] = error('Not found or outside the tag scope');
  }

  return errors;
}

export function operationDoc(contract: RouteContract): JsonSchema {
  const params = [
    ...parameters('path', contract.params),
    ...parameters('query', contract.query),
    ...parameters('header', contract.headers),
  ];
  const body = requestBody(contract);
  const declared = Object.fromEntries(Object.entries(contract.responses).map(([s, v]) => [s, response(Number(s), v)]));
  return {
    summary: contract.summary,
    ...(contract.description !== undefined && { description: contract.description }),
    ...(params.length > 0 && { parameters: params }),
    ...(body !== undefined && { requestBody: body }),
    // Standard errors last: the scope 404 must not be replaced by a route's plain 404.
    responses: { ...declared, ...(hasEtag(contract) && { 304: { description: NOT_MODIFIED_DESCRIPTION } }), ...standardErrors(contract) },
  };
}
