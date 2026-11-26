import { AUTH_VIA, BEARER_SCHEME_RE } from './apiKeyConstants';
import { resolveApiKeyUser } from './apiKey';
import { verifySessionCookie } from './sessionCookie';
import { getUser, getPasswordHashPrefix } from './users';
import type { AuthIdentity } from './types';

async function resolveCookie(cookieValue: string): Promise<string | null> {
  const session = await verifySessionCookie(cookieValue);
  if (!session) {
    return null;
  }

  const user = await getUser(session.username);
  if (!user || getPasswordHashPrefix(user.hash) !== session.phash) {
    return null;
  }

  return session.username;
}

/**
 * The one auth decision for proxy.ts and lib/auth.ts, so the two layers cannot
 * disagree. A `Bearer` Authorization header means key-only — the cookie is then
 * ignored. Any other Authorization header (e.g. `Basic` from a reverse proxy) is
 * ignored and the session cookie decides.
 *
 * Free of Next imports on purpose: the proxy and bun tests load it directly.
 */
export async function resolveRequestAuth(
  authorizationHeader: string | null,
  cookieValue: string | undefined,
): Promise<AuthIdentity | null> {
  const scheme = authorizationHeader === null ? null : BEARER_SCHEME_RE.exec(authorizationHeader);
  if (authorizationHeader !== null && scheme !== null) {
    const token = authorizationHeader.slice(scheme[0].length).trim();
    const username = token === '' ? null : await resolveApiKeyUser(token);
    return username === null ? null : { username, via: AUTH_VIA.API_KEY };
  }

  if (cookieValue === undefined) {
    return null;
  }

  const username = await resolveCookie(cookieValue);
  return username === null ? null : { username, via: AUTH_VIA.COOKIE };
}
