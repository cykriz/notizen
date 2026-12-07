This plan has not been through the automatic plan review yet. **Missing: {{STATUS}}.** Work through the
steps below that are still missing, in this order — they do not replace any step of your planning, they
come before it. What the plan sections must contain lives only in `.claude/plan-alternatives-criteria.md`.
Measurements and explanations go into `## Context` (criteria file § "Context").

1. **Plan sections.** The plan `{{PLAN_PATH}}` needs a `## Problem` section and a `## Files` section in the
   format of the criteria file § "Problem statement" and § "Files". If `## Problem` was missing, add both and
   call `ExitPlanMode` again **now** — the gate renders the search prompt from that section, and the prompt
   below is not usable yet.

2. **Blind alternatives search.** Agent via the Agent tool, **synchronously** (`run_in_background: false`),
   `subagent_type: "plan-alternatives"`. The prompt is **exactly** the block between the lines below — copy
   it verbatim, add nothing before or after it, no summary of the plan, no hint at your solution. The gate
   counts a search only when the prompt is this frame and nothing else.

   ----- prompt start -----
{{ALT_PROMPT}}
   ----- prompt end -----

   **Fallback**, and only when the call fails with an unknown `subagent_type` (the agent registry is built
   at session start): exactly one attempt with `subagent_type: "general-purpose"` and the same block,
   preceded by this line and nothing else: `{{ALT_FALLBACK_PREFIX}}`

   If the search answers `PROBLEM-INSUFFICIENT`, fix `## Problem` as it says, call `ExitPlanMode` again
   for a freshly rendered prompt, and run the search again with it. The gate cannot tell this answer
   from a real search — rerunning rests on you, and skipping it is a deviation the reviewer reports.

3. **Compare and vote.** Put the best approach the search found beside the plan and write the
   `## Alternatives` section as the criteria file § "Comparison & verdict" prescribes. Is the alternative
   better: rework the plan onto it (`Verdict: adopted`), or put the deviation to the user with
   `AskUserQuestion` before `ExitPlanMode` (`Verdict: user`). Never an invented improvement — no better
   approach is `Verdict: keep`.

4. **Start the reviewer** — after the search, so it reviews the final plan including the comparison. Agent
   `plan-reviewer`, **synchronously**, `subagent_type: "plan-reviewer"`. The prompt contains exactly two
   things:
   - the plan path `{{PLAN_PATH}}`
   - the user's **verbatim** original request from this session — no summarising, no rephrasing, no
     additions of your own interpretation. The reviewer is meant to judge without bias whether the plan
     solves the question that was actually asked.

5. **Validate the findings yourself, don't adopt them.** The reviewer works in an empty context and can
   be wrong. For each finding: read the evidence (`file:line`), respect the `Confidence` field, and
   always verify `guess` yourself. Whatever does not hold gets dropped — with a reason.

6. **Fold the justified findings straight into the plan file.** You may edit the plan file in plan mode.
   Leave out cosmetics; only what genuinely makes the plan better or more correct. Review again **only**
   when the gate says `plan-review-round-2` (the first run had a `high`): same prompt plus a last line
   `Round: 2`. Never a third run — the gate shows the second run's open `high` findings to the user itself.
   `plan-review-pending`: a background reviewer has not reported yet — wait for it. `plan-review-blocked`:
   put the blocking point to the user with `AskUserQuestion` (step 7). `runtime-cost`: add `## Runtime
   cost` (criteria file § "Runtime cost").

7. **Decisions that belong to the user:** on `VERDICT: blocked`, on `Verdict: user`, or for `Q` questions
   that cannot be answered from the plan and the code, use `AskUserQuestion` — **before** `ExitPlanMode`.
   Anything you can decide yourself you decide yourself and record in the plan.

8. **Output to the user — maximum brevity.** Two status lines, `Alternatives: <verdict> — <carrying
   evidence>` and `Auto review: N findings`, then only what you could **not** decide yourself. **Adopted
   findings stay silent** — they are visible in the plan file. Dropped ones are named on **one** line
   without reasons (`dropped: F2, F5`); that line is the user's control over false positives, so *dropped*
   is fine but *unmentioned* is not. **No** review markdown, **no** code block, no tilde block, no table,
   no meta prose about hooks or about a tool having blocked you.

9. **Then call `ExitPlanMode` again.** The gate lets the call through, and the user gets their approval
   dialog as usual.

If an agent errors out or the reviewer returns `VERDICT: failed`: once is enough — say so in one line and
call `ExitPlanMode` again. A started call counts for the gate even when it failed.
