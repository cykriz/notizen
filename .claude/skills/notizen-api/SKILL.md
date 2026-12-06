---
name: notizen-api
description: Gateway to the user's Notizen app over its HTTP API (curl only) — notes, todos, the user's own further skills stored as notes, and Paperless documents (search, read, upload). Use whenever the user wants any of these, e.g. "merk dir …", "was hab ich zu X notiert?", "was sind meine To-dos?", "räum den Eingang auf", "führe Skill X aus", "lade die Rechnung nach Paperless". Not for the app's own code.
---

# Notizen API

**CLI only.** Every request is `curl` in a shell — never a browser or browser tool (no
navigation, no page scripts, no `fetch` in a tab), not even as a fallback when curl fails.
`$NOTIZEN_URL` (base URL, no trailing slash) and `$NOTIZEN_API_KEY` must be set before the first
call: in Claude Code by the environment; in the Claude app the uploaded copy of this skill sets
them in its first code block instead (that copy holds the key — never commit it).
Never print the key, never put it in a note, a todo or an answer.

```bash
api() { curl -sS -H "Authorization: Bearer $NOTIZEN_API_KEY" "$@"; }
```

## The API describes itself — read it first, every session

```bash
api -w '\n%{http_code}\n' "$NOTIZEN_URL/api/help"
```

The last line is the status code:

- `000`, "connection refused", a timeout, a DNS error or an egress block → stop and tell the user
  in one sentence: the server is not reachable from this shell, or its domain is not allowed in
  this environment. Do not retry.
- `401` → the key is wrong; tell the user, do not retry.
- `304` (only when you sent `If-None-Match` with the `ETag` of an earlier read) → that copy is
  still current; keep using it.
- Any other code but `200` → tell the user the code and stop.

On `200` the body is the API's complete self-description as compact text and the **only**
source for endpoints, parameters, bodies, status codes and API rules: the header (the active
scope tag, written `<scope>` below, and what the key may and may not do), one line per operation
(`METHOD path | summary | parameters | body fields | status codes`, `*` = required) followed by
its description, and the shared shapes under "Schemas". Follow them; this file deliberately names
no other endpoint. The same content as an OpenAPI document, plus validation details such as
lengths and ranges, is `GET /api/openapi.json` — only needed when the text leaves something open.

## The user's conventions live in a note

How the user wants notes, todos and skills handled (where captures go, how to look things up,
which todos count, skills stored as notes) is not in this file but in the note tagged
`<scope>/skills/arbeitsweise`, one heading per area. Before acting, get its id (list mode on that tag)
and load **only the section** the request needs, never the whole note:

- "merk dir …", filing a note, "räum … auf" → `Erfassen`
- "was hab ich zu X notiert?", any lookup → `Nachschlagen`
- todos → `To-dos`
- "führe Skill X aus", "/X" naming no Claude skill, creating or changing a skill note → `Skills`

Area unclear → load the two likeliest sections. No such note → work without conventions and ask
where to file.

## Scope and Paperless

**Scope.** A 404 on a note means "not found or outside the scope": never work around it, and
never tell the user such a note was deleted. If the description says no scope is configured, tell the
user that `NOTIZEN_API_TAG_SCOPE` is missing on the server.

**Paperless.** Documents (search, read, upload) go through the same API — the description says how.

## Always

- Every tag you assign is written as `<scope>/…`; never touch a note's personal tags.
- Load a note's full body before changing it: a partial read carries no body to send back.
- Report every note or todo you created or changed: title, tag or column, and id.
- Delete nothing and overwrite nothing without asking.
- Answer in the user's language.
