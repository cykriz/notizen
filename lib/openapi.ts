import { NOTE_PATHS } from './openapiNotes';
import { TODO_PATHS } from './openapiTodos';
import { jsonResponse, type PathDocs } from './openapiHelpers';

// The OpenAPI 3.1 document of the API-key surface (GET /api/openapi.json). It
// documents exactly API_KEY_OPERATIONS — lib/apiSurface.test.ts enforces that.

export const SPEC_PATHS: PathDocs = {
  ...NOTE_PATHS,
  ...TODO_PATHS,
  '/api/openapi.json': {
    get: { summary: 'This document', responses: { 200: jsonResponse('OpenAPI 3.1 document') } },
  },
};

function describeScope(scope: string): string {
  const scopeLine =
    scope === ''
      ? 'No tag scope is configured: notes are not accessible with this key.'
      : `Tag scope: "${scope}". Only notes with a tag on or under "${scope}" are visible; `
        + `writes without such a tag get "${scope}" added. Notes outside the scope answer 404.`;
  return [
    'Notes and todos of a personal notes app. Authenticate with `Authorization: Bearer <key>`.',
    scopeLine,
    'Todos are not scoped. Tags are hierarchical and slash-separated.',
    'Permanent deletes (trash, attachments) are not available with a key.',
  ].join('\n\n');
}

export function buildOpenApiSpec(scope: string): Record<string, unknown> {
  return {
    openapi: '3.1.0',
    info: { title: 'Notizen API', version: '1', description: describeScope(scope) },
    components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } },
    security: [{ bearer: [] }],
    paths: SPEC_PATHS,
  };
}
