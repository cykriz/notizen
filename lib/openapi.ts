import { API_VERSION } from './apiKeyConstants';
import { API_ROUTES } from './apiManifest';
import { getContract, HTTP_METHODS } from './apiRoute';
import { dedupe } from './openapiDedupe';
import { operationDoc, type JsonSchema } from './openapiHelpers';

// The OpenAPI 3.1 document of the API-key surface (GET /api/openapi.json), built
// from the route() contracts: exactly the operations declared `access: 'key'`.

function describeScope(scope: string): string {
  const scopeLine =
    scope === ''
      ? 'No tag scope is configured: notes are not accessible with this key.'
      : `Tag scope: "${scope}". Only notes with a tag on or under "${scope}" are visible. `
        + 'Every tag the key assigns is placed under the scope; tags a note already carries stay unchanged '
        + `(e.g. "privat/x" becomes "${scope}/privat/x"); a note left without a tag in scope gets "${scope}" added. `
        + 'Notes outside the scope answer 404.';
  return [
    'Notes and todos of a personal notes app. Authenticate with `Authorization: Bearer <key>`.',
    scopeLine,
    'Todos are not scoped. Tags are hierarchical and slash-separated.',
    'Permanent deletes (trash, attachments) are not available with a key.',
    'Scanned documents (/api/paperless/…) are a live passthrough to paperless-ngx — reads plus one upload: not tag-scoped, '
      + 'visibility is governed by the paperless token; nothing is stored. They answer 503 while not configured — tell the user, do not retry.',
  ].join('\n\n');
}

function keyPaths(): Record<string, Record<string, JsonSchema>> {
  const paths: Record<string, Record<string, JsonSchema>> = {};
  for (const [path, module] of Object.entries(API_ROUTES)) {
    for (const method of HTTP_METHODS) {
      const contract = getContract(module[method]);
      if (contract?.access === 'key') {
        paths[path] = { ...paths[path], [method.toLowerCase()]: operationDoc(contract) };
      }
    }
  }

  return paths;
}

/** Every schema written out in place — the reference document dedupe() must reproduce. */
export function buildInlineSpec(scope: string) {
  return {
    openapi: '3.1.0',
    info: { title: 'Notizen API', version: API_VERSION, description: describeScope(scope) },
    components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } } as JsonSchema,
    security: [{ bearer: [] }],
    paths: keyPaths(),
  };
}

/** What GET /api/openapi.json serves: the inline spec with repeated shapes as $refs. */
export function buildOpenApiSpec(scope: string): ReturnType<typeof buildInlineSpec> {
  return dedupe(buildInlineSpec(scope));
}
