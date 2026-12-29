# Local SLM Factory Runner · compact-exact v2 (Deno 2)

**Separate experiment factor:** v2 adds a compact normalized-context projection and deterministic exact-text edits for a static-only pilot. The original full-file/full-context protocol remains the default. Do not mix v1 and v2 results as if only the Plantool tool changed. Both arms of a comparison must use identical runner variant, policy, context mode, model, input and independent gate.

## Compact exact mode (operator opt-in)

Add the following fields to the existing trusted ticket policy (the values below are illustrative obsolete text, not an expected answer). Existing `staticOnly:true`, `closeTicket:false`, `check:[]`, independent SHA-256-pinned `gateFiles`, exact `read` paths, and explicit `files` are still required.

```json
{
  "contextMode": "compact",
  "editMode": "replace-exact",
  "editTargets": [
    {"path": "src/module.ts", "old": "./obsolete.ts"}
  ]
}
```

- `contextMode:compact` parses the adapter’s already normalized JSON and projects only the selected ticket key/title/description. Any mismatching or absent description is a blocker; no silent fall-back to the full context. All original native adapter retrieval still happens, so the measured change is **model prompt projection**, not a retrieval-speed measurement.
- `editMode:replace-exact` sends only the declared paths, exact old strings, common constraints, `taskHint` and bounded prior failure to the model. The same directory inventory/hint should be supplied to both arms, but never the expected new string. The required reply is `{"edits":[{"path":"src/module.ts","old":"./obsolete.ts","new":"..."}]}`.
- Every authorized target must occur exactly once in its original UTF-8 file; no duplicates, overlapping ranges, absent/multiple matches, unauthorized old strings, empty/no-op, extra fields, or newline injection into single-line replacements. All targets must have exactly one edit. The deterministic operation preserves the rest of each file, including UTF-8 BOM/CRLF. It neither sends nor accepts reconstructed full files in this mode. The protected static gate still evaluates the proposed result; exact-text conformance by itself is not product acceptance.
- Static-only micro-step only: the gate reads source text, does not execute proposed code, and no plan ticket closes. `replace-exact` cannot use `create:true` or full milestone closure. `editTargets` are trusted operator-supplied old strings, not additional prefilled new solutions.
- Metrics include `runnerVariant:compact-exact-v2`, selected edit/context modes and actual prompt bytes with model-reported tokens/timings. The old modes remain available as `full-file` and `full`; omitted options preserve v1 behavior.


**Purpose:** compare original Plantool and improved fork against the same frozen
Neweb P1, same local Ollama model and independent gates. This is a deliberately
restricted experiment, not a general autonomous software factory or security
sandbox. The producer proposes code only; deterministic gates decide admission.
No external package dependencies, SQLite, GitHub push, deployment or paid service.

## Setup / run

Prepare two separate clean seed checkouts from the exact selected frozen P1
**tree**, with the same code and normative plan. Keep adapter and trusted gate
files outside the seed and candidate. Configure each arm separately with the
same model, limits and policies; only the trusted adapter config differs. The
runner clones the seed locally into `OUT/accepted` and never writes to the seed.
Candidate clones exclude submodules by design; the adapter must use its own
pinned tool installation outside the checkout. Use one runner per arm, serially
on the same hardware; no concurrent commands editing that run. `OUT`'s parent
must exist, and `OUT` must be new for a fresh run.

```sh
DENO=/absolute/path/to/deno
GIT=/usr/bin/git
RUNNER=/absolute/path/to/runner.ts
CONFIG=/absolute/path/to/arm.json
OUT=/absolute/path/to/new-output
"$DENO" run --no-config --no-lock --no-npm --no-remote \
  --allow-read --allow-write --allow-run="$GIT,$DENO" \
  --allow-net=127.0.0.1:11434 "$RUNNER" "$CONFIG" "$OUT"
```

If using an adapter executable other than Deno, add its exact trusted absolute
path to `--allow-run`. The adapter may call its own pinned native tooling under
its separately configured trusted permissions. The runner does not grant model
commands or tool execution. `gitExecutable` is explicit, default `/usr/bin/git`.
Same command and exact config file resumes interrupted run; do not recreate or
edit its state to reset the budget. A run that has stopped returns its existing
result without new model calls. The budget is conservative wall time from setup
completion; downtime during interrupted runs counts. Git/adapter operations are
bounded, but in-flight local operations may finish after the overall limit;
no new accepted candidate is started/published after budget check. Keep output
private; it has code copies, patches, plan context/evidence and logs.

## Trusted config

Illustrative **micro-step** configuration. Replace paths, hashes, expected
future observation and model name with actual independently selected inputs;
this is not a prefilled Neweb solution. `taskHint` is the same bounded objective
and relevant real directory inventory for both arms, not expected output.

```json
{
  "schemaVersion": 1,
  "seed": "/absolute/clean-frozen-P1",
  "expectedTree": "e21f22136be8bfb0b3b45316ca0fbf73a237b2ad",
  "gitExecutable": "/usr/bin/git",
  "adapter": {
    "executable": "/absolute/deno",
    "args": ["run", "--no-config", "--no-lock", "--no-npm", "--no-remote", "--allow-read", "--allow-run", "--allow-env", "--allow-sys", "/absolute/adapter.ts", "/absolute/adapter-config.json"]
  },
  "model": {"endpoint": "http://127.0.0.1:11434/api/generate", "name": "exact-local-model", "fixture": false, "context": 4096, "maxTokens": 1024, "seed": 1},
  "limits": {"wallMs": 180000, "modelMs": 60000, "checkMs": 20000, "adapterMs": 20000, "attemptsPerTicket": 2, "maxTickets": 1, "maxPromptBytes": 10000, "maxResponseBytes": 65536, "maxFileBytes": 16000},
  "commonGates": "Same compact shared product constraints in both arms",
  "tickets": {
    "NEWEB-3": {
      "taskHint": "Bounded actual micro-step, not the complete milestone",
      "files": [{"path": "packages/engine/example.ts", "imports": []}],
      "check": [],
      "tests": ["factory-gate/static.test.ts"],
      "expectedTests": 1,
      "read": ["packages/engine/example.ts"],
      "gateFiles": [{"path": "factory-gate/static.test.ts", "source": "/absolute/trusted/static.test.ts", "sha256": "REPLACE_WITH_EXACT_SHA256"}],
      "staticOnly": true,
      "closeTicket": false
    }
  }
}
```

**Static-only micro-step:** an external, SHA-256-pinned trusted Deno test reads
exact candidate source files and checks the specific code-text change. Do not
import/execute the proposed code from the trusted static test. This mode allows
explicit `.d.ts` replacement paths, requires `check:[]`, requires every test
path to be a hash-pinned injected gate, and emits `static-test`, not strict
product typecheck. Even if green, records one local code micro-step then stops;
no native status changes, no full-ticket claim. Keep the full milestone open.
The parent must independently assess the complete real Neweb gates.

**Restricted runtime lane:** set `staticOnly:false`, fixed nonempty `check`
paths, fixed `tests` and exact expected test count. New code files require
`create:true` and explicit path. Imports allowed only as explicitly configured
local relative `.ts` modules; optional tracked `importMap:"import.map.json"`
allows explicitly configured `@alias` values with safe local TS mappings.
Model changes cannot target tests, gate files, tool/config paths, plan or
`.d.ts` declarations in this lane. Deno check/test ignore project task scripts
and package configs; no npm, remote imports, env, net, run, FFI, writes or sys
permissions. Test read permissions are denied unless exact trusted fixture
files/dirs explicitly selected; non-static mode cannot grant read scope over
editable files. Dynamic imports and obvious unsafe source tokens are refused.
This is intentionally conservative and will block much legacy Neweb code.

`closeTicket:true` is currently permitted **only for `model.fixture:true`**
synthetic verification. Real full-ticket acceptance requires a separately
approved complete criterion-specific independent gate mapping, not a simple
check/test pass; not implemented. Ordinary real pilot runs must use false.

## Adapter and model protocol

Trusted adapter executable/args fixed in config, invoked without shell:

- `next REPO`: JSON stdout `{ "ticket": {"id":"stable-id","key":"NEWEB-N","title":"...","context":"normalized native context"} }` or `{ "ticket": null, "reason":"no ready ticket / blockers" }`. Must not mutate.
- `accept REPO ID EVIDENCE_PATH`: JSON stdout `{ "ok": true }`; synthetic
  fixture-only, independently green `check` and `test`, exact code commit and
  evidence digest, only selected-ticket native status/evidence plus same-ticket
  new comments. Adapter must not commit. The runner regenerates the preexisting
  plan manifest and refuses other normative changes. Diagnostical adapter stderr
  is saved as local telemetry, not sent to model.

The local model protocol is Ollama HTTP `POST /api/generate` on explicitly
allowed loopback, no redirects. JSON schema requests `{"replacements":[{"path":"exact/allowed.ts","content":"complete file"}]}`; no model-selected commands,
no arbitrary patch paths. `temperature:0`, `think:false`, fixed seed,
`num_ctx`, `num_predict` and explicit byte caps. Only normalized ticket context,
shared constraints, editable files/import allowlist, task hint and bounded
prior failure are sent. Test source, output paths and other project data are
not deliberately sent. Byte limit is not an exact tokenizer measurement;
reported Ollama token counts are collected when available (null otherwise).
A 4K context may be insufficient for broad tickets; block/measure or use a
pre-agreed independent bounded microstep, not wider unmeasured context.

## Evidence, bounded stops, limitations

Every attempt uses a new local disposable clone. Reject malformed, disallowed,
non-changing, failing, timed-out or over-limit proposals. The static/runtime
checks are fixed and independent of model output. Scope is checked again after
gates. Only candidate code with actual passing gates produces a code-only
commit and patch. Synthetic closure creates separate plan-only commit/patch.
The accepted clone is advanced by local-file-only Git fast-forward after both
required commits exist. Rejected/aborted candidates remain local for analysis;
never treat any patch/commit in a failed candidate as accepted. `state.json`
records the exact accepted HEAD and accepted records. If stopped while a local
fast-forward is in progress, state journal reconciles a clean matching accepted
HEAD on resume; mismatch or dirty checkout is a manual blocker. JSONL events may
be interrupted mid-append; state is authoritative for accepted commits.

`metrics.jsonl`: startup/setup wall time, per retrieval wall/native timing,
model HTTP wall duration, Ollama reported prompt/eval token counts and
prompt/eval/load/total durations (nanoseconds, nullable), input prompt bytes,
actual checks, rejected/accepted attempts, stop reason. Initial smoke model
responses are synthetic and intentionally do not claim throughput/eval tokens.
`evidence-*.json`, `code-*.patch`, optional `plan-*.patch`, `state.json` and
candidate/accepted Git repositories remain outside the seed. Compare both arms
by accepted common microsteps/milestones, actual elapsed/model duration,
rejections/rework/blocked gates—not by ticket closure count alone.

The runner is a cooperative safe **restricted pilot**, not OS or hostile-code
isolation. Fixed no-permission Deno runtime is useful, but lexical source
checks cannot prove absence of malicious behavior or global test tampering.
Static-only tests should never import candidate code. Use trusted gate scripts
and adapter binary paths, no secrets or untrusted code in seed or test inputs;
run only in an isolated disposable environment if adversarial input possible.
Trusted external CLI adapter is not sandboxed by runner; operator must keep it
local/read-only except approved isolated status changes. No credentials or
external network are sent by runner. Actual Mac Ollama/Neweb productivity and
full product acceptance are not established by this cloud fixture.

## Verify the runner

```sh
deno test --no-config --no-lock --no-npm --no-remote \
  --allow-read --allow-write --allow-run=git,/usr/bin/git,deno \
  --allow-net=127.0.0.1 runner.test.ts
```

Verified on Linux Deno 2.9.10: 5 tests, all green; strict typecheck and lint
pass. The actual CLI test creates disposable Git seeds and local HTTP dummy
endpoint, wrong proposal rejected by independent Deno test, bounded retry
correct proposal passes and synthetic plan closure is separate, finished
resume makes no additional call. Second run exercises protected static-only
`.d.ts` test using narrow read access, resulting micro-step commit leaves
fixture ticket `todo`. No genuine SLM result, Neweb full gate or Mac performance
is asserted by these tests. V2 additionally tests duplicate/no-op/disallowed/stale/overlapping exact replacements, byte preservation and compact context mismatch; the actual CLI dummy endpoint received compact key/title/description and targets only, returned exact edits and accepted the independent static micro-step without closing the ticket.
