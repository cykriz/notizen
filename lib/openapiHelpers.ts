import { z } from 'zod';

// Small builders for the OpenAPI 3.1 document (lib/openapi.ts). Bodies come from
// the same zod schemas the routes validate with, so the spec cannot drift.

export type JsonSchema = Record<string, unknown>;

export interface OperationDoc {
  summary: string;
  description?: string;
  parameters?: JsonSchema[];
  requestBody?: JsonSchema;
  responses: Record<string, JsonSchema>;
}

export type PathDocs = Record<string, Partial<Record<'get' | 'post' | 'put' | 'patch' | 'delete', OperationDoc>>>;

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

export function jsonBody(schema: z.ZodType): JsonSchema {
  return { required: true, content: { 'application/json': { schema: toSchema(schema) } } };
}

export function jsonResponse(description: string, schema?: z.ZodType): JsonSchema {
  return schema === undefined
    ? { description }
    : { description, content: { 'application/json': { schema: toSchema(schema) } } };
}

/** One `in: path` parameter per `{name}` segment of the template. */
export function pathParams(path: string): JsonSchema[] {
  return [...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
    name,
    in: 'path',
    required: true,
    schema: { type: 'string' },
  }));
}

export const ERROR_RESPONSES: Record<string, JsonSchema> = {
  400: { description: 'Invalid input — body is `{ error }`' },
  401: { description: 'Missing or invalid key' },
  404: { description: 'Not found or outside the tag scope' },
};

// Todos are not tag-scoped, so their 404 only ever means "not found".
export const TODO_ERROR_RESPONSES: Record<string, JsonSchema> = {
  ...ERROR_RESPONSES,
  404: { description: 'Not found' },
};
