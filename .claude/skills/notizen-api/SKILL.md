---
name: notizen-api
description: Read and write the user's notes and todos in the Notizen app over its HTTP API with an API key. Use when the user asks to remember something, capture a note or idea, add or tick off a todo, look something up in their notes, or tidy up their note inbox — e.g. "merk dir …", "leg ein To-do an", "was hab ich zu X notiert?", "räum den Eingang auf". Not for working on the app's own code.
---

# Notizen API

Talk to the app with `curl` in a shell — **never through a browser or browser tool**
(no page scripts, no `fetch` in a tab, no navigation), even when a request fails. If the shell
cannot reach the app, stop and tell the user. The environment provides `$NOTIZEN_URL` (base
URL, no trailing slash) and `$NOTIZEN_API_KEY`. Never print the key.

```bash
api() { curl -sS -H "Authorization: Bearer $NOTIZEN_API_KEY" "$@"; }
```

## Step 1 — read the spec, every session

```bash
api "$NOTIZEN_URL/api/openapi.json"
```

It is the binding list of endpoints, bodies and status codes; do not rely on memory or this
file for them. Its `info.description` names the **active scope tag** — written `<scope>`
below. Never hard-code a tag name: the scope is configurable.

If the call fails with 401, the key or URL is wrong — tell the user; do not retry blindly.

## Capture first, organise later

- "Merk dir …" / a quick thought → create a note **without asking about structure**, tagged
  `<scope>/eingang`, title = a short gist, body = the user's own words plus today's date.
- Only if the user names a place ("unter Projekte") file it there directly (`<scope>/projekte`).
- Organise **only on request** ("räum den Eingang auf"): move notes from `<scope>/eingang`
  into fitting sub-tags, merge duplicates, and keep `<scope>/index` up to date — one line per
  topic with a link (a "map of content").

## Finding things — keep the context small

1. Search first: `GET /api/notes/search?q=<term>` with 2–3 terms (optionally `&tag=<scope>/…`).
   It returns short hits with a snippet, not bodies.
2. Load at most 3 hits in full (`GET /api/notes/{id}`).
3. Follow links at most 2 levels deep, and only if the answer is still missing.
4. Rather search again with other terms than load more notes.

## Writing

- **Append to a note:** `GET` it, then `PUT` the full new `content` with header
  `X-Expected-UpdatedAt: <updatedAt from the GET>`. On 409, take `serverVersion` from the
  response, re-apply your change to its content and retry **once**.
- **Note with an attachment:** first `POST /api/notes`, then
  `api -F file=@<path> "$NOTIZEN_URL/api/notes/<id>/attachments"`.
- **Never remove attachment links** (`![…](…)`, `[…](…/attachments/…)`) from a note's content
  without asking: saving content without the link deletes that file permanently.
- Prefer small notes — one topic each, with a one- or two-sentence summary at the top, so a
  search snippet often answers on its own.

## Todos

- New todos go into `quadrant: "inbox"` — the column "Eingang". "Erledigen" (`do`) holds at most 3.
- Ticking one off is `PUT` with `completed: true` — not the column "Erledigen".

## Always

- Report every note or todo you created or changed: title and tag.
- Delete nothing and overwrite nothing without asking. Deleting moves to the trash; permanent
  deletes are not available with the key.
- Answer in the user's language.
