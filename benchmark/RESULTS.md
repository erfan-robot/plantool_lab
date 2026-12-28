# Plantool Lab – A/B scoreboard

**Window:** 28 Dec 2026 23:00–29 Dec 2026 23:00 CET. Each arm gets the same 6-minute hourly work window. Round 1 interrupted; no independently verified comparison yet.

Baseline commit: `c03f2b44be7e784151406bf552530e2d91e77fc9` (identical original and improved branches). Both CLI versions validate the same plan. Deno strict check passes, 0/35 feature/integration test cases pass (deliberate stubs), 0/31 accepted tickets. No production code is changed.

| Round | Original accepted / 31 | Improved accepted / 31 | Independent integration check | Notes |
|---|---:|---:|---|---|
| Baseline | 0 | 0 | both incomplete | identical Git tree and requirements |
| 1 (23:00 scheduled, 23:09 actual) | 0 published | 0 published | unavailable | worker-reported 31 vs 29, artifacts lost during host restart; excluded |

- [Original](https://github.com/erfan-robot/plantool_lab/tree/ab/original)
- [Improved](https://github.com/erfan-robot/plantool_lab/tree/ab/improved)
- [Protocol](PROTOCOL.md)

Measured results will be added after valid paired rounds. This is a preliminary setup observation, not an efficiency conclusion.

## Round 1 deviation

Both workers started from the identical verified base. The original worker reported 31/31 done and 35/35 tests in 148 s; the improved worker reported 29/31 done and 32 passing test cases before transport disconnection at about 137 s. These are **worker reports, not independent scores**. On reconnect the temporary checkouts and CLI logs were gone. Neither branch advanced. The transport interruption invalidates the pair for speed or quality comparison. Subsequent pairs use distinct persistent workspace directories rather than volatile temporary storage; no change to the workload, six-minute rule, model or acceptance. [Unverified round record](runs/round-01-unverified.json).
