# Plantool Lab – A/B scoreboard

**Window:** 28 Dec 2026 23:00–29 Dec 2026 23:00 CET. Each arm gets the same 6-minute hourly work window. Round 1 interrupted and excluded; round 2 completed both candidates and underwent independent review.

Baseline commit: `c03f2b44be7e784151406bf552530e2d91e77fc9` (identical original and improved branches). Both CLI versions validate the same plan. Deno strict check passes, 0/35 feature/integration test cases pass (deliberate stubs), 0/31 accepted tickets. No production code is changed.

| Round | Original accepted / 31 | Improved accepted / 31 | Independent integration check | Notes |
|---|---:|---:|---|---|
| Baseline | 0 | 0 | both incomplete | identical Git tree and requirements |
| 1 (23:00 scheduled, 23:09 actual) | 0 published | 0 published | unavailable | worker-reported 31 vs 29, artifacts lost during host restart; excluded |
| 2 (00:00 scheduled, 00:09 actual) | 31 | 23 | both frozen integration tests passed | Both delivered 31/31 frozen-test-passing tickets; improved 8 reopened after lifecycle review |

- [Original](https://github.com/erfan-robot/plantool_lab/tree/ab/original)
- [Improved](https://github.com/erfan-robot/plantool_lab/tree/ab/improved)
- [Protocol](PROTOCOL.md)

The first valid pair is recorded below. A shorter candidate completion time is not equivalent to higher accepted software throughput.

## Round 1 deviation

Both workers started from the identical verified base. The original worker reported 31/31 done and 35/35 tests in 148 s; the improved worker reported 29/31 done and 32 passing test cases before transport disconnection at about 137 s. These are **worker reports, not independent scores**. On reconnect the temporary checkouts and CLI logs were gone. Neither branch advanced. The transport interruption invalidates the pair for speed or quality comparison. Subsequent pairs use distinct persistent workspace directories rather than volatile temporary storage; no change to the workload, six-minute rule, model or acceptance. [Unverified round record](runs/round-01-unverified.json).


## Round 2 — verified matched pair and review

| Metric | Original | Improved |
|---|---:|---:|
| Worker elapsed, excluding setup | 174 s | 136 s |
| Frozen candidate ticket score | 31/31 | 31/31 |
| Frozen acceptance/integration checks | 35/35 | 35/35 |
| Strict typecheck | pass | pass |
| All planning CLI calls | 141 | 111 |
| Measured summed CLI wall time | 13.681 s | 10.191 s |
| CLI stdout bytes | 114,666 | 161,064 |
| Failed CLI calls / worker failed tests | 0 / 0 | 0 / 0 |
| Accepted after review and prerequisite closure | 31/31 | 23/31 |

Improved reached a frozen-test-passing candidate 21.8% sooner, with 21.3% fewer planning calls and 25.5% less measured CLI wall time. It returned 40.5% more output bytes. These timings do not estimate tokens and the single pair does not prove a causal improvement.

**Review finding:** the improved implementation of `validateLobby` accepts an `active` match with a valid roster but `ready: []`, contrary to the start-match lifecycle invariant; `decodeLobby` accepts the same invalid state. The original implementation rejects both. This was reproduced on both exact worker commits independently, after the worker windows, without altering the frozen suite. LAB-24 and LAB-29 have concrete review findings; LAB-24–31 were reopened because their prerequisite closure needs revalidation. Both originals' frozen 35/35 scores remain reported; the improved candidate is not fully accepted. No source was corrected by the reviewer. The next round starts from these branch states, keeps the original quiet because it completed, and gives the improved arm its same six-minute allowance for review correction and regressions. Time and review intervention count toward final end-to-end comparison.

Evidence and raw candidate ancestors:
- [Original evidence](https://github.com/erfan-robot/plantool_lab/blob/476f54c8d4c9b26336593e177989844c4739ee64/benchmark/runs/round-02.json) · [worker snapshot](https://github.com/erfan-robot/plantool_lab/commit/1820a1610b47320fe61eead1e9ad625061b7f5e5)
- [Improved evidence](https://github.com/erfan-robot/plantool_lab/blob/8426825a94438b3ae92f4a8467006e8415aa4a7e/benchmark/runs/round-02.json) · [worker snapshot](https://github.com/erfan-robot/plantool_lab/commit/e0d129a4aa57a96f5bea40659045fb0a2b5fb521)

Both candidates and the independent review evidence were published to isolated experimental branches only, not merged into production. The result is a meaningful first comparison, not a general superiority claim.
