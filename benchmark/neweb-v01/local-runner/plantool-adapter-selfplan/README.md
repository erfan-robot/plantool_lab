# Plantool P1 native self-plan adapter — V3

A separate version of the previously verified original/fork adapter.
It is intended for a single-writer, disposable, time-budgeted Neweb
experiment where an agent can propose at most two technical repair
tickets after actual independent gate failure. It does not expose
arbitrary Plantool commands, ticket completion or product-acceptance
changes. It does not run models, change production or push.

## Frozen input and native tools

- Plantool Lab [draft PR #1](https://github.com/erfan-robot/plantool_lab/pull/1),
  `a4e6b1b406365c9ea3a1ca7dbb1604d152b4c030`;
  `benchmark/neweb-v01/P1-refined.patch` SHA-256
  `c5264e95cb4efe1c98bb8970a8ec9813cafd41350b160749ac9788da50f1851b`.
- Neweb source `60046df63712d4878ce4b8cd8479529018f4fd2f`,
  base tree `bc799d0da9652c2a3aa97f50c0411385892a2d4e`,
  exact frozen P1 tree `e21f22136be8bfb0b3b45316ca0fbf73a237b2ad`.
  Local synthetic fixture commits contain the exact verified tree.
- Original public Plantool `mmilad/plantool` pin
  `a6bd5a7c725ff59e326faadb10dc6c69080b7303`, Node 24.24.0.
- Fork public Plantool `erfan-robot/plantool` pin
  `fa63c3fe6742462ed931fc573c6b2f15c05e994d`, Deno 2.9.10.
- Shared root selected by native next: NEWEB-3
  `01a2bf99-b5f4-7a24-ba7f-a2bbada5e038`.

No new Next Batch interface is assumed. The prior V2 native compatibility
test found all 24 ticket records and common context fields identical.
Fork includes project config checks and original omits them; V3
normalizes the shared frozen checks and excludes only native raw byte
instrumentation from the model prompt. Original raw command timing and
bytes are preserved on stderr, as in V2.

## Trusted config and protocol

Use absolute canonical paths to externally pinned clean tool checkouts
and isolated existing homes/caches outside the editable disposable repo.
The model never edits the adapter/config/proposal path directly.

```json
{
  "arm": "original",
  "executable": "/absolute/real/node",
  "git": "/absolute/real/git",
  "toolRoot": "/isolated/plantool-original",
  "home": "/isolated/original-home",
  "denoDir": "/isolated/original-cache",
  "allowSelfPlan": true
}
```

For fork use `"arm":"fork"` and the real Deno executable. Use the same
hardware/model/budget and frozen independent micro-gate for both arms.
The adapter verifies the exact tool pin and tracked tool cleanliness.
It requires a clean disposable checkout before any operation.

The trusted runner's fixed argv prefix:

```sh
deno run --no-config --no-lock --no-npm --no-remote \
  --allow-read --allow-run=/absolute/real/native-executable,/absolute/real/git \
  --allow-env --allow-sys /absolute/adapter.ts /absolute/config.json
```

The runner appends:

- `next REPO` → `{"ticket":{"id":"...","key":"...","title":"...","context":"..."}}`
  or `{"ticket":null,"reason":"..."}`.
- `create REPO 01a2bf99-b5f4-7a24-ba7f-a2bbada5e038 PROPOSAL.json`
  → `{"ok":true,"ticket":{"id":"...","key":"NEWEB-25","title":"..."}}`.

Proposal JSON is an outside-runner-owned file, exactly:

```json
{
  "title": "Short technical repair title",
  "description": "Specific repair to the actual failed static gate."
}
```

The adapter trims each string, enforces 120/1200 UTF-8 bytes
respectively, rejects control/format characters and leading dash,
and caps JSON at 4096 bytes. No other key or arbitrary CLI flag is
accepted. The trusted runner decides when real gate failure permits
a proposal, validates the actual origin, rejects duplicate proposals,
enforces the overall budget and independently verifies final outcomes.
The adapter also rejects duplicate normalized title or description,
and rejects a third child. Repairs are flat direct children of the
unchanged NEWEB-3, not nested or dependent on each other.

Native create uses task/todo, a fixed reason describing the failed
micro-gate, and one trusted identical acceptance criterion, always
unmet:

> Reproduce and resolve the failed independent static gate without changing frozen product acceptance.

Neither model nor adapter can mark criteria met or close a ticket.
`accept` is not an allowed command. The new record is validated via
native show, validate and exact design check 0 warnings, then git
status must contain exactly one new native ticket JSON and no HEAD
change. The runner must independently validate the diff, rebuild
PLAN-INDEX from tracked/new records and commit its metadata separately.
Any adapter failure after mutation means the runner must discard that
disposable candidate, never continue on a potentially dirty plan.
No production/remote operation is implemented.

The original Node program is trusted exact pinned process code;
this is not an OS sandbox guarantee for arbitrary code. Outer Deno
permissions allow the fixed native executable and Git only (no
network or write permission); fork child Deno write scopes permit
the isolated home/cache, and only create gets disposable .plan write.
No model text is executed as a command. Native command timing,
raw stdout/stderr byte counts, SHA-256 and exit code are JSONL on
stderr; title and description are redacted from command telemetry.
The runner's wall clock must include the complete adapter/model/check
workflow; native timing alone is not productivity evidence.

## Verified portable test

Strict Deno check passed both files. Run only on fresh clean exact P1
disposable clones; create external fixture configs with `allowSelfPlan:true`
and an empty existing outside evidence folder:

```sh
deno run --no-config --no-lock --no-npm --no-remote --allow-read \
  --allow-write=/absolute/evidence-dir,/absolute/original-repo/PLAN-INDEX.json,/absolute/fork-repo/PLAN-INDEX.json \
  --allow-run=/absolute/real/deno,/absolute/real/git \
  verify.ts original-config.json original-disposable-repo \
  fork-config.json fork-disposable-repo /absolute/evidence-dir \
  --synthetic-selfplan-fixture
```

The verifier creates two identical technical repair proposals per arm
as a synthetic interoperability fixture, commits only local synthetic
plan/index changes like the runner, and compares native ticket
semantics (native generated IDs/timestamps differ by design).
Both exact frozen starting plan records remain unchanged; both select
NEWEB-25 after the first create; the fixed criterion is false for
every added repair. Both native validate/check succeed with 0 warnings
after each repair. Invalid parent, extra status field, unsupported
accept command, duplicate and third create are rejected without writes.
The resulting disposable fixtures are not valid real run seeds.

Actual cloud portable integration returned:

```json
{"ok":true,"sameInitialContract":true,"nativeRepairTicketsPerArm":2,"sameRepairSemantics":true,"originalRecordsUnchanged":true,"noCompletedCriteria":true,"invalidParentExtraStatusDuplicateAndLimitRejected":true}
```

Raw native create samples (not an implementation or model benchmark):
original 143.3 and 104.2 ms; fork 94.2 and 109.9 ms. Full per-command
timing/bytes in `timing-evidence.json` (21 successful native commands
per arm, including reads and consistency checks). No SLM or coding
run, no real product test or completed acceptance claim. This test
does not establish real model repair quality, OS isolation or relative
development productivity. Those require the separately controlled
four-minute-per-arm self-managed workflow with identical final gates.
