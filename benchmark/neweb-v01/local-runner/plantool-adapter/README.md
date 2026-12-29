# Neweb P1 native Plantool interoperability adapter

This is a portable local experiment adapter, not production tooling or a
new coding run. It wraps the two immutable native tools, uses the same
frozen Neweb plan, and preserves raw command timing/size separately from
the model's normalized prompt.

## Exact inputs and verified compatibility

- Plantool Lab [draft PR #1](https://github.com/erfan-robot/plantool_lab/pull/1),
  head `a4e6b1b406365c9ea3a1ca7dbb1604d152b4c030`;
  `benchmark/neweb-v01/P1-refined.patch`, Git blob
  `f101b75e31af746b46f9590d1e5b9387e2841470`,
  SHA-256 `c5264e95cb4efe1c98bb8970a8ec9813cafd41350b160749ac9788da50f1851b`.
- Neweb source commit `60046df63712d4878ce4b8cd8479529018f4fd2f`,
  base tree `bc799d0da9652c2a3aa97f50c0411385892a2d4e`;
  P1 tree `e21f22136be8bfb0b3b45316ca0fbf73a237b2ad`.
  Cloud tests used independently applied exact local base-tree copies;
  the disposable local commit IDs were not claimed to be the original
  remotely signed commit. Both P1 trees matched the manifest exactly.
- Original public `mmilad/plantool` pin
  `a6bd5a7c725ff59e326faadb10dc6c69080b7303`, Node 24.24.0.
  No optional semantic-search dependency needed.
- Fork public `erfan-robot/plantool` pin
  `fa63c3fe6742462ed931fc573c6b2f15c05e994d`, Deno 2.9.10.
  No new Next Batch interface is assumed: both use native `next`,
  `ticket show`, `context`, `ticket check` and `done`.

Both validate and design check: success, 0 warnings. Native
`next` and `deps --include-finished` JSON identical; all 24 ticket
records and their native `ticket show` JSON identical. First
ticket NEWEB-3, ID `01a2bf99-b5f4-7a24-ba7f-a2bbada5e038`.

All 24 native context JSON records agree on common fields except
`fullBytes`: original omits the project-config `checks` field that
fork includes. Both read the same frozen record; normalized comparison
fills that field from the same project config for both, verifies any native
value, and keeps raw output telemetry separately. Both native parent
NEWEB-1 contexts hard-cap descendants at 20 (2 omitted, 19 open children);
the adapter rejects a selected truncated context rather than silently
simplify requirements. Neither side has a special rule for readiness.

With **synthetic closure only** in disposable copies, five native
acceptance checks and native done changed only the selected ticket and
added its comment. Both had the same status, acceptance, normative
fields and next ready set (NEWEB-4/5/13/14). Native generated comment
IDs and timestamps naturally differ. Native tools do not update Neweb's
PLAN-INDEX; the trusted runner rebuilds it from actual tracked paths.
No product implementation or acceptance was performed.

## Portable setup

Use **separate disposable clean checkouts**: apply the exact P1 patch
to each immutable base, stage only plan records and PLAN-INDEX, verify
`git write-tree` above, and locally commit the frozen starting tree.
Do not use a production working copy. Obtain the two exact tool commits
outside the editable checkout. Use separately isolated existing home and
Deno-cache directories per arm, not the user's real home.

Example trusted configuration (replace all absolute paths with actual
canonical paths; keep outside runner-editable repo):

```json
{
  "arm": "original",
  "executable": "/absolute/real/node",
  "git": "/absolute/real/git",
  "toolRoot": "/isolated/plantool-original",
  "home": "/isolated/original-home",
  "denoDir": "/isolated/original-cache",
  "allowFixture": false
}
```

For fork use `"arm":"fork"` and its Deno executable. Verify the tool
checkout HEAD exactly matches its pin. The adapter verifies its tracked
worktree is clean and its entrypoint remains within the trusted tool tree.
The Node original requires Node ≥22; use the tested 24 pin for comparison.

Invocation (use absolute canonical executable paths in the run allowlist;
comma-separated permission paths themselves must not contain commas):

```sh
deno run --no-config --no-lock --no-npm --no-remote \
  --allow-read --allow-run=/absolute/real/native-executable,/absolute/real/git \
  --allow-env --allow-sys /absolute/adapter.ts /absolute/config.json \
  next /absolute/disposable-repo
```

Runner appends `next REPO` or `accept REPO ID EVIDENCE_PATH` to fixed
trusted arguments. JSON-only stdout is either
`{"ticket":{"id":"...","key":"...","title":"...","context":"..."}}`,
`{"ticket":null,"reason":"..."}`, or (accepted fixture/full gate)
`{"ok":true}`. Native subprocess elapsed milliseconds, raw stdout
byte counts and SHA-256, native context `fullBytes`, exit status and
command are logged on stderr as JSONL (outside model context). No model
runs, commit/push/deploy commands or network permissions in outer
adapter. Fork child Deno read/write privileges are scoped to frozen
checkout/tool/cache/private home; `next` permits no checkout writes.
Original is trusted Node process code from exact known pin, **not** a
security sandbox for arbitrary input. Runner still enforces path and
normative diff restrictions.

## Real acceptance is fail-closed

The runner currently supplies trusted, externally executed check/test
evidence with ticket ID/key, exact code commit, and fixture flag. A
bounded code/test micro-step is not proof of all the frozen normative
criteria. Current real runner policy must use `closeTicket:false`, and
leave ticket open. The adapter independently rejects real closure
without an explicitly pinned frozen independent full gate before any
native acceptance-status write. Fixture closure must explicitly enable
`allowFixture:true` in config and `fixture:true` in evidence;
it is labelled synthetic, never production evidence.

A future full gate needs trusted config
`fullGatePolicies: { "<ticket-id>": "<policy-sha256>" }`
and runner-owned evidence `fullGate` containing the matching
`policySha256`, `independent:true`, `frozen:true`, and
`criteria` in exact native acceptance order, each
`{text:"<exact frozen text>",passed:true,evidenceSha256:"<sha256>"}`.
This requires a **real independently frozen gate** and trusted runner
policy, not model assertions. The current runner does not provide
that full-gate mapping; do not activate it. Both commands must be
successful and evidence code commit must equal actual checkout HEAD.
The adapter records evidence SHA-256 in the native outcome/comment,
marks only the selected ticket, and never commits. The runner verifies
the plan-only diff and regenerates PLAN-INDEX before committing.

## Reproduce the portable test

In two fresh clean disposable P1 clones, both configs with
`allowFixture:true` (never real runner configs), and an empty existing
evidence directory outside either repo:

```sh
deno run --no-config --no-lock --no-npm --no-remote --allow-read \
  --allow-write=/absolute/evidence-dir \
  --allow-run=/absolute/real/deno,/absolute/real/git \
  verify.ts original-fixture-config.json original-disposable-repo \
  fork-fixture-config.json fork-disposable-repo /absolute/evidence-dir \
  --synthetic-fixture
```

This actually invokes both native pins and checks identical normalized
first ticket/context, no writes on next or rejected real micro-step,
and synthetic native closure with only selected-ticket/new-comment
changes. It deliberately leaves these disposable fixtures dirty; never
use them as real run seeds. The test was executed successfully on cloud
with exact executable allowlists. Both source files pass strict Deno
check. Raw timings in `timing-evidence.json` are one machine's observed
samples, not a coding-efficiency measurement.
