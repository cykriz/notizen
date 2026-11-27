import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { userRootFor } from './fsHelpers';
import { AUTH_COOKIE_NAME } from './constants';
import { LOGIN_PATH, SETUP_PATH } from './pathConstants';
import { isAuthEnabled } from './users';
import { resolveRequestAuth } from './requestAuth';
import type { AuthVia } from './types';

// Cookie signing lives in lib/sessionCookie.ts (Next-free); this module only
// reads the request-bound cookie/header and maps the result onto sessions.

/** The signed-in user from the session cookie only. Never accepts the API key. */
export async function getSessionUsername(): Promise<string | null> {
  const enabled = await isAuthEnabled();
  if (!enabled) {
    return null;
  }

  const cookieStore = await cookies();
  const identity = await resolveRequestAuth(null, cookieStore.get(AUTH_COOKIE_NAME)?.value);
  return identity?.username ?? null;
}

export class UnauthorizedError extends Error {
  constructor() {
    super('Unauthorized');
    this.name = 'UnauthorizedError';
  }
}

export class NoUsersConfiguredError extends Error {
  constructor() {
    super('No users configured');
    this.name = 'NoUsersConfiguredError';
  }
}

async function throwUnauthenticated(): Promise<never> {
  if (await isAuthEnabled()) {
    throw new UnauthorizedError();
  }

  throw new NoUsersConfiguredError();
}

/** Cookie-only session. Pages, server actions and `access: 'cookie'` API routes use this. */
export async function getUserSession(): Promise<{ root: string; username: string }> {
  const username = await getSessionUsername();
  if (username !== null) {
    return { root: userRootFor(username), username };
  }

  return await throwUnauthenticated();
}

export interface ApiSession {
  root: string;
  username: string;
  via: AuthVia;
}

/**
 * Session for the API-key surface: cookie OR `Bearer` key. Opt-in — route()
 * (lib/apiRoute.ts) calls it only for `access: 'key'`, pinned by
 * lib/apiContract.test.ts; everything else stays cookie-only via getUserSession.
 */
export async function getApiSession(): Promise<ApiSession> {
  if (await isAuthEnabled()) {
    const [headerStore, cookieStore] = await Promise.all([headers(), cookies()]);
    const identity = await resolveRequestAuth(
      headerStore.get('authorization'),
      cookieStore.get(AUTH_COOKIE_NAME)?.value,
    );
    if (identity !== null) {
      return { root: userRootFor(identity.username), ...identity };
    }
  }

  return await throwUnauthenticated();
}

export async function getUserDataDir(): Promise<string> {
  return (await getUserSession()).root;
}

/** getUserSession with redirect to /login (or /setup if no users exist) on
 *  auth failure. Non-auth errors (e.g. transient I/O) propagate to the
 *  nearest error boundary. */
export async function requireAuthSession(): Promise<{ root: string; username: string }> {
  try {
    return await getUserSession();
  } catch (err) {
    if (err instanceof NoUsersConfiguredError) {
      redirect(SETUP_PATH);
    }

    if (err instanceof UnauthorizedError) {
      redirect(LOGIN_PATH);
    }

    throw err;
  }
}

export async function requireAuth(): Promise<string> {
  return (await requireAuthSession()).root;
}

export { isAuthEnabled } from './users';
