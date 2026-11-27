import { API_KEY_ENV, API_KEY_MIN_LENGTH, API_USER_ENV } from './apiKeyConstants';

// The only statement of "API key access is configured". Pure env read — no
// filesystem, no Next — so lib/apiKey.ts (request auth) and lib/apiScope.ts (the
// sidebar's scope highlight) cannot drift apart on it.

export interface ApiKeyConfig {
  key: string;
  // Not checked against the user store here; resolveApiKeyUser does that.
  username: string;
}

/** Key and user from the env, or null while key access is off (unset or too short key). */
export function getApiKeyConfig(): ApiKeyConfig | null {
  const key = process.env[API_KEY_ENV] ?? '';
  if (key.length < API_KEY_MIN_LENGTH) {
    return null;
  }

  return { key, username: process.env[API_USER_ENV] ?? '' };
}
