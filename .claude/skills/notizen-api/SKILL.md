---
name: notizen-api
description: Read and write the user's notes and todos in the Notizen app over its HTTP API with an API key, using curl in a shell only. Use when the user asks to remember something, capture a note or idea, add or tick off a todo, asks what their current todos are, looks something up in their notes, or wants their note inbox tidied up, or asks to run one of their skills stored as a note — e.g. "merk dir …", "leg ein To-do an", "was sind meine aktuellen To-dos?", "was hab ich zu X notiert?", "räum den Eingang auf", "führe Skill "Tagesplan" aus". Not for working on the app's own code.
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
api -w '\n%{http_code}\n' "$NOTIZEN_URL/api/openapi.json"
```

The last line is the status code:

- `000`, "connection refused", a timeout, a DNS error or an egress block → stop and tell the user
  in one sentence: the server is not reachable from this shell, or its domain is not allowed in
  this environment. Do not retry.
- `401` → the key is wrong; tell the user, do not retry.
- Any other code but `200` → tell the user the code and stop.

On `200` the body is an OpenAPI document and the **only** source for endpoints, parameters,
bodies, status codes and API rules — including `info.description` (the active scope tag, written
`<scope>` below, and what the key may and may not do) and every operation's `summary` and
`description`. Follow them; this file deliberately names no endpoint.

## How the user wants it used

These are the user's conventions, not API facts.

**Capture first, organise later.**
- "Merk dir …" / a quick thought → create a note **without asking about structure**, tagged
  `<scope>/eingang`, title = a short gist, body = the user's own words plus today's date (`TT.MM.JJJJ`).
- Only if the user names a place ("unter Projekte") file it there directly (`<scope>/projekte`).
- Every tag you assign is written as `<scope>/…`; never touch a note's personal tags.
- Organise **only on request** ("räum den Eingang auf"): move notes from `<scope>/eingang`
  into fitting sub-tags, merge duplicates, and keep `<scope>/index` up to date — one line per
  topic with a link (a "map of content").
- Prefer small notes — one topic each, with a one- or two-sentence summary at the top, so a
  search snippet often answers on its own.

**Keep the context small when looking something up.**
1. Search first, with 2–3 terms; load at most 3 hits in full.
2. Follow links at most 2 levels deep, and only if the answer is still missing.
3. Rather search again with other terms than load more notes.

**Todos.**
- "Aktuelle To-dos", "was steht an", "was muss ich tun" = the open todos in the column
  "Erledigen". List only these, with title and description if present.
- Open todos in "Eingang" are **not** current: give only their count in one sentence, e.g.
  "Im Eingang liegen außerdem 3 To-dos." List them only when the user asks for the Eingang.
- Done todos only when asked for. If "Erledigen" is empty, say so and give the Eingang count.
- New todos go into "Eingang" unless the user names "Erledigen".

**Skills.** The user keeps reusable prompts as notes tagged `<scope>/skills` (a "skill" here is such
a note, not a Claude skill). "Führe Skill X aus …" (or "starte Skill X", "/X" naming no Claude skill):
1. List the notes under `<scope>/skills` in one call (the search's list mode, with the maximum
   limit) — title and body start, no full bodies.
2. Pick the note whose title best matches X; the name the user says may differ slightly ("Tagesablauf"
   for "Prompt: Tagesplan"). Several fit equally or none → ask in one sentence, listing the titles.
3. Load that note in full and follow its body as the instruction for this turn. Values the user gives
   ("Morgen: Büro") fill the note's parameter lines (`ZIELTAG: morgen`, `BÜRO: ja`); unnamed ones keep
   the note's defaults.

**Scope.** A 404 on a note means "not found or outside the scope": never work around it, and
never tell the user such a note was deleted. If the spec says no scope is configured, tell the
user that `NOTIZEN_API_TAG_SCOPE` is missing on the server.

**Scanned documents.** The `/api/paperless/…` routes reach the user's paperless-ngx scans (search,
OCR text, files), read-only and outside the tag scope — the spec says how. A `503` there means the
integration is not configured on the server: tell the user, do not retry.

## Always

- Report every note or todo you created or changed: title, tag or column, and id.
- Delete nothing and overwrite nothing without asking.
- Answer in the user's language.
