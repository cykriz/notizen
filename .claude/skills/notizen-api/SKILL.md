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

## How the user wants it used

These are the user's conventions, not API facts.

**Capture first, organise later.**
- "Merk dir …" / a quick thought → create a note **without asking about structure**, tagged
  `<scope>/eingang`, title = a short gist, body = the user's own words plus today's date (`TT.MM.JJJJ`).
- Only if the user names a place ("unter Projekte") file it there directly (`<scope>/projekte`).
- Reference knowledge Claude writes up from a session (how something is set up, where settings
  live, how to undo it) goes to `<scope>/memory/<topic>/…`, not to `<scope>/eingang` and not to a
  project tag — project tags like `<scope>/notizen-app/…` hold only work items (`todo`, `erledigt`).
  When looking up how something works, search `<scope>/memory/<topic>` first.
- Every tag you assign is written as `<scope>/…`; never touch a note's personal tags.
- Organise **only on request** ("räum den Eingang auf"): move notes from `<scope>/eingang`
  into fitting sub-tags, merge duplicates, and keep `<scope>/index` up to date — one line per
  topic with a link (a "map of content").
- Prefer small notes — one topic each, with a one- or two-sentence summary at the top, so a
  search snippet often answers on its own.

**Keep the context small when looking something up.**
1. Search first, with 2–3 terms; load at most 3 hits.
2. Read a hit partially first: only the one section that answers, or for a long note only its
   start (about 1500 characters) — the description says how. Load the full body only when that
   is not enough, and always before changing a note's body: a partial read carries no body to
   send back.
3. Follow links at most 2 levels deep, and only if the answer is still missing.
4. Rather search again with other terms than load more notes.

**Todos.**
- "Aktuelle To-dos", "was steht an", "was muss ich tun" = the open todos in the column
  "Erledigen". List only these, with title and description if present. Fetch them filtered by
  column and open state, with only these two fields — never the whole list.
- Open todos in "Eingang" are **not** current: give only their count in one sentence, e.g.
  "Im Eingang liegen außerdem 3 To-dos." Count them with a second filtered call that returns only
  the ids. List them only when the user asks for the Eingang.
- Done todos only when asked for. If "Erledigen" is empty, say so and give the Eingang count.
- New todos go into "Eingang" unless the user names "Erledigen".

**Skills.** The user keeps reusable prompts as notes tagged `<scope>/skills` (a "skill" here is such
a note, not a Claude skill). "Führe Skill X aus …" (or "starte Skill X", "/X" naming no Claude skill):
1. List the notes under `<scope>/skills` in one call (the search's list mode, with the maximum
   limit) — title and body start, no full bodies. A skill's sub-notes (references, scripts) live
   under `<scope>/skill-teile/<name>/…`, so this list holds only the skills themselves.
2. Pick the note whose title best matches X; the name the user says may differ slightly ("Tagesablauf"
   for "Prompt: Tagesplan"). Several fit equally or none → ask in one sentence, listing the titles.
3. Load that note in full, without its sub-notes, and follow its body as the instruction for this
   turn. Load a sub-note only when the skill names it for the current step, and then only the
   section it names. Values the user gives ("Morgen: Büro") fill the note's parameter lines
   (`ZIELTAG: morgen`, `BÜRO: ja`); unnamed ones keep the note's defaults.
4. Scripts live only in sub-notes, one code block each, and go to disk through a shell pipe, never
   through the context; read one only when it is to be changed.
5. Before creating or changing a skill note, load the note tagged `<scope>/skill-teile/_anleitung`
   (list mode on that tag): how skill notes are written so that a run stays small.

**Scope.** A 404 on a note means "not found or outside the scope": never work around it, and
never tell the user such a note was deleted. If the description says no scope is configured, tell the
user that `NOTIZEN_API_TAG_SCOPE` is missing on the server.

**Paperless.** Documents (search, read, upload) go through the same API — the description says how.

## Always

- Report every note or todo you created or changed: title, tag or column, and id.
- Delete nothing and overwrite nothing without asking.
- Answer in the user's language.
