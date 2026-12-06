import type { AuthVia } from './types';

// --- API key (external clients such as Claude) ---
// All three values are hand-set configuration and live in the container env
// (docker-compose.yml → the NAS-side .env). App-generated state stays in
// NOTES_ROOT/.auth/. An unset or too-short key switches the feature off.
export const API_KEY_ENV = 'NOTIZEN_API_KEY';
export const API_USER_ENV = 'NOTIZEN_API_USER';
export const API_TAG_SCOPE_ENV = 'NOTIZEN_API_TAG_SCOPE';
export const API_KEY_MIN_LENGTH = 32;
// info.version of the API description; part of its ETag (lib/apiEtag.ts).
export const API_VERSION = '1';
// Conditional GET on the description routes: unchanged → 304 (lib/apiEtag.ts).
export const IF_NONE_MATCH = 'If-None-Match';
// The auth scheme is case-insensitive (RFC 7235): `bearer` counts as well.
export const BEARER_SCHEME_RE = /^bearer\s+/i;

export const AUTH_VIA = {
  COOKIE: 'cookie',
  API_KEY: 'apiKey',
} as const satisfies Record<string, AuthVia>;
