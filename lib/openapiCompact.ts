import { RESPONSE_REF, SCHEMA_REF } from './openapiDedupe';
import type { JsonSchema } from './openapiHelpers';

// The compact text view of the API (GET /api/help): rendered from the served spec
// (lib/openapi.ts), never written by hand. One line per operation —
// METHOD path | summary | parameters | body fields | status codes — then its
// description verbatim; shared shapes once under "## Schemas". Every description of
// the full spec must reappear here (lib/openapiCompact.test.ts). Validation details
// (lengths, ranges, patterns) stay in the full spec.

export interface CompactSpec {
  info: { title: string; version: string; description: string };
  paths: Record<string, Record<string, JsonSchema>>;
  components: JsonSchema;
}

export const COMPACT_HEADINGS = { operations: '## Operations', schemas: '## Schemas' } as const;
const JSON_TYPE = 'application/json';

interface Schema {
  $ref?: string;
  anyOf?: Schema[];
  enum?: unknown[];
  const?: unknown;
  type?: string | string[];
  format?: string;
  items?: Schema;
  properties?: Record<string, Schema>;
  required?: string[];
  description?: string;
}

type Content = Record<string, { schema: Schema }>;
interface Parameter { name: string; in: string; required: boolean; schema: Schema }
interface Response { description: string; content?: Content; $ref?: string }

function note(schema: Schema): string {
  return schema.description === undefined ? '' : ` (${schema.description})`;
}

function grouped(expr: string): string {
  return /[\s|]/.test(expr) ? `(${expr})` : expr;
}

function fields(schema: Schema): string {
  const required = schema.required ?? [];
  return Object.entries(schema.properties ?? {})
    .map(([name, field]) => `${name}:${baseType(field)}${required.includes(name) ? '*' : ''}${note(field)}`)
    .join(', ');
}

function baseType(schema: Schema): string {
  if (schema.$ref !== undefined) {
    return schema.$ref.replace(SCHEMA_REF, '');
  }

  if (schema.anyOf !== undefined) {
    // `|` without spaces: " | " separates the columns of an operation line.
    return schema.anyOf.map(typeExpr).join('|');
  }

  if (schema.enum !== undefined) {
    return schema.enum.map((value) => JSON.stringify(value)).join('|');
  }

  if ('const' in schema) {
    return JSON.stringify(schema.const);
  }

  if (schema.type === 'array' && schema.items !== undefined) {
    return `${grouped(typeExpr(schema.items))}[]`;
  }

  if (schema.properties !== undefined) {
    return `{${fields(schema)}}`;
  }

  if (schema.format === 'binary' || schema.format === 'uuid') {
    return schema.format;
  }

  return Array.isArray(schema.type) ? schema.type.join('|') : schema.type ?? 'any';
}

/** One schema as a short type expression; its description stays attached. */
function typeExpr(schema: Schema): string {
  return baseType(schema) + note(schema);
}

function contentExpr(content: Content): string {
  return Object.entries(content)
    .map(([type, { schema }]) => typeExpr(schema) + (type === JSON_TYPE ? '' : ` [${type}]`))
    .join(' or ');
}

function parameter(param: Parameter): string {
  return `${param.name}:${param.in}${param.required ? '*' : ''} ${baseType(param.schema)}${note(param.schema)}`;
}

function body(requestBody: { content: Content } | undefined): string {
  if (requestBody === undefined) {
    return '-';
  }

  return Object.entries(requestBody.content)
    .map(([type, { schema }]) => (type === JSON_TYPE ? '' : `${type} `) + (schema.properties === undefined ? typeExpr(schema) : fields(schema)))
    .join(' or ');
}

function statuses(responses: Record<string, Response>, components: JsonSchema): string {
  const shared = (components.responses ?? {}) as Record<string, Response>;
  return Object.entries(responses).map(([status, value]) => {
    const response = value.$ref === undefined ? value : shared[value.$ref.replace(RESPONSE_REF, '')];
    const text = response.description === status ? '' : ` ${response.description}`;
    return `${status}${text}${response.content === undefined ? '' : `: ${contentExpr(response.content)}`}`;
  }).join('; ');
}

function operation(method: string, path: string, op: JsonSchema, components: JsonSchema): string {
  const params = (op.parameters ?? []) as Parameter[];
  const line = [
    `${method.toUpperCase()} ${path}`,
    op.summary as string,
    params.length === 0 ? '-' : params.map(parameter).join(', '),
    body(op.requestBody as { content: Content } | undefined),
    statuses(op.responses as Record<string, Response>, components),
  ].join(' | ');
  return op.description === undefined ? line : `${line}\n${op.description as string}`;
}

export function renderCompact(spec: CompactSpec): string {
  const operations = Object.entries(spec.paths).flatMap(([path, ops]) =>
    Object.entries(ops).map(([method, op]) => operation(method, path, op, spec.components)));
  const schemas = Object.entries((spec.components.schemas ?? {}) as Record<string, Schema>)
    .map(([name, schema]) => `${name} = ${typeExpr(schema)}`);
  return `${[
    `# ${spec.info.title} v${spec.info.version}`,
    spec.info.description,
    COMPACT_HEADINGS.operations,
    operations.join('\n\n'),
    COMPACT_HEADINGS.schemas,
    schemas.join('\n'),
  ].join('\n\n')  }\n`;
}
