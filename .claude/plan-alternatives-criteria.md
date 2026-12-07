# Plan Alternatives Criteria

The single source for the **blind alternatives search** that runs before every implementation. A plan's
own review polishes the plan's solution; this search starts from the problem alone and looks for a
fundamentally better one.

Consumers, each pointing here instead of copying:

- **Subagent `plan-alternatives`**: § "Problem statement" (input check), § "What counts as better",
  § "Search procedure".
- **Main agent**, guided by `scripts/plan-review-protocol.md`: § "Problem statement", § "Files",
  § "Context", § "Runtime cost", § "Comparison & verdict".
- **`plan-reviewer` and `/plan-review`**: § "Problem statement", § "Context", § "Runtime cost" and
  § "Comparison & verdict", through the lines in `.claude/plan-review-criteria.md` § "Generic Quality".

The gate (`scripts/plan-review-gate.ts`) parses the headings `## Problem`, `## Files`, `## Runtime cost` and
`## Alternatives` verbatim. Their content may be German; the headings stay as written.

## Problem statement

The `## Problem` section holds everything the search gets and nothing else. It must stand on its own:

- **Problem**: what goes wrong today or what is missing, in terms of behaviour, not of code to write.
- **Guarantees**: the goals as checkable guarantees in the form "X cannot silently diverge from Y",
  "X cannot happen without Y noticing". Never "we build Z": a goal that names a mechanism hands the search
  the plan's solution.
- **Constraints**: what any solution must respect — project rules, approved packages, runtime limits,
  existing interfaces that stay. Name the files a constraint comes from.
- **No solution terms**: no new module names, functions, libraries or mechanisms the plan chose.

Missing, solution-shaped or too thin to judge a solution against → finding of severity **high**. The search
answers `PROBLEM-INSUFFICIENT` in that case instead of searching.

## Files

`## Files` lists every file the plan touches, one per line as `` - `path` `` relative to the repo root, marked `(new)` for new files
and `(rename)` for pure renames. The gate derives the search tier from it (`planTier` in
`scripts/plan-review-plan.ts` is the only statement of that rule). An incomplete list or a wrong marker
lowers the tier and is therefore a finding of severity **high**.

## Context

`## Context` holds measurements, explanations and background — nothing the plan decides. A later review
run is capped (`scripts/plan-review-cap.ts`), so a reviewer may never see what is added after it: keep
anything that decides outside `## Context`, where the next run, if there is one, reads it as the plan.
A decision, approach or file change placed under `## Context` is a finding of severity **high**.

## Runtime cost

`## Runtime cost` is mandatory once `## Files` touches a runtime path (`scripts/plan-review-runtime.ts`,
the only list of them; the gate denies `runtime-cost` without it). Per run in production: every model,
tool and context call the change causes, with count and size — measured where the source allows it
(e.g. `bun -e` over `renderCompact`, byte counts of the files read), otherwise marked `[Assumption]`. Without numbers
the reviewer can only judge prose.

## What counts as better

An alternative is better only when it is **at least as safe** and also

- needs less code, or
- is cleaner: fewer parallel definitions of the same thing, less discipline required, deviations caught
  mechanically (types, runtime checks, tests that cannot be skipped) instead of by review, or
- costs fewer runtime tokens per production run, judged by `.claude/review/checks.md` § "Runtime Tokens"
  — a cheaper mechanism (one bulk call instead of a chain, knowledge loaded only on demand) is found only
  without the plan's solution in view.

Ideal is all three at once. **Less safe is never better**, however small. A tie is not better. An
alternative that needs a package outside `CLAUDE.md` § Approved Packages counts its approval as rework,
not as a free win.

## Search procedure

Start from the problem, not from the repo: read repo code only to confirm constraints, never as the
template of a solution. Never read `~/.claude/plans/` or any plan file — the plan's solution is withheld
on purpose. Write only into your scratchpad directory.

First check the problem statement against § "Problem statement"; if it fails, answer only
`PROBLEM-INSUFFICIENT: <what is missing>`.

**Tier `full`:**

- At least two **fundamentally different** approaches — a different architecture, library or mechanism,
  not variants of one idea. Include the direct, obvious approach as the baseline.
- Check every approach against every guarantee: how is a deviation caught, and by what — the compiler, a
  runtime check, a test, or only discipline?
- Research is allowed (docs, library sources, known patterns). Cite the doc page you rely on.
- When an approach's safety rests on the type system, prove it with a prototype in the scratchpad that
  typechecks, including a negative control that fails to typecheck when the guarantee is broken.
- Estimate the code size per approach in lines, against the code it replaces.

**Tier `short`** (trivial plans — one small file, docs only, or renames):

- No research, no prototype, at most about 10 tool calls.
- Only two questions: does an existing mechanism in the repo already carry the problem, and is there an
  obviously shorter way than the direct one?

**Both tiers:** "nothing better than the direct approach" is a valid and expected answer. Never invent an
improvement to have something to report; an approach you would not recommend yourself is not `BEST`.

## Comparison & verdict

The main agent puts the search's `BEST` beside the plan and writes `## Alternatives`:

```
## Alternatives
Tier: full | short
Best found: <mechanism in one clause, or "nothing beyond the direct approach">
Safety: <plan vs. alternative — which guarantees each one catches mechanically>
Code: <plan ~N lines vs. alternative ~M lines>
Cleanliness: <parallel definitions / discipline needed, plan vs. alternative>
Runtime tokens: <plan vs. alternative, per production run — or n/a (no runtime path in ## Files)>
Rework: <what switching costs now>
Verdict: keep | adopted | user — <the carrying evidence>
```

- **One verdict**, never an option list without one. `keep`: the plan is at least as good. `adopted`: the
  plan was reworked onto the alternative. `user`: the alternative is better but switching is the user's
  call — ask with `AskUserQuestion` before `ExitPlanMode`.
- **Carrying evidence**: the one fact the verdict rests on — a prototype that typechecks (path), a doc
  page, a line estimate with what it counts. Uncertain parts are marked `[Assumption]`.
- **Judge by § "What counts as better"**: `keep` while the alternative wins on a criterion without losing
  safety is wrong; so is `adopted` for an alternative that only differs.
- The reviewer checks this section: a missing section, a verdict without evidence, or a verdict that
  contradicts the comparison lines → finding of severity **high**.
