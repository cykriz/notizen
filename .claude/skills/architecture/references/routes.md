# Architecture — API Routes & Server Actions

Reference of the `architecture` skill. Loaded for changes to `app/api/**`, `app/share/**`, `*Actions.ts`, and the API-contract modules under `lib/` (see the routing table in `SKILL.md`).

## API Routes

```
app/api/notes/route.ts              → GET, POST
app/api/notes/search/route.ts       → GET (?q=&tag=&limit= — full-text, short hits; lib/noteSearch.ts)
app/api/notes/[id]/route.ts         → GET, PUT, DELETE
app/api/notes/[id]/attachments/     → GET, POST
app/api/notes/[id]/attachments/[attId]/ → DELETE
app/api/notes/[id]/attachments/[attId]/download/ → GET
app/api/todos/route.ts              → GET, POST
app/api/todos/[id]/route.ts         → GET, PUT, DELETE
app/api/trash/route.ts              → GET (notes + todos in one payload)
app/api/trash/[type]/route.ts       → DELETE (empty one kind)
app/api/trash/[type]/[id]/route.ts  → DELETE (purge one item)
app/api/trash/[type]/[id]/restore/route.ts → POST
app/api/user/settings/route.ts      → GET, PUT
app/api/openapi.json/route.ts       → GET (OpenAPI 3.1 of the API-key surface; lib/openapi.ts)
app/api/health/route.ts              → POST (not GET — the SW only caches GET, so POST is what keeps the probe off the cache)
app/serwist/[...path]/route.ts       → service worker (NOT under app/api/ — it is a public prefix in `proxy.ts`)
```

Public share routes (bypass proxy auth, registered in `proxy.ts` `PUBLIC_PREFIXES`; the proxy also sets `Cache-Control: private, max-age=0, must-revalidate` so revocation/expiry take effect immediately):

```
app/share/[token]/page.tsx                              → GET (read-only note view)
app/share/[token]/attachments/[attId]/route.ts          → GET (read-only attachment download)
```

A valid share token grants read access to the shared note AND every attachment of that note (not only attIds referenced in the markdown body). attIds are 8 hex chars and only resolvable in the context of the share's note — the 256-bit token is the real gate.

- NextRequest/NextResponse, Zod validation on every route that takes a JSON body
- Error shape: `{ error: string }`

## API contract (API key + OpenAPI)

The API key (`Authorization: Bearer`) reaches exactly `API_KEY_OPERATIONS` in `lib/apiKeyConstants.ts`; every other route method is listed in `API_KEY_EXCLUDED_OPERATIONS` with a reason. Access is **opt-in per handler**: key routes take their session from `getApiSession` (`lib/auth.ts`) or the `{id}` helpers in `lib/apiSession.ts`; everything else uses the cookie-only `getUserSession`. `lib/apiSurface.test.ts` keeps route files, both lists and the spec in step.

- `lib/apiSchemas.ts` — request bodies of the key routes (routes and spec import them) plus the derived 409 shapes `NoteConflictSchema` / `TodoConflictSchema`
- `lib/apiScope.ts` — tag scope, pure: `getApiTagScope`, `isNoteInScope` (the only scope predicate; empty scope = nothing), `filterNotesForCtx`, `scopeNoteInput` (normalizes key-written tags, adds the scope tag, rejects a key POST with `id`)
- `lib/apiSession.ts` — `getNoteSession` / `getTrashedNoteSession`: the only source of `root` for `{id}` note routes, so for a key request the scope check runs before `checkConflict` (whose 409 carries the full note). Out of scope and not found are the same 404. Cookie requests take the old path unchanged
- `lib/openapi.ts` (+ `openapiNotes.ts`, `openapiTodos.ts`, `openapiHelpers.ts`) — the document; `info.description` names the active scope
- `lib/apiSurface.ts` — `compareApiSurface`, pure; the test reads `app/api/**/route.ts` as text
- `lib/noteSearch.ts` (+ `noteSearchConstants.ts`) — `searchNotes`, exact substring search with snippet; deliberately separate from the palette's fuzzy `rankByQuery`

**Review rule — a diff touching the files above or `app/api/**` must keep the contract true:**
- A zod schema inline in the `route.ts` of an operation in `API_KEY_OPERATIONS` is a finding — the spec cannot see it. Excluded routes (e.g. settings) may stay inline
- `summary`, `.describe()` texts and `info.description` must match the changed behaviour (fields, status codes, scope rules)
- A changed workflow (conflict handling, scope, required fields) must be carried into the `notizen-api` skill and README › Authentication
- Every `API_KEY_EXCLUDED_OPERATIONS` entry needs a real `reason`
- Severity: `.claude/review/checks.md` § "Severity Floors" (stale API docs for key operations)

## Server Actions

- `app/(app)/shareActions.ts` — `upsertShareLinkAction(noteId, preset)`, `revokeShareLinkAction(noteId)`, `getShareInfoForNoteAction(noteId)`, `listSharedNotesAction()`. All gated by `requireAuthSession()` and validate inputs with Zod. The share page is `dynamic = 'force-dynamic'`, so no `revalidatePath` is needed.
- Note and todo mutations deliberately have **no** server actions: they must go through the API routes so the offline layer can queue and replay them. A server action would write straight to the filesystem, bypassing the outbox and the tombstones — the exact failure mode that layer exists to prevent.

## Share-Segment

- `app/share/[token]/SharedNoteView.tsx` — public read-only note renderer

The segment overrides (`app/share/layout.tsx`, `error.tsx`, `not-found.tsx`) and the
`loading.tsx` trap of the share page are in `references/pages.md`.
