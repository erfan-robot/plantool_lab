# Neweb SLM Factory Runner · selfplan-v3.1-strict (Deno 2)

**V3.1 correction (separate experiment):** V3 real local SLM calls returned JSON but combined fields from different optional action variants; strict runtime parsing correctly rejected them. V3.1 uses a discriminated `oneOf` schema with singleton action enums, per-branch required keys only, and `additionalProperties:false` on each branch and each edit item. The edit branch requires exactly the number of trusted targets. Only currently eligible actions are advertised: edit while retry budget remains, repair only after a fresh failed edit with repair capacity, inspect only remaining configured IDs, and finish always. Prompt examples correspond only to eligible action shapes and specify omitting unused fields entirely. Runtime validation and independent pre/post gates are unchanged.

On malformed response, local telemetry records sanitized known top-level field names, key count, unknown-key count, JSON shape and recognized action enum; it does not persist unknown key names, response values, or full prompts. Malformed JSON errors are generic. Timing/check accounting remains unchanged. The actual CLI dummy endpoint verified the exact outbound schema and telemetry; real Ollama support for `oneOf` and resulting small-model quality remain unverified. If a local Ollama version cannot enforce `oneOf`, test a separately versioned deterministic two-stage schema rather than silently accepting extraneous fields. Compare both arms with identical V3.1 inputs; never attribute the schema correction to Plantool alone.


**Separate experimental factor:** a bounded, local, self-managed plan/action
pilot on the same frozen P1 input for original Plantool versus improved fork.
The model may request its own small repair ticket after a genuine rejected
edit, inspect actual allowlisted source, attempt deterministic exact edits,
or stop. Existing P1 requirements and common product gates are immutable.
This is not arbitrary coding, full autonomous Neweb v0.1, or OS sandboxing.
No generated runtime module is executed; only a trusted static source gate.
Real full-milestone closure is explicitly disabled.

## Run (serial baseline)

Use a clean independent seed checkout of the exact common immutable P1 tree,
external pinned native adapter, common trusted static gate and identical
model/settings/limits in both arms. Adapter config must permit self-planning.
Deno 2, Git and local Ollama only; no external dependencies, no push/deploy.
The runner clones locally; seed is never modified. The candidate/current
accepted clones live outside the seed, in the new output directory.

```sh
DENO=/absolute/path/to/deno
GIT=/usr/bin/git
RUNNER=/absolute/path/to/runner-selfplan-strict/runner.ts
CONFIG=/absolute/path/to/arm-v3.json
OUT=/absolute/path/to/new-v3-run
"$DENO" run --no-config --no-lock --no-npm --no-remote \
  --allow-read --allow-write --allow-run="$GIT,$DENO" \
  --allow-net=127.0.0.1:11434 "$RUNNER" "$CONFIG" "$OUT"
```

If the adapter executable differs, add its exact trusted path to the parent
run permission. Native adapter itself has its own fixed trusted permissions.
Keep both arm plans and outputs separate, model server single and serial;
no contention/interleaving in this baseline. Same exact command/config resumes
an interrupted run, never resets elapsed budget. Keep state, candidate clones,
logs and reports private. Stop and inspect if interrupted publication HEAD
is dirty or mismatched; do not override the journal. No concurrent writers.

## Trusted configuration

V3 is a distinct runner, not a replacement for the V1/V2 experiment ZIPs.
Reuse the V2 static-only policy and add top-level `selfPlan` (values below are
illustrative scope; real files/hash/hint must be independently chosen). Both
arms use the same common gate/hint and exact old strings, not expected new
answers. `gateFailureHint` describes the immutable test criterion without
revealing an expected replacement; raw check failures are retained locally,
not sent in full to the model.

```json
{
  "schemaVersion": 1,
  "selfPlan": {
    "rootKey": "NEWEB-3",
    "maxActions": 8,
    "maxRepairs": 2,
    "inspectItems": [
      {"id":"api-barrels","files":["packages/engine/packages/api/api.d.ts","packages/engine/packages/api/index.ts"],"mode":"type-exports","maxBytes":1200}
    ],
    "gateFailureHint": "Static gate requires existing compatible API type exports and unchanged surrounding source; inspect actual barrels."
  },
  "seed": "/absolute/clean-frozen-P1",
  "expectedTree": "e21f22136be8bfb0b3b45316ca0fbf73a237b2ad",
  "gitExecutable": "/usr/bin/git",
  "adapter": {
    "executable": "/absolute/deno",
    "args": ["run","--no-config","--no-lock","--no-npm","--no-remote","--allow-read","--allow-run","--allow-env","--allow-sys","/absolute/adapter.ts","/absolute/v3-adapter-config.json"]
  },
  "model": {"endpoint":"http://127.0.0.1:11434/api/generate","name":"exact-local-model","fixture":false,"context":4096,"maxTokens":1024,"seed":1},
  "limits": {"wallMs":240000,"modelMs":60000,"checkMs":20000,"adapterMs":20000,"attemptsPerTicket":3,"maxTickets":1,"maxPromptBytes":10000,"maxResponseBytes":65536,"maxFileBytes":16000},
  "commonGates": "Identical frozen product constraints; one bounded static checkpoint only",
  "tickets": {
    "NEWEB-3": {
      "taskHint":"Inspect the actual API barrels and correct the obsolete type export references. Preserve the rest of each source file; the full strict runtime milestone remains open.",
      "files":[{"path":"packages/engine/packages/core/index.ts"},{"path":"packages/engine/packages/core/index.d.ts"}],
      "check":[],"tests":["factory-gate/neweb3.test.ts"],"expectedTests":1,
      "read":["packages/engine/packages/core/index.ts","packages/engine/packages/core/index.d.ts"],
      "gateFiles":[{"path":"factory-gate/neweb3.test.ts","source":"/absolute/trusted/neweb3.test.ts","sha256":"REPLACE_WITH_EXACT_SHA256"}],
      "staticOnly":true,"closeTicket":false,"editMode":"replace-exact","contextMode":"compact",
      "editTargets":[{"path":"packages/engine/packages/core/index.ts","old":"./../api/api.ts"},{"path":"packages/engine/packages/core/index.d.ts","old":"./../api/index.d.ts"}]
    }
  }
}
```

The root must be selected by native `next`; only that frozen root and its own
flat new repair children are eligible for subsequent model actions. All use
the same root microstep gate. A different ready milestone or exhausted native
queue stops instead of generalizing the gate. Max 8 actions, 2 repair records,
bounded edit retries, one accepted common microstep. Real budget must be
240000ms after isolated setup, including all model/tool activity and unknown
interruption downtime. A local in-flight Git operation may finish after the
wall deadline; no more accepted/ref publication is started after a budget
check. `fixture:true` permits shorter synthetic runs; never use fixture mode
for real SLM measurements.

## Four allowed model actions

- `{"action":"edit","edits":[{"path":"...","old":"...","new":"..."}]}`. Exactly one for each trusted target. Old text must occur once, no duplicate, overlap, no-op or unexpected file change. Existing UTF-8 bytes preserved outside ranges. No full file reconstruction. Candidate clone is disposable.
- `{"action":"inspect","target":"api-barrels"}`. Only trusted config IDs, one read per item; tracked files, type-export matching lines only, bounded bytes, no arbitrary paths or network. Actual observations saved and returned in subsequent model prompts. No runtime execution.
- `{"action":"repair","title":"...","description":"..."}`. Only after a fresh actual rejected edit (not preemptive); bounded technical strings and unique local title/description. Parent is fixed to original frozen root, never model-selected. At most two local child tickets, no nesting/cycles, no status/done/acceptance marking, no normative P1 changes. New native ticket is todo with unmet criteria. Native next is retrieved again and the model sees its own saved repair records. Repair is local planning, not evidence of implemented functionality.
- `{"action":"finish","reason":"..."}`. Stop voluntarily; no status change or completion claim.

Each model call uses local Ollama `/api/generate`, temperature 0, fixed seed,
`think:false`, configured context/token cap and strict JSON action schema.
Prompt uses compact selected/root key/title/description, fixed common gate and
hint, exact old targets (not full files, no expected new answer), actual local
repair/inspection state and bounded rejection feedback. Neither model shell
nor arbitrary model tool actions are accepted. Model-supplied free-text reason
is not trusted as verified outcome. Reject extraneous JSON fields.

Trusted native adapter protocol (separate V3 adapter):

- `next REPO` → `{ticket:{id,key,title,context}}` or `{ticket:null,reason}`.
  Normalized context must contain key/title/description. Read-only, no commit.
- `create REPO FROZEN_PARENT_ID PROPOSAL_PATH` → `{ok:true,ticket:{id,key,title}}`.
  Proposal file runner writes `{title,description}` only. Adapter creates the
  native record; runner validates just one new task under exact parent, open
  todo, no execution evidence, no existing record/code changes, regenerates
  existing `PLAN-INDEX.json`, commits plan-only patch locally.
- No accept action implemented/called by V3.

## Pre- and post-commit evidence and stopping

For actual code edits only (not model deliberation or read-only inspect),
run the fixed external SHA-256-pinned **static source** Deno test before
code commit. Verify path scope and commit parent/tree, exact file bytes,
rerun the same trusted gate against the clean exact committed candidate tree,
and verify the candidate HEAD/tree remains unchanged before local-file-only
fast-forward of accepted clone. Failure at either step leaves the accepted ref
untouched. Static gate must read source text and never import/execute candidate
code. The fixture-only test harness receives a phase marker solely to exercise
a deterministic post-commit-only failure; real runs receive no phase marker,
so real gate command is identical before and after commit. No full strict
TypeScript candidate claim; existing legacy strict diagnostics are a separate
baseline. Operator can independently run actual TypeScript diagnostic delta
and legacy smoke after accepted microstep outside the measured pilot.

`code-*.patch` and `repair-*.patch` are separated. Candidate-only patches and
commits from failed publication/check are not accepted; read `state.json`
(authoritative accepted HEAD, records and journal). `summary.json` reports
accepted common microsteps, full milestones always 0, open repair keys,
frozen root still open, rejected/attempt counts and timings. `metrics.jsonl`
records retrieval/creation, inspection observations, actual SLM wall/eval and
reported tokens (null if unavailable), prompt bytes, rejection and gate
pre/post evidence. Each local repair plan is isolated from other arm/seed.

Timing: total run wall from setup completion, actual model HTTP wall, native
adapter wall (with its native per-command telemetry on stderr), deterministic
review including candidate/Git/gates, inspection elapsed, conservative resume
wall gap, serial scheduled waiting = 0 and unexplained/unattributed wall.
These are wall timings, not CPU/model-token precision. Interrupted activity
can yield unattributed time; no gap is credited back. Interleaving A/B is not
implemented here and would be a different scheduled experiment. Do not compare
ticket counts as productivity; compare accepted common gate outcomes, elapsed,
rejections/rework and required human blockers for identical conditions.

The restricted runner is a cooperative safety control, not OS isolation:
trusted gate and adapter paths/config may run their approved fixed commands;
source code isn't executed in V3; no arbitrary model commands. Don't place
secrets in seed or inspect areas. Full autonomous coding would require a real
isolated process/OS boundary and a separately calibrated full acceptance gate.

## Tested

```sh
deno test --no-config --no-lock --no-npm --no-remote \
  --allow-read --allow-write --allow-run=git,/usr/bin/git,deno \
  --allow-net=127.0.0.1 runner.test.ts
```

4/4 tests passed, strict Deno check and lint green on Linux Deno 2.9.10.
Actual CLI synthetic fixture: premature repair refused, read-only inspect
reveals only actual type-export lines, wrong exact edit fails protected static
gate, native-protocol mock creates local open repair child, next model input
sees its own repair-native selection, correct exact edit passes independent
pre/post-commit gate. Frozen root record byte-identical, distinct code/plan
patches, zero full completion, no new model calls on finished resume.
Separate controlled synthetic post-commit-only protected test failure leaves
accepted HEAD at seed and source unchanged. The real original/fork adapter
native interoperability is verified separately. V3.1 adds unit/CLI verification of exact discriminated state-dependent requests and redacted malformed-action telemetry. No genuine model result,
Mac timing or full Neweb runtime/typecheck acceptance claimed by this kit.
