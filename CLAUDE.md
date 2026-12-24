# Notes App

Next.js 16 + React 19 + Bun + TypeScript (strict) + Tailwind v4 + shadcn/ui. Filesystem-only storage (no database). PWA via Serwist.

## Commands

- `bun install` (not npm), `bun run lint`, `bun run typecheck`, `bun run lint:lang`, `bun run lint:privacy`
- Personal-data gate: `scripts/check-privacy.ts` (all tracked files; `--range A..B` = added lines + messages, run by `pre-push` and CI). Your own identifiers: `.privacy-denylist` in the repo root (copy `.privacy-denylist.example`, one per line; gitignored, and a tracked copy fails the check). Missing → generic patterns only, with a warning; CI never has it and runs the generic patterns. Exceptions: `scripts/privacyAllowlist.ts`, each with a reason; `identifier` entries only with value glob `*` (typed)
- Run lint + typecheck after every code change. Fix all errors before moving on.
- `bun run typecheck` checks **all three** TS projects — app, `worker/`, `e2e/`. Never use bare `bunx tsc --noEmit`: the root tsconfig excludes `worker` and `e2e`, so it silently covers only the app.
- Dev server: `bun --bun next dev`
- Add shadcn component: `npx shadcn@latest add <name>`
- Unit tests: `bun test` — `NOTES_ROOT` points at a temp dir, covers pure FS/logic helpers. **No vitest/Jest.**
- E2E tests: `bun run test:e2e` (headless), `bun run test:e2e:ui` (UI mode). Browser install: `bunx playwright install chromium`. `npx` only for the test *runner* — see § Key Rules. Specs import `test`/`expect` from `e2e/tests/fixtures.ts`, never `@playwright/test` (lint-enforced): it pins one typeface, because `system-ui` is much wider on the Linux CI runner than on macOS and width assertions would pass locally but fail in CI.
- Git hooks live in `scripts/hooks/` and run from there — no copy in `.git/hooks`. `bun install` activates them (`prepare` sets `core.hooksPath`); `scripts/gitHooks.test.ts` fails `bun test` while they are inactive
- CI/CD: pre-commit runs no E2E. A push to `main` runs the full suite on GitHub (`.github/workflows/ci.yml`); green → the `production` branch moves → the NAS deploys it by polling (`scripts/nas-pull-deploy.sh`, README › Automatic deploy).

## Plan Review (automatic)

In plan mode, `ExitPlanMode` is gated by `scripts/plan-review-gate.ts` (registered in `.claude/settings.json`). It denies the call until this round has (1) run the blind `plan-alternatives` search with the prompt the gate rendered from the plan's `## Problem` section (a search from an earlier round still counts while that section is unchanged — the search sees nothing else), (2) recorded a `Verdict:` in `## Alternatives`, (3) run `plan-reviewer` after the search — at most twice per search, the second run only after a `high` in the first (`scripts/plan-review-cap.ts`; open `high`s of a capped run reach the user as the gate's `systemMessage`), and (4) added `## Runtime cost` when `## Files` touches a runtime path (`scripts/plan-review-runtime.ts`) — and returns `scripts/plan-review-protocol.md` with the missing steps as the reason. A deny here is expected behaviour, not a bug — follow the protocol, then call `ExitPlanMode` again. The gate never returns `allow`, so the user's approval dialog always happens.

The search never sees the plan's solution: a reviewer that does only polishes it. Its effort tier (`short`/`full`) is derived mechanically from the plan's `## Files` section by `planTier` in `scripts/plan-review-plan.ts`, the only statement of that rule; skipping is never possible, only the short run for trivial plans.

Criteria live in two files, each the only source for its part: `.claude/plan-alternatives-criteria.md` (problem statement, what counts as better, search procedure, comparison & verdict) and `.claude/plan-review-criteria.md` (everything else; it applies `.claude/review/checks.md` + `duplication-probes.md` to plans by reference rather than copying them). Agents, `/plan-review` and the protocol point at them.

Debug: `PLAN_REVIEW_GATE_DEBUG=/path/dump.jsonl` logs each hook payload plus the decision — a gate that silently passes looks exactly like a broken one.

Agent limits: `review-changes` (read-only Bash) and `plan-alternatives` (no reads outside repo + scratchpad, writes only to the scratchpad) run under a `PreToolUse` guard in their frontmatter, `scripts/agent-guard.ts`, which fails closed. Frontmatter hooks need the workspace trust dialog accepted, and the `general-purpose` fallback runs without them.

## Code Review (automatic)

**Two triggers, both by hook, never on your own initiative** (`scripts/review-stamp.ts`, `Stop` hooks in
`.claude/settings.json`): (1) **once after the first implementation** — the `Stop` hook ends the first turn
that leaves unreviewed changes with a "Post-implementation review" message, once per `HEAD`; later tweaks
are not reviewed; (2) **the user's commit**, only if the tree changed since the last review: when
`git commit` finds changes no review has seen, the pre-commit hook wakes this session with a "Commit
review" message and the commit waits. In both cases, in that turn:

1. Run subagent `review-changes` with exactly the prompt the message gives — a tree range covering only
   what is new since the last review, so nothing is reviewed twice. How to call it, and the fallback
   when it does not resolve, live in `.claude/commands/review.md` (it also serves a manual `/review`).
2. Triage (below), weighing what this chat decided on purpose. Fix confirmed findings in the working
   tree; never stage or commit yourself — the pre-commit hook adds the fixes of either review to the
   commit (`scripts/reviewFixes.ts`): only the fix hunks, and only in files the commit contains. It names
   fixes in files left unstaged, and blocks once when a fix does not apply or a commit review touched a file
   outside the reviewed changes.
3. End the reply with one status line: `REVIEW: clean`, `REVIEW: fixed`, or `REVIEW: open <n>` for
   findings only the user can decide (those block the commit). Until that line comes the commit
   keeps waiting — a turn without it (e.g. while the subagent runs) changes nothing; after 15 minutes
   the hook gives up and blocks.

Fixes from a review are stamped with it and never reviewed again — that is what ends the chain.
**Never review the changes yourself** — the check rules live in `.claude/review/` (`checks.md`,
`duplication-probes.md`) and belong in the subagent's context, not this one.

**Triage:** verify each finding instead of adopting it. The reviewer marks confidence as
`[proven|conjecture]` (not `certain/likely/guess`) and anchors findings as `<File › Symbol>` rather
than `file:line` — verify a `conjecture` by opening the symbol.

**Report to the user — maximum brevity:** one status line, then only **open** findings and real
decisions for the user. **Fixed findings stay silent** (visible in the diff). Dropped ones are named
on **one** line without reasons — by their anchor, since this reviewer issues no IDs
(`dropped: <File › Symbol>, …`). ⚠️ There is **no artifact and no gate** here, so
the diff is the only evidence: *dropped* is fine, *unmentioned* is not — an unnamed finding disappears
without trace.

**Runtime gates:** the agent only names them (`GATES:`); you run them afterwards.

## Code Rules

- Extract repeated string literals (modes, statuses, quadrants) into `lib/constants.ts` with types in `lib/types.ts` — never scatter raw literals across files. `lib/constants.ts` is at its line cap, so new feature-scoped constants go into a `lib/<feature>Constants.ts` module (e.g. `lib/tagConstants.ts`)

## Key Rules

- **Always Bun**: use `bun` / `bunx` for ALL package management, scripts, one-off evals (`bun -e`), and registry queries (`bun info`) — never `npm`, `npx`, `node`, `yarn`, or `pnpm`. Only documented exceptions (need Node's module loader): `npx shadcn@latest add <name>` and the Playwright test *runner* (`npx playwright test`). Playwright browser install still uses `bunx playwright install`.
- **Always Radix for UI primitives**: build interactive UI on Radix (via the unified `radix-ui` package, imported as `import { X as XPrimitive } from 'radix-ui'`) through shadcn wrappers in `components/ui/`. Never hand-roll tooltips, popovers, dropdowns/menus, dialogs, progress bars, switches/toggles, tabs, etc. — add the shadcn component (`npx shadcn@latest add <name>`) or compose the Radix primitive instead.
- All user-facing text in **German** — everything the developer reads is **English**: code
  comments, test titles, commit messages, identifiers, docs. The German/English line runs between
  the UI and the codebase, not between file types. German survives inside developer text only as a
  **quoted** citation of UI copy (`// the toolbar button "Einrücken"`). Enforced by
  `bun run lint:lang` (`scripts/check-language.ts`, wired into `pre-commit` and `commit-msg`); its
  predicate is umlaut-or-stopword outside quotes, so a bare German compound label slips past — that
  residue is the review agent's, per `.claude/review/checks.md` § "Style & Conventions".
- Max 200 lines per file — split if exceeded (excludes test code: `*.spec.ts`, `*.test.ts` and everything under `e2e/`)
- `NOTES_ROOT` env var points to data directory
- `revalidatePath()` after mutations (skip on `dynamic = 'force-dynamic'` pages — they rebuild every request)
- **Next.js docs from the installed version:** this Next.js release may differ from your training data — before writing Next.js code, read the relevant guide in `node_modules/next/dist/docs/` (shipped with the installed `next`) and heed its deprecation notices. Commands and experimental flags in those docs still yield to the rules here (Always Bun, no experimental features).
- No database, no experimental Next.js features, no new packages without updating this file
  - Opt-out, not a feature: `experimental.agentUpgrade: false` (with `agentRules: false`) stops `next dev` from writing a Next-managed `AGENTS.md`; CLAUDE.md stays the only agent instruction file.
  - Exception: `experimental.proxyClientMaxBodySize` in `next.config.ts` is required to raise Next.js's default 10 MB proxy body buffer so large audio/video attachments (>10 MB) pass through intact.
- When a missing type definition or API is needed, propose installing a proper package — never write manual shims or workarounds when a package exists. Update this file when adding a package.
- Every imported package must be a **direct dependency** in `package.json` — never rely on transitive deps (they break in clean Docker installs)
- Tags are hierarchical, slash-separated (e.g. `dev/python/fastapi`)
- No logout in the UI (decided by the user): a session ends when its cookie expires or is cleared; the `/login` mount purges the SW page cache. Do not re-add a logout control without asking.
- All features must work offline — the app is a PWA with a service worker; never assume server data is fresh or available
  - Exception (decided by the user): the **"Dokumente"** view (paperless-ngx, `/documents`) is online-only, because it must keep **no second copy** of the documents anywhere. Offline it shows "Dokumente sind nur online verfügbar"; a cold offline load of a never-visited `/documents` gets the generic offline page. Mechanism: architecture `routes.md` § "paperless passthrough".
- paperless env: `PAPERLESS_URL` + `PAPERLESS_TOKEN` (server-only; either unset = feature off).

## Style Rules

- Always Tailwind CSS — never inline `style={{}}`
- Never hardcode colors (`bg-blue-500`, `#fff`) — use semantic tokens (`bg-primary`, `text-muted-foreground`)
- Never use `dark:` prefix — CSS variables in `app/globals.css` handle light/dark
- `cn()` with object syntax only: `cn("base", { "bg-accent": isActive })` — never ternaries or `&&`
- Shared visual classes go in `app/custom-components.css`, not per-component (exception: see `styling` skill)
- Use shadcn/ui from `components/ui/` — never raw HTML when a shadcn equivalent exists
- To add a color: define in `:root` + `.dark` in `globals.css`, register in `@theme inline` (exception: see `styling` skill)

## Approved Packages

```
uuid zod gray-matter cmdk
shadcn/ui next-themes radix-ui lucide-react
class-variance-authority clsx tailwind-merge tw-animate-css
@uiw/react-codemirror @uiw/react-markdown-preview @codemirror/lang-markdown @codemirror/search @codemirror/commands @codemirror/view @codemirror/state
unist-util-visit @types/mdast
@serwist/turbopack serwist
@diffusionstudio/vits-web
@types/bun
@playwright/test
next react react-dom
typescript @types/node @types/react @types/react-dom @types/uuid
tailwindcss @tailwindcss/postcss
eslint eslint-config-next @stylistic/eslint-plugin
shadcn esbuild-wasm
```

- `esbuild-wasm` is required by Serwist's `createSerwistRoute` (`app/serwist/[...path]/route.ts`), which bundles `worker/sw.ts` with esbuild.

- `@diffusionstudio/vits-web` powers **natural neural read-aloud** (Piper/VITS in-browser via its transitive `onnxruntime-web`). Runs in a **Web Worker** (`lib/neuralTts.worker.ts`, driven by `lib/neuralTtsClient.ts`) so the heavy WASM synthesis never blocks the UI thread; `lib/neuralPlayer.ts` chunks the text (`NEURAL_CHUNK_MAX` — whole-note synthesis overruns the model's memory) and pre-synthesizes the next chunk during playback for gapless audio. Voice models download from HuggingFace on first use and cache in OPFS (offline after that); the ONNX/phonemizer WASM load from CDNs (cdnjs/jsdelivr), so neural TTS needs network on first use and falls back to the Web Speech API (`hooks/useSpeech.ts`) when unavailable/offline.
- Its emscripten glue references Node built-ins (`fs`/`path`/`crypto`) in dead Node-only branches. `next.config.ts` `turbopack.resolveAlias` stubs these to `lib/emptyModule.ts` **for the browser bundle only** (`{ browser: … }`), leaving server-side `fs`/`path`/`crypto` untouched — without this the client build fails to resolve `fs`.
