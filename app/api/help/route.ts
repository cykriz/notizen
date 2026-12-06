import { rawRoute } from '@/lib/apiRoute';
import { EtagHeaders } from '@/lib/apiSchemas';
import { getApiTagScope } from '@/lib/apiScope';
import { buildOpenApiSpec } from '@/lib/openapi';
import { renderCompact } from '@/lib/openapiCompact';

// The compact text view of GET /api/openapi.json, rendered from the same document
// (lib/openapiCompact.ts) — what an API client reads first (see the notizen-api skill).
export const GET = rawRoute({
  access: 'key',
  summary: 'This API as compact text — read this first',
  description:
    'Generated from GET /api/openapi.json and complete: one line per operation '
    + '(METHOD path | summary | parameters name:in, * = required | body fields name:type, * = required | status codes), '
    + 'then its description; shared shapes under "Schemas".',
  headers: EtagHeaders,
  responses: { 200: { contentType: 'text/plain', description: 'The compact description' } },
}, () => Promise.resolve(new Response(renderCompact(buildOpenApiSpec(getApiTagScope())), {
  headers: { 'Content-Type': 'text/plain; charset=utf-8' },
})));
