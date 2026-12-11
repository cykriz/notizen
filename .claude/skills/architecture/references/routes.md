# Architecture — API Routes & Server Actions

Reference of the `architecture` skill. Loaded for changes to `app/api/**`, `app/share/**`, `*Actions.ts`, and the API-contract modules under `lib/` (see the routing table in `SKILL.md`).

## API Routes

```
app/api/notes/route.ts              → GET, POST (key writes resolve `[[Title]]` — lib/noteWikiLinksApi.ts)
app/api/notes/search/route.ts       → GET (?q=&tag=&limit= — full-text, short hits; without q: list mode, up to `limit` notes under tag; lib/noteSearch.ts)
app/api/notes/[id]/route.ts         → GET (?head=&section= — part of the body as `excerpt`, no `content`; unknown section 400; lib/noteSection.ts), PUT (key writes resolve `[[Title]]`), DELETE
app/api/notes/[id]/attachments/     → GET, POST
app/api/notes/[id]/attachments/[attId]/ → DELETE
app/api/notes/[id]/attachments/[attId]/download/ → GET
app/api/todos/route.ts              → GET (?quadrant=&completed=&fields= — row filters in the handler, `fields` projected by route()'s `project` after validation), POST
app/api/todos/[id]/route.ts         → GET, PUT, DELETE
app/api/trash/route.ts              → GET (notes + todos in one payload)
app/api/trash/[type]/route.ts       → DELETE (empty one kind)
app/api/trash/[type]/[id]/route.ts  → DELETE (purge one item)
app/api/trash/[type]/[id]/restore/route.ts → POST
app/api/user/settings/route.ts      → GET, PUT
app/api/openapi.json/route.ts       → GET (OpenAPI 3.1 of the API-key surface; lib/openapi.ts)
app/api/help/route.ts               → GET (the same document as compact text/plain — what a key client reads first; lib/openapiCompact.ts)
app/api/paperless/documents/route.ts → GET (?query=|text=&page=&page_size=&tag= — paperless full-text `query` or substring `text` (exclusive; the sidebar uses `text`), slim page { count, next, results })
app/api/paperless/documents/[id]/route.ts → GET (metadata + resolved names + OCR `content`)
app/api/paperless/documents/[id]/[variant]/route.ts → GET (thumb | preview | download, ?original=true; streamed, Range passthrough)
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

Every route method is declared through `route()` (`lib/apiRoute.ts`, `rawRoute()` for binary streams and generated `text/plain` views — it takes `params`, `query` and `headers`) — the single source of its contract. `access` is required: `'key'` (cookie **or** API key, via `getApiSession`), `'cookie'` (the app only, via `getUserSession`), `'public'` (health). The wrapper authenticates first, parses `params`, runs the note scope check (`scopedNote`), then parses `query`/`headers`/`body`/`form` (400), and checks every reply against `responses` — at compile time (`reply(status, body)` is typed by the declared map) and at run time (a valid reply goes out with its original body, unchanged; a mismatch answers 500 and logs). Thrown errors go through `errorResponse`. The contract hangs on the handler under a symbol; no extra exports.

- `lib/apiRoute.ts` — `route`, `rawRoute` (responses as `RawContent`), `getContract`. Tests: `lib/apiRoute.test.ts` (runtime + `@ts-expect-error` compile controls)
- `lib/apiManifest.ts` — `API_ROUTES`: path template → route module namespace, read lazily by the spec
- `lib/apiContract.test.ts` — imports every `app/api/**/route.ts`; checks contracts, manifest vs. files, `KEY_OPERATIONS`/`PUBLIC_OPERATIONS` (hand-written, so widening the key takes a second edit there), `scopedNote` on every key op under a note id, spec == key ops — each with a negative control
- `lib/entitySchemas.ts` — strict (`z.strictObject`) response shapes, incl. `ErrorSchema`, `SuccessSchema`, the 409 shapes `NoteConflictSchema` / `TodoConflictSchema` and `NoteSearchHitSchema`; `lib/types.ts` derives the entity types from them, `lib/schemas.ts` the tolerant client readers
- `lib/apiSchemas.ts` — request inputs of the routes: bodies, `NoteSearchQuerySchema`, `NoteReadQuerySchema`, `TodoListQuerySchema`, `ExpectedVersionHeaders`, `EtagHeaders`, `TrashTypeSchema` (the `[type]` enum of the three trash routes)
- `lib/apiScope.ts` — tag scope, pure: `getApiTagScope`, `isNoteInScope` (the only scope predicate; empty scope = nothing), `filterNotesForCtx`, `scopeNoteInput` (normalizes key-written tags, places new ones under the scope, keeps the tags the note already carries — `session.note` — adds the scope tag if none is left in scope, rejects a key POST with `id`); for the sidebar: `getUiTagScope(username)` (the scope only for `NOTIZEN_API_USER` with a usable key, else `''`), `isScopeNode`, `scopeFirst`
- `lib/apiSession.ts` — `scopeNoteSession` / `scopeTrashedNoteSession`: the scope check `route()` runs for `scopedNote`, before the body is read and before `findConflict` (whose 409 carries the full note). Out of scope and not found are the same 404. Cookie sessions pass unchanged
- `lib/openapi.ts` (+ `openapiHelpers.ts`) — builds the document from the manifest: operations with `access: 'key'`, parameters/bodies/responses from the contract schemas, plus the wrapper's standard 400/401 and the scope 404 (`scopedNote`); other 404s are declared in the route's `responses`; `info.description` names the active scope
- `lib/openapiDedupe.ts` — `dedupe()` turns the inline document into the served one: subtrees deep-equal to a shared entity schema become `$ref`s to `components.schemas`, response objects used twice or more move to `components.responses` (`R<status>_<n>`); `resolve()` inverts it, and `openapiDedupe.test.ts` requires `resolve(served) == inline`
- `lib/apiEtag.ts` — conditional GET: a contract whose `headers` declare `If-None-Match` (`EtagHeaders`, `lib/apiSchemas.ts`) gets an `ETag` (`"v<API_VERSION>-<sha256 of the bytes sent>"`) on every 200 and a body-less 304 on a match — applied in `attach()` for `route()` and `rawRoute()` alike, and documented by `operationDoc` on the same predicate `hasEtag()`. Used by `/api/openapi.json` and `/api/help`. Tests: `lib/apiEtag.test.ts`, `lib/apiRoute.test.ts`
- `lib/openapiCompact.ts` — `renderCompact()` renders the served document as text for `GET /api/help`: header (`info`), one line per operation (`METHOD path | summary | params | body fields | statuses`) plus its description, shared schemas once; `openapiCompact.test.ts` checks per operation block that every parameter, status code and description of the full spec is in it
- `lib/noteWikiLinks.ts` — `noteLinkMarkdown` (the one internal-link template, shared with the picker) and `resolveWikiLinks` (`[[Title]]`/`[[Title|label]]` → `[label](/notes/<id>)` when the title, trimmed and case-insensitive, names exactly one passed note; code/HTML/task markers skipped via the Lezer markdown parse). `lib/noteWikiLinksApi.ts` — `resolveWikiLinksForSession`: key writes only, against the key's scoped `listNotes`. Tests: `lib/noteWikiLinks.test.ts`
- `lib/noteSection.ts` — `noteSection`/`noteExcerpt` for `GET /api/notes/{id}?section=&head=`, on top of `extractHeadings` (`lib/noteHeadings.ts`, the fence-aware heading scan shared with the outline). Tests: `lib/noteSection.test.ts`
- `lib/noteSearch.ts` (+ `noteSearchConstants.ts`) — `searchNotes`, exact substring search with snippet, and `listNotesUnderTag`, the list mode without a query (newest first, snippet = body start); deliberately separate from the palette's fuzzy `rankByQuery`

**Review rule — a diff touching the files above or `app/api/**` must keep the contract true:**
- A route method not declared through `route()`/`rawRoute()`, or one that reads input (`request.json()`, search params, headers) around its contract instead of declaring it, is a finding — the spec cannot see it
- `rawRoute` is only for binary responses and generated `text/plain` views (`/api/help`); a JSON reply through it escapes validation
- `summary`, `description`, `.describe()` texts and `info.description` must match the changed behaviour (fields, status codes, scope rules)
- A changed workflow (conflict handling, scope, required fields) goes into the spec texts (`summary`/`description`/`.describe()`) and README › Authentication — never into the `notizen-api` skill, which names no endpoint and defers every API fact to the spec. A spec text the skill relies on is pinned in `SKILL_RELIES_ON` (`lib/apiContract.test.ts`); the skill itself changes only for its generic rules and its routing to the conventions note it names; the user's conventions themselves are edited in that note
- Severity: `.claude/review/checks.md` § "Severity Floors" (stale API docs for key operations)

## Server Actions

- `app/(app)/shareActions.ts` — `upsertShareLinkAction(noteId, preset)`, `revokeShareLinkAction(noteId)`, `getShareInfoForNoteAction(noteId)`, `listSharedNotesAction()`. All gated by `requireAuthSession()` and validate inputs with Zod. The share page is `dynamic = 'force-dynamic'`, so no `revalidatePath` is needed.
- Note and todo mutations deliberately have **no** server actions: they must go through the API routes so the offline layer can queue and replay them. A server action would write straight to the filesystem, bypassing the outbox and the tombstones — the exact failure mode that layer exists to prevent.

## Share-Segment

- `app/share/[token]/SharedNoteView.tsx` — public read-only note renderer, with the read-only "Anhänge" list (download only)
- `app/share/**` must not import from `app/(app)/` — `no-restricted-imports` in `eslint.config.mjs` (direct imports only; the covered files are listed there). The font-size picker therefore uses the shared `NoteFontSizeMenu` / `noteFontStore`

The segment overrides (`app/share/layout.tsx`, `error.tsx`, `not-found.tsx`) and the
`loading.tsx` trap of the share page are in `references/pages.md`.

## paperless passthrough

`/api/paperless/**` is a live proxy to paperless-ngx — reads plus one upload — (`access: 'key'`, not tag-scoped — paperless's token decides visibility). `lib/paperlessClient.ts` is the only reader of `PAPERLESS_URL`/`PAPERLESS_TOKEN`: `paperlessGet` (GET only, `cache: 'no-store'`, `redirect: 'error'`, header timeout), `paperlessJson` (zod-parsed), `paperlessUpload` (the single write: `POST post_document/` with only `document`; paperless applies its inbox tags; reply is the task UUID → `202 { task }`). `streamUpstream` (`lib/paperlessStream.ts`: header allowlist, rebuilt Content-Disposition, `nosniff`). Every failure is a `PaperlessError` with a fixed message that `errorResponse` maps to its status (503 off, 502 unreachable/token, 404, 400 rejected upload). JSON replies are rebuilt field by field (`toPaperlessDocument`, `lib/paperlessNames.ts`), never the upstream body. Nothing is persisted: SW bypass via `SW_BYPASS_API_PREFIXES`, `Cache-Control: no-store` set in `proxy.ts` for the whole prefix; only tag/correspondent/type names live in a 5-minute in-memory map.
