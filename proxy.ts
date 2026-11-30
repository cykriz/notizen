import { NextResponse, type NextRequest } from 'next/server';
import { AUTH_COOKIE_NAME, OFFLINE_PATH, SHARE_CACHE_CONTROL, SHARE_PATH_PREFIX } from '@/lib/constants';
import { LOGIN_PATH, SETUP_PATH } from '@/lib/pathConstants';
import { isAuthEnabled } from '@/lib/users';
import { resolveRequestAuth } from '@/lib/requestAuth';
import { AUTH_VIA } from '@/lib/apiKeyConstants';
import { PAPERLESS_API_PREFIX } from '@/lib/paperlessConstants';

const PUBLIC_PREFIXES = [
  LOGIN_PATH,
  SETUP_PATH,
  '/_next/',
  '/serwist/',
  '/manifest.webmanifest',
  '/icons/',
  '/api/health',
  OFFLINE_PATH,
  '/favicon.ico',
  SHARE_PATH_PREFIX,
];

function isApiPath(pathname: string): boolean {
  return pathname.startsWith('/api/');
}

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isPublicPath(pathname)) {
    if (pathname.startsWith(SHARE_PATH_PREFIX)) {
      // Verified on Next 16.1.6 (2026-04-26): mutating headers on the
      // NextResponse.next() return value DOES propagate to the HTTP response
      // sent to the client (covered by the "share page response carries
      // Cache-Control" e2e test in share-note.spec.ts).
      // Token validity is checked downstream — invalid/expired tokens fall
      // through to the page's `notFound()`, which renders app/share/not-found.tsx
      // with status 404.
      const response = NextResponse.next();
      response.headers.set('Cache-Control', SHARE_CACHE_CONTROL);
      return response;
    }

    return NextResponse.next();
  }

  const hasUsers = await isAuthEnabled();

  if (!hasUsers) {
    if (isApiPath(pathname)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    return NextResponse.redirect(new URL(SETUP_PATH, request.url));
  }

  // One decision shared with lib/auth.ts (see lib/requestAuth.ts): a Bearer key
  // wins over the cookie. Whether a handler accepts the key is the handler's
  // opt-in (getApiSession); the proxy only keeps the key off pages, so a page
  // hit with a key redirects to /login instead of erroring in the cookie-only layout.
  const identity = await resolveRequestAuth(
    request.headers.get('authorization'),
    request.cookies.get(AUTH_COOKIE_NAME)?.value,
  );
  if (identity === null) {
    return deny(request);
  }

  if (identity.via === AUTH_VIA.API_KEY && !isApiPath(pathname)) {
    return deny(request);
  }

  const response = NextResponse.next();
  // No browser-side copy of a paperless document, JSON or file: route() handlers
  // cannot set headers, so the one place for the whole prefix is here (same
  // header-on-next() mechanism as the share path above).
  if (pathname.startsWith(PAPERLESS_API_PREFIX)) {
    response.headers.set('Cache-Control', 'no-store');
  }

  return response;
}

function deny(request: NextRequest): NextResponse {
  if (isApiPath(request.nextUrl.pathname)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return NextResponse.redirect(new URL(LOGIN_PATH, request.url));
}

export const config = {
  matcher: ['/((?!_next/static|_next/image).*)'],
};
