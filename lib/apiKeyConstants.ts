import type { ApiOperation, AuthVia } from './types';

// --- API key (external clients such as Claude) ---
// All three values are hand-set configuration and live in the container env
// (docker-compose.yml → the NAS-side .env). App-generated state stays in
// NOTES_ROOT/.auth/. An unset or too-short key switches the feature off.
export const API_KEY_ENV = 'NOTIZEN_API_KEY';
export const API_USER_ENV = 'NOTIZEN_API_USER';
export const API_TAG_SCOPE_ENV = 'NOTIZEN_API_TAG_SCOPE';
export const API_KEY_MIN_LENGTH = 32;
// The auth scheme is case-insensitive (RFC 7235): `bearer` counts as well.
export const BEARER_SCHEME_RE = /^bearer\s+/i;

export const AUTH_VIA = {
  COOKIE: 'cookie',
  API_KEY: 'apiKey',
} as const satisfies Record<string, AuthVia>;

// The API-key surface. Read only by lib/apiSurface.test.ts, not at runtime:
// access is granted by the handlers that call getApiSession (lib/auth.ts), and
// lib/openapi*.ts documents the operations. The test keeps this list, those
// handlers and the spec in step with the route files.
export const API_KEY_OPERATIONS: readonly ApiOperation[] = [
  { method: 'GET', path: '/api/notes' },
  { method: 'POST', path: '/api/notes' },
  { method: 'GET', path: '/api/notes/search' },
  { method: 'GET', path: '/api/notes/{id}' },
  { method: 'PUT', path: '/api/notes/{id}' },
  { method: 'DELETE', path: '/api/notes/{id}' },
  { method: 'GET', path: '/api/notes/{id}/attachments' },
  { method: 'POST', path: '/api/notes/{id}/attachments' },
  { method: 'GET', path: '/api/notes/{id}/attachments/{attId}/download' },
  { method: 'GET', path: '/api/todos' },
  { method: 'POST', path: '/api/todos' },
  { method: 'GET', path: '/api/todos/{id}' },
  { method: 'PUT', path: '/api/todos/{id}' },
  { method: 'DELETE', path: '/api/todos/{id}' },
  { method: 'GET', path: '/api/trash' },
  { method: 'POST', path: '/api/trash/{type}/{id}/restore' },
  { method: 'GET', path: '/api/openapi.json' },
];

// Every other API route method, each with the reason the key must not reach it.
// A new route has to land in one of the two lists — the surface test fails until
// that decision is made.
export const API_KEY_EXCLUDED_OPERATIONS: readonly (ApiOperation & { reason: string })[] = [
  { method: 'POST', path: '/api/health', reason: 'public path, no auth' },
  { method: 'GET', path: '/api/user/settings', reason: 'user settings stay with the app' },
  { method: 'PUT', path: '/api/user/settings', reason: 'user settings stay with the app' },
  { method: 'DELETE', path: '/api/trash/{type}/{id}', reason: 'permanent delete is irreversible' },
  { method: 'DELETE', path: '/api/trash/{type}', reason: 'emptying the trash is irreversible' },
  {
    method: 'DELETE',
    path: '/api/notes/{id}/attachments/{attId}',
    reason: 'deletes the file permanently, irreversible',
  },
];
