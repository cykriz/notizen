# Notizen

A self-hosted, file-based notes app with Markdown editing and file attachments. No database — notes are stored as `.md` files on disk.

Built with Next.js, shadcn/ui, and Bun. Designed for deployment on Synology NAS via Docker.

## Features

- Markdown editing with live preview
- Heading outline next to the editor and on shared notes
- Note linking — `[[` trigger or Cmd+L to insert links between notes
- List continuation — Enter continues `- ` / `1.` lists, Tab indents by 4 spaces, Shift+Tab dedents
- File attachments (drag & drop or paste images)
- Hierarchical tags (slash-separated, e.g. `dev/python/fastapi`) with folder-style tag browser
- Note pinning — pinned notes show as quick-open tiles on the notes overview
- Three-column personal kanban: "Eingang" (capture), "Erledigen" (hard limit of 3), "Erledigt"
- Optional deadline per todo — shown on the card, highlighted once it has passed
- Drag & drop todos between columns, and manual ordering inside "Eingang" → "Diese Woche"
- "Eingang" grouped by deadline: "Diese Woche" (next 7 days, overdue, undated), and collapsed "Nächste Monate" (up to 6 months) and "Später"
- Quick-add input in each column
- Command palette (Cmd+P) — search notes by title or tag, jump to tasks; type `@` to search tags and jump to a folder in the sidebar; create a note or a missing tag straight from the query
- Global keyboard shortcuts (palette, new item, sidebar, view switch, preview) — the full list lives in `lib/globalShortcuts.ts`
- Trash — deleted notes and todos can be restored; items older than a configurable retention period (default 30 days) are purged the next time the trash is opened
- Share links — publish a read-only view of a note via a link that expires after a day, a week, a month, or never
- Offline sync — changes made offline are replayed when the connection returns; failed syncs can be inspected
- Installable as PWA — add to home screen on iOS/Android
- Light/dark theme following the system setting
- Neural read-aloud — natural in-browser speech (Piper/VITS), with a Web Speech API fallback
- Responsive design
- Multi-user authentication (scrypt + HMAC session cookies)
- Zero database — plain Markdown files with frontmatter

### Offline and Network Use

Notes, todos, and attachments work offline — the service worker serves the app shell
and cached data, and everything is stored on your own filesystem. The app code contains
no external hosts at all, and the Docker image sets `NEXT_TELEMETRY_DISABLED=1`.

The one exception is **neural read-aloud**. On first use it downloads a Piper voice
model from HuggingFace and the ONNX/phonemizer WebAssembly from public CDNs
(cdnjs, jsDelivr). The voice is then cached in OPFS and works offline afterwards.
Without network access on first use, read-aloud falls back to the browser's built-in
Web Speech API.

A few features talk to your own server and are therefore online-only: the **trash**
(including the retention setting), **share links** (creating them and viewing a shared note) and
the **"Dokumente"** view of paperless-ngx documents — the last one on purpose, so no second copy
of your scans exists anywhere (see *paperless-ngx* below). The service worker deliberately never caches these routes, so they cannot
show stale data. Nothing else in the app needs the network at runtime.

## Quick Start (Development)

```bash
bun install
bun run dev
```

On first visit you'll be redirected to `/setup`. Create a user via the CLI:

```bash
bun run user add myuser
```

Then log in at `http://localhost:3000/login`. Notes are stored in `$NOTES_ROOT/users/<username>/notes/`.

### User Management

```bash
bun run user add <username> [password]   # create user (prompts if no password)
bun run user list                        # list all users
bun run user remove <username>           # remove user (data stays on disk)
bun run user passwd <username>           # change password
bun run user migrate <username>          # move legacy root-level data into user dir
```

Passwords must be at least 8 characters. Omit the password argument and it is prompted
for without echo — that keeps it out of both your shell history and the terminal scrollback.

### Environment Variables

| Variable                | Default       | Description                                                        |
| ----------------------- | ------------- | ------------------------------------------------------------------ |
| `NOTES_ROOT`            | `./dev-notes` | Root directory for note storage                                    |
| `PORT`                  | `3000`        | Server port                                                        |
| `NOTIZEN_API_KEY`       | —             | API key for external clients; unset or under 32 characters = off   |
| `NOTIZEN_API_USER`      | —             | User whose data the API key acts on                                |
| `NOTIZEN_API_TAG_SCOPE` | —             | Top-level tag the key may see (compose default `corpus`); empty = no notes |
| `PAPERLESS_URL`         | —             | paperless-ngx base URL, e.g. `http://host.docker.internal:8010`; unset = off |
| `PAPERLESS_TOKEN`       | —             | API token of the paperless user notizen reads as; unset = off      |

### Tests

```bash
bun test                         # unit tests (NOTES_ROOT points at a temp dir)

bunx playwright install chromium # once, before the first E2E run
bun run test:e2e                 # headless
bun run test:e2e:ui              # Playwright UI mode
```

The E2E scripts call `npx playwright test` rather than `bunx`. That is the one deliberate
exception to this project's "always bun" rule — Playwright's test runner needs Node's module
loader for `test.describe()`. See `CLAUDE.md` § Key Rules for the reasoning; the browser
install above still uses `bunx`.

## Deploy on Synology NAS

### Prerequisites

- Docker with the **buildx** plugin on your machine (Docker Desktop includes it) — only for the manual deploy
- Synology DSM 7.x with **Container Manager** (Docker) installed on the NAS
- SSH access to the NAS
- `scripts/deploy.env` — copy `scripts/deploy.env.example` and fill in your values

### One-Command Deploy

```bash
bun run deploy
```

This runs `scripts/deploy.sh`, which:

1. Opens one SSH connection to the NAS (single password prompt)
2. Builds the image **natively on the NAS** with the NAS daemon's own BuildKit over
   an SSH remote context (no local cross-compilation, so no Rosetta/QEMU on Apple
   Silicon); the image lands directly in the NAS's Docker daemon
3. Copies `docker-compose.yml` to the NAS
4. Runs `docker compose up -d --force-recreate`

On macOS the script re-execs itself under `caffeinate`, so the laptop going to
sleep can't abort the deploy mid-build — keep the lid open during the run.

Optional flags:

- `PRUNE_CACHE=1 bun run deploy` — trim the NAS build cache to ~5 GB

### Automatic deploy

A push to `main` runs the full suite (lint, typecheck, unit, Playwright) on GitHub
(`.github/workflows/ci.yml`). Only when it passes, the workflow fast-forwards the
`production` branch to that commit. The NAS polls `production` and deploys it itself
(`scripts/nas-pull-deploy.sh`): it downloads the commit's source as a tarball, builds the
image locally and restarts the container via `scripts/nas-up.sh`. Nothing on the NAS
accepts connections from GitHub, and the image never leaves the LAN. The local
`pre-commit` hook runs no E2E.

**One-time setup**

1. Create the branch once: `git push origin main:production`.
2. Copy `scripts/nas-pull-deploy.sh` into `REMOTE_DIR` on the NAS (re-copy it after
   changing it; `nas-up.sh` comes from the deployed commit). Re-copy atomically — copy to
   `nas-pull-deploy.sh.new`, then `mv` it over the old one: sh reads a running script as it
   goes, and `mv` leaves a running deploy on the old file. The NAS needs `flock`
   (`command -v flock`).
3. DSM → Control Panel → Task Scheduler → Create → Scheduled Task → User-defined script,
   user `root`, every 5 minutes:
   `REMOTE_DIR=/volume1/docker/notizen sh /volume1/docker/notizen/nas-pull-deploy.sh`.
   Enable "Send run details by email" + "only when the script terminates abnormally"
   (DSM notification mail must be set up once).

**When something fails**

- Tests red: GitHub mails you; `production` stays where it was (`gh run watch` to follow live).
- Follow a running deploy on the NAS: `tail -F REMOTE_DIR/deploy.log` — SHA, phases
  (download, build steps, restart) and the outcome: `deployed <sha>`,
  `deploy of <sha> failed; …` or `cannot download source …, retrying next tick`. A retry of the
  same commit appends to its log; the previous commit's deploy stays in `deploy.log.1`; idle ticks
  write nothing.
- Build/restart on the NAS fails: one DSM mail per bad commit; the old container keeps
  running. Retry the same commit with `rm REMOTE_DIR/.failed-sha`.
- Network/GitHub outage: the poller silently retries on the next tick.
- A tick that finds a deploy still running exits silently, however long the build takes. A
  reboot frees the lock (`REMOTE_DIR/.deploy.flock`, a kernel `flock`) by itself; a killed task
  frees it once its orphaned build/restart processes have exited. Never delete that file; is a
  deploy running? `flock -n REMOTE_DIR/.deploy.flock true` fails while one is.
- Is the NAS up to date? Compare `cat REMOTE_DIR/.deployed-sha` with
  `git ls-remote origin production`.
- After a force-push to `main`, `production` can no longer fast-forward — reset it by hand:
  `git push --force origin main:production`.

`bun run deploy` stays as the **emergency bypass**: it builds your local working tree
without running the tests, so it is the one way untested code can reach the NAS. The
poller leaves such a manual deploy alone until `production` moves again.

### How the build works

The image is built **on the NAS** by the Docker daemon's own BuildKit — reached over
SSH (`DOCKER_HOST=ssh://…`) by `deploy.sh`, locally by `nas-pull-deploy.sh`. Because
Synology's non-interactive shell doesn't have `docker` on its `PATH`, `deploy.sh`
wraps `ssh` to inject it — so there are no manual build/transfer steps to run.

Deliberately **no separate `buildx` builder**: its docker-container driver falls back
to the "native" snapshotter on the NAS and copies the whole filesystem per build
step — 2.5–3.5 h per deploy instead of ~7 min with the daemon's btrfs snapshots.
The automatic deploy trims the build cache to 5 GB after each deploy.

Migrating from the old builders (once, on the NAS as root): `docker buildx rm notizen-local`,
`docker buildx rm notizen-builder` (removes their containers and caches; a leftover
local builder entry on the Mac goes with `docker buildx rm notizen-builder` there), and
drop `BUILDER=…` from the DSM task.

### Access the App

Open `http://<synology-ip>:3000` in your browser.

### Reverse Proxy (Optional)

In DSM → **Control Panel** → **Login Portal** → **Advanced** → **Reverse Proxy**:

| Field       | Value                          |
| ----------- | ------------------------------ |
| Source      | `https://notes.yourdomain.com` |
| Destination | `http://localhost:3000`        |

### Backup

After the container starts, create a user:

```bash
docker exec -it notizen bun run user add myuser
```

Notes are plain files in `/volume1/docker/<app>/data/`. Back up with Hyper Backup or any file sync tool.
Back up the **whole** directory, including the dot-folders (`.auth`, `.shares`, and each user's
`.trash`) — some sync tools skip hidden entries by default.

## File Structure

```
/app/data/                              # NOTES_ROOT
├── .auth/
│   ├── users.json                      # User accounts (scrypt hashes)
│   └── secret.key                      # HMAC signing key (auto-generated)
├── .shares/
│   └── shares.json                     # Share-link registry (token → note, expiry)
└── users/
    └── <username>/
        ├── todos.json                  # kanban tasks (trashed todos stay here, flagged by trashedAt)
        ├── settings.json               # per-user settings (trash retention)
        ├── .trash/
        │   └── notes/                  # trashed note directories, same layout as notes/
        └── notes/
            └── 2026-02-20-my-note-a1b2c3/  # {date}-{slug}-{uuid}
                ├── note.md                  # Frontmatter + Markdown content
                └── attachments/
                    ├── f4e5d6_photo.png     # {attId}_{originalName}
                    └── a7b8c9_doc.pdf
```

### note.md Format

```markdown
---
id: 550e8400-e29b-41d4-a716-446655440000
title: My Note
tags:
  - dev/python
  - ideas
pinned: false
createdAt: 2026-02-20T10:30:00.000Z
updatedAt: 2026-02-20T11:15:00.000Z
---

# My Note

Markdown content here...
```

## API Reference

The API describes itself: **`GET /api/openapi.json`** returns an OpenAPI 3.1 document of
every endpoint an API key may use — notes, full-text search, attachments (upload and
download), todos, the trash list and restore. It is generated from the same zod schemas the
routes validate with: every handler is declared through `route()` (`lib/apiRoute.ts`), whose
contract drives session choice, input validation, typed and runtime-checked responses and the
spec at once (`lib/openapi.ts`). `lib/apiContract.test.ts` fails when a route lacks a contract
or the key's reach changes without the hand-written list in that test changing too. Read the
spec instead of a hand-written list here.

**`GET /api/help`** serves the same document as compact text — one line per operation plus its
description, shared shapes once — at under half the size; it is what an API client should read
first. It is rendered from the spec (`lib/openapiCompact.ts`), and `lib/openapiCompact.test.ts`
fails when it drops an operation, parameter, status code or description. Both descriptions send
an `ETag` (API version plus a hash of the bytes sent); a request with that tag in `If-None-Match`
gets `304 Not Modified` without a body.

Two reads can be narrowed: `GET /api/todos?quadrant=&completed=&fields=` filters the list and
returns only the named fields, and `GET /api/notes/{id}?section=&head=` returns one section or the
start of a note as `excerpt` (without `content`, so it cannot be written back as the full body).

Cookie-only endpoints (the app itself; not reachable with an API key):

```
GET    /api/user/settings                       # { "retentionDays": 30 }
PUT    /api/user/settings                       # { "retentionDays": 7 } — 1–365, purges what falls outside
DELETE /api/trash/:type/:id                     # delete one trashed item permanently
DELETE /api/trash/:type                         # empty the trash for one type (note | todo)
DELETE /api/notes/:id/attachments/:attId        # delete an attachment permanently
POST   /api/health                              # public reachability probe: { "app": "notizen" }
```

### paperless-ngx Documents

With `PAPERLESS_URL` and `PAPERLESS_TOKEN` set, the app gets a **"Dokumente"** tab (search,
inline PDF preview, download) and the API gains three read routes and one upload — documented in
`/api/openapi.json` like every other key route:

```
GET /api/paperless/documents?query=|text=&page=&page_size=&tag=   # full-text query or substring text (exclusive) / most recently added first; { count, next, results }
GET /api/paperless/documents/:id                            # metadata with resolved names + OCR text
GET /api/paperless/documents/:id/:variant                   # thumb | preview | download (?original=true), Range-capable
POST /api/paperless/documents  (multipart, field "file")    # queue for consumption, like a scan; 202 { task }
```

- **Pure passthrough.** Every request goes to paperless live and is streamed back; notizen writes
  nothing to disk, the service worker never caches `/api/paperless/`, and every reply carries
  `Cache-Control: no-store`. Only tag/correspondent/type *names* are held in memory for 5 minutes.
- **One write: the upload.** Apart from `GET`, notizen sends exactly one request — `post_document/`
  with the file as its only field. paperless consumes it like a scan (OCR, matching, workflows) and
  adds every tag flagged as inbox tag; notizen sets no tag or other metadata, and keeps no copy.
  Uploads are owned by the token's user and carry the source "API upload" — a workflow limited to
  "Consume folder" will not fire for them.
- **Permissions are paperless's.** Create a dedicated paperless user that may *view* exactly the
  documents notizen should show (plus *add documents* for the upload), and use its token. notizen adds no permission layer of its own:
  every notizen user and the API key see the same documents, and `NOTIZEN_API_TAG_SCOPE` does
  not apply (it scopes notes only).
- **Docker.** `localhost` inside the container is the container itself, so `docker-compose.yml`
  maps `host.docker.internal` to the host (`extra_hosts`). Put the values into the NAS-side `.env`:

  ```
  PAPERLESS_URL=http://host.docker.internal:8010
  PAPERLESS_TOKEN=<token of the dedicated paperless user>
  ```

- Either value unset: no tab, and the routes answer `503`. paperless unreachable or the token
  rejected: `502` (the message never contains upstream details or the token).

### Share Links

Share links are created and revoked through server actions (`app/(app)/shareActions.ts`), not
through the REST API. The public read-only pages need no session:

```
GET /share/:token                       # shared note view
GET /share/:token/attachments/:attId    # attachment of a shared note
```

### Authentication

Every API route requires a credential, except `POST /api/health`. Unauthenticated requests
return `401`.

- **Session cookie** — the app's own login; reaches every route.
- **API key** — for external clients such as Claude. Opt-in per handler (`access: 'key'` in
  its `route()` contract): only the endpoints in `/api/openapi.json` accept it; pages, server actions, settings and permanent deletes
  stay cookie-only. Send it as a header, never as a query parameter (reverse proxies log
  URLs):

  ```
  Authorization: Bearer <key>
  ```

  A `Bearer` header always decides on its own — a valid cookie does not rescue a wrong key.

**Tag scope.** The key sees only notes with a tag on or under `NOTIZEN_API_TAG_SCOPE`
(`docker-compose.yml` defaults it to `corpus`); everything else answers `404`, including in
the trash. Every tag the key assigns is placed under the scope (`privat/x` → `corpus/privat/x`),
so AI tags never mix with your own; tags a note already carries stay unchanged, and a note left
without a scope tag gets the scope tag added. Todos are
not scoped. An empty scope gives the key no note access at all — the app itself has no
default, so outside Docker (e.g. `bun --bun next dev`) set it yourself, or key writes answer
`400 No API tag scope configured`:

```
export NOTIZEN_API_KEY=<at least 32 characters>
export NOTIZEN_API_USER=<username>
export NOTIZEN_API_TAG_SCOPE=corpus
bun --bun next dev
```

**Setup on the NAS.** Generate a key once:

```bash
bun -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Put it into a `.env` next to `docker-compose.yml` on the NAS (`REMOTE_DIR`). The deploy
copies `docker-compose.yml` from this repo but never touches that `.env`:

```
NOTIZEN_API_KEY=<the generated key>
NOTIZEN_API_USER=<username>
# NOTIZEN_API_TAG_SCOPE=corpus   # only to override the default
```

Then `docker compose up -d`. To revoke, change or remove the key and run the same command.

**Where configuration lives.** Values you set by hand belong in the environment; state the
app generates itself (`.auth/secret.key`, `.auth/users.json`, `.shares/shares.json`) stays
under `NOTES_ROOT`.

**Claude.** The `notizen-api` skill (`.claude/skills/notizen-api/`) tells a Claude Code
session to read the spec first; personal conventions (where captures go, which todos count,
skills stored as notes) come from a conventions note in the app that the skill names. Set
`NOTIZEN_URL` and `NOTIZEN_API_KEY` in the session's environment — for a cloud session started from the phone,
add your domain under *Allowed domains* and the key as an environment variable or network
secret. To use the skill outside this repo, symlink it into `~/.claude/skills/`.

### Error Responses

All errors return:

```json
{ "error": "Description of what went wrong" }
```

| Status | Meaning          |
| ------ | ---------------- |
| 400    | Validation error |
| 401    | Unauthorized     |
| 404    | Not found        |
| 409    | Conflict — the `X-Expected-UpdatedAt` header no longer matches the stored version |
| 500    | Internal error   |
| 502    | paperless unreachable or its token rejected (`/api/paperless/` only) |
| 503    | paperless integration not configured (`/api/paperless/` only) |

## Tech Stack

- **Runtime**: [Bun](https://bun.sh)
- **Framework**: [Next.js](https://nextjs.org) 16 (App Router, standalone output)
- **UI**: [shadcn/ui](https://ui.shadcn.com) + [Tailwind CSS](https://tailwindcss.com) v4
- **Editor**: [@uiw/react-codemirror](https://github.com/uiwjs/react-codemirror) (CodeMirror 6)
- **Preview**: [@uiw/react-markdown-preview](https://github.com/uiwjs/react-markdown-preview)
- **Read-aloud**: [@diffusionstudio/vits-web](https://github.com/diffusionstudio/vits-web) (Piper/VITS via onnxruntime-web)
- **PWA**: [Serwist](https://serwist.pages.dev)
- **Validation**: [Zod](https://zod.dev)
- **Storage**: Filesystem (Markdown + frontmatter via [gray-matter](https://github.com/jonschlinkert/gray-matter))

## Claude Code Integration

Heads-up if you clone this repo and open it in [Claude Code](https://claude.com/claude-code):
**`.claude/settings.json` registers a hook that runs code from this repo.** It is a
`PreToolUse` hook on `ExitPlanMode` that executes `scripts/plan-review-gate.ts` — the
mechanism behind the plan-review workflow described in `CLAUDE.md`. It also registers two `Stop`
hooks for the commit review (below): `scripts/review-stamp.ts finalize` and, in the background,
`scripts/review-stamp.ts listen`, which waits for a commit and then wakes the idle session.

What the script does: it denies `ExitPlanMode` until a blind alternatives search
(`plan-alternatives` subagent, which may use Bash, write into its scratchpad and fetch web pages)
and then the `plan-reviewer` subagent have run, and returns `scripts/plan-review-protocol.md` as the
reason. It reads the transcript path the harness passes in, `statSync`s and reads the plan file,
and writes nothing unless `PLAN_REVIEW_GATE_DEBUG` is set. It is fail-open and never returns
`allow`, so the approval dialog always reaches you. Read it — `scripts/plan-review-gate.ts` plus
the `plan-review-{transcript,round,plan,sections,file,deny,cap,runtime}.ts` modules it imports, each under 200 lines.

**Two agent files register hooks too.** `.claude/agents/review-changes.md` and
`.claude/agents/plan-alternatives.md` run `scripts/agent-guard.ts` (with `agentGuardReadonly.ts`) as a
`PreToolUse` hook while that subagent is active: it denies a review agent's writing shell commands and
the search agent's reads outside the repo and its scratchpad. It reads only its stdin and writes nothing.

If you would rather not run repo code in your sessions, delete `.claude/settings.json` and the `hooks:`
blocks of those two agent files. Everything else under `.claude/` (skills, review criteria) is
documentation and executes nothing.

**`bun install` also activates the repo's git hooks.** Its `prepare` script sets
`core.hooksPath` to `scripts/hooks/`, so every `git commit` runs `scripts/hooks/pre-commit` (language
check, lint, typecheck, unit tests, then a code review) and `scripts/hooks/commit-msg` (English commit
messages). The code review only runs when the working tree holds changes no review has seen (the
reviewed tree is kept in the ref `refs/review/stamp`): the commit then waits while the open Claude
Code session reviews just those changes, fixes confirmed findings in the working tree, and the hook
adds those fixes, like the ones of an earlier review, to the commit and runs the checks again — this sends the changes to the model and costs tokens. Without an open session the
commit is blocked until one has reviewed. To drop the review, delete that block from
`scripts/hooks/pre-commit` and the `Stop` hooks from `.claude/settings.json`.
This local setting overrides a global `core.hooksPath` in this repo. Every `git push` runs
`scripts/hooks/pre-push`, which checks every pushed commit — added lines and message — for personal data
(`scripts/check-privacy.ts --range`: e-mail, home path, private IPv4, token shapes, and the identifiers in your gitignored `.privacy-denylist`),
which also catches commits made with `git commit --no-verify`; output names place and kind, never the value.
CI repeats that check for `origin/production..HEAD`, since `git push --no-verify` skips the hook.
To opt out, install with
`bun install --ignore-scripts` or run `git config --unset core.hooksPath` — `bun test` then fails on
purpose (`scripts/gitHooks.test.ts`), so inactive hooks never go unnoticed.

## Security

See [SECURITY.md](SECURITY.md) for the reporting process and scope.

## License

[MIT](LICENSE) — Copyright (c) 2026 Simon Christoph
