# Neweb planning-refinement experiment

This is a **new, separate** experiment, not a change to the original lobby-toolkit comparison.
The source is the public Neweb repository at the immutable commit in manifest.json. Neither
arm modifies Neweb main. Both get the same PRODUCT-GATES.md, exact source tree, Deno version,
Plantool version, model, settings, resource budget, and independent acceptance review.

## Preparation

1. Make two isolated local Neweb checkouts at the manifest source commit.
2. Initialize the pinned tools/plantool submodule in each. Check the source commit/tree,
   submodule SHA, and supplied patch SHA-256 against manifest.json.
3. For each arm, run git apply --check on its own patch, then apply it. Stage only
   .plan/ and PLAN-INDEX.json in the disposable checkout and compare git write-tree
   with the expected arm tree; this tree includes the unchanged product source.
   Keep the starting plan commit and patch immutable outside the agent's worktree.
4. Run both native plan validate and plan check. Both start with NEWEB-3 ready.
   P0 differs from the original baseline only by opening NEWEB-1 from in_planning to
   todo, with the native updatedAt timestamp; otherwise it would have no ready
   tickets. P1 is the exact independently validated planner patch. Do not copy
   P1's refined requirements into P0: the common product gates are shared separately.
5. Freeze a common export target (or restrict both runs to earlier milestones).
   Choose the same model/hardware, context settings, wall-clock and token limits.
   Run serially on one machine or on two genuinely equivalent isolated machines;
   no contention or shared mutable working tree.

## Implementation rounds

Agents retrieve existing tickets using the same pinned Plantool. They may record local
claim/status, factual evidence and met criteria, but may not create tickets, change
normative acceptance text, dependencies or product decisions. If a necessary change
doesn't fit the frozen plan, report the gap or submit a separate proposal for review;
do not quietly rewrite the plan. Both additionally see the common product gates.
No production deployment, paid tools or external user data. Stop at the agreed budget.

Return a code patch, separate plan-status/evidence patch and measured data; preserve the
starting plan and code. Check both resulting plan diffs for forbidden normative changes.
For an independent review use the same commands, expected observations, and failure
thresholds for each arm, even if a plan contains a different number of tickets. Blind
reviewers to the arm where practical. Do not use the producing agent's acceptance
ticks as evidence by themselves. Do not compare number of tickets closed as the main
metric: compare accepted common milestones per observed time/budget, actual tests,
errors/rework, blocked gates and required human intervention.

This test isolates **planning refinement**, not original-vs-fork tool effects. A
later comparison changes only the tool and keeps a single frozen plan identical;
compatibility with the original tool must first be verified. No coding runs,
product tests, or measured coding benefit exist yet.
