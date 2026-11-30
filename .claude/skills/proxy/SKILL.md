---
name: proxy
description: Auth system, proxy (middleware) layer, session cookies, user management, login/setup flow, and public paths. Use when modifying authentication, adding protected routes, or changing the proxy logic.
---

## Proxy (`proxy.ts`)

Next.js 16 renamed middleware to proxy. The file exports `proxy(request)` and a `config` with matcher. No route segment configs allowed (`export const runtime` etc.) — proxy always runs on Node.js.

- **Public paths** (bypass auth): `/login`, `/setup`, `/_next/`, `/serwist/`, `/manifest.webmanifest`, `/icons/`, `/api/health`, `/offline`, `/favicon.ico`, `/share/`
- Static files needed before login (PWA/touch icons — iOS fetches them on "Add to Home Screen" without a session) must live in `public/icons/`; anything else in the `public/` root (except `/manifest.webmanifest`, listed by name) is behind auth. Guarded by `e2e/tests/pwa-icons.spec.ts`
- Responses under `/share/` additionally get `Cache-Control: private, max-age=0, must-revalidate` so revocation/expiry take effect immediately
- Authenticated responses under `/api/paperless/` (`PAPERLESS_API_PREFIX`) get `Cache-Control: no-store` — no browser-side copy of a paperless document; `route()` handlers cannot set headers, so the proxy is the one place for the whole prefix
- **No users configured** → redirect to `/setup` (API routes get 401)
- **Auth decision** → `resolveRequestAuth(authorizationHeader, cookie)` (`lib/requestAuth.ts`), the same function `lib/auth.ts` uses, so proxy and handlers cannot disagree. A `Bearer` header means key-only (the cookie is ignored); any other `Authorization` header is ignored and the cookie decides (signature + expiry + user + password-hash prefix)
- **No/invalid credential** → redirect to `/login` (API routes get 401)
- **API key on a page** (outside `/api/`) → redirect to `/login`. Whether an API handler accepts the key is the handler's opt-in (`access: 'key'` in its `route()` contract), not the proxy's

## Session Cookies (`lib/sessionCookie.ts`)

HMAC-SHA256 signed cookies. Format: `base64url(payload).base64url(signature)`. The module is free of Next imports so the proxy, `lib/requestAuth.ts` and bun tests can load it.

Payload: `{ sub: username, phash: passwordHashPrefix, exp: unixTimestamp }`

| Function | Purpose |
|---|---|
| `createSessionCookie(username, hash)` | Create signed cookie (`lib/sessionCookie.ts`) |
| `verifySessionCookie(cookie)` | Verify signature + expiry → `SessionData \| null` (`lib/sessionCookie.ts`) |
| `resolveRequestAuth(header, cookie)` | The one auth decision → `{ username, via } \| null` (`lib/requestAuth.ts`) |
| `getSessionUsername()` | Cookie-only, from `next/headers` (`lib/auth.ts`) |
| `getUserSession()` / `getUserDataDir()` | Cookie-only `{ root, username }` / root; throw `UnauthorizedError` or `NoUsersConfiguredError` |
| `getApiSession()` | Cookie **or** API key → `{ root, username, via }`. Called by `route()` for `access: 'key'` (`lib/apiRoute.ts`); the key surface is pinned in `lib/apiContract.test.ts` |
| `requireAuth()` / `requireAuthSession()` | Cookie-only, redirect to `/login` on auth errors only; non-auth errors propagate to the nearest error boundary |

Secret stored at `NOTES_ROOT/.auth/secret.key` (auto-generated on first use).

## API Key (`lib/apiKey.ts`)

`resolveApiKeyUser(token)` compares SHA-256 digests with `timingSafeEqual` against `NOTIZEN_API_KEY` and maps to `NOTIZEN_API_USER`. Both, plus the tag scope `NOTIZEN_API_TAG_SCOPE`, are hand-set container env (NAS `.env` → `docker-compose.yml`); unset or shorter than 32 characters = off, and a set-but-unusable configuration logs instead of failing silently. Revocation: change the env and `docker compose up -d`. Scope and the key surface: `architecture` › `routes.md` § API contract.

## User Management (`lib/users.ts`)

Users stored in `NOTES_ROOT/.auth/users.json`. Passwords hashed with scrypt.

Passwords must be at least `PASSWORD_MIN_LENGTH` (8) characters. Enforced inside `createUser`/`changePassword`, so every caller is covered; the CLI additionally pre-checks it in `promptNewPassword` so an invisible password is not rejected only after being typed twice — `verifyPassword` does **not** apply it, so a pre-existing shorter password still logs in and can be changed. `SCRYPT_N` cannot be raised on its own: the stored hash does not encode its parameters (see the comment in `lib/users.ts`).

| Function | Purpose |
|---|---|
| `isAuthEnabled()` | True if any users exist (10s cache) |
| `getUser(username)` | Lookup by username |
| `createUser(username, password)` | Add user + create data dir |
| `removeUser(username)` | Remove user |
| `changePassword(username, password)` | Update password hash |
| `verifyPassword(username, password)` | Verify credentials (timing-safe) |
| `getPasswordHashPrefix(hash)` | `HASH_PREFIX_LEN` chars — reaches into the salt, never the hash (session binding) |

CLI: `bun run scripts/manage-users.ts` (add/remove/passwd/list/migrate). Password entry lives in `scripts/promptPassword.ts` — no echo. Whether a human is present is decided in one place, `isInteractive()` in the same file. On a TTY: raw mode, key by key; the confirmation prompt around it lives one level up in `scripts/manage-users.ts` › `promptNewPassword` (`CONFIRM_ATTEMPTS` tries). On a pipe: a direct `Bun.stdin` read taking the first line, deliberately **not** readline, which drops a final line without a trailing newline; the prompt is suppressed there so it cannot pollute a script's stdout. Rejects `PasswordPromptAborted` on Ctrl-C/Ctrl-D/EOF, which the CLI reports as exit 130. Key handling is unit-tested in `scripts/promptPassword.test.ts`.

## Auth Constants (`lib/constants.ts`)

```
AUTH_COOKIE_NAME = 'notizen-session'
AUTH_COOKIE_MAX_AGE = 7 days
AUTH_DIR = '.auth'
USERS_FILE = 'users.json'
AUTH_SECRET_FILE = 'secret.key'
USERS_DATA_DIR = 'users'
```

## Pages

- `app/login/page.tsx` — login form (client component), clears localStorage + SW caches on mount
- `app/login/actions.ts` — `loginAction` (there is no logout action: a session ends by its cookie expiring or being cleared). Throttling is delegated to `lib/loginRateLimit.ts` (`MAX_ATTEMPTS` 5 per `WINDOW_MS` 60s per username, at most `MAX_TRACKED` 1000 names). That module holds the eviction policy — lowest counter first, locked-out entries never evicted — because the key is attacker-chosen; the reasoning and its tests are there, not in the action
- `app/setup/page.tsx` — setup instructions (shown when no users exist)
- `app/(app)/layout.tsx` — calls `getUserDataDir()`, catches errors to redirect

## Per-User Data Isolation

Each user's data lives at `NOTES_ROOT/users/<username>/`. The `getUserDataDir()` function returns this path for the authenticated user, and all fs helpers use it as the root.
