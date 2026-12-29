# Plantool Lab – A/B scoreboard

**Window:** 28 Dec 2026 23:00–29 Dec 2026 23:00 CET. Each arm gets the same 6-minute hourly work window. Round 1 interrupted and excluded; round 2 completed both candidates and underwent independent review. Round 3 corrected the improved candidate. Both arms finished early; the experiment stops after the final verification instead of waiting 24 hours.

Baseline commit: `c03f2b44be7e784151406bf552530e2d91e77fc9` (identical original and improved branches). Both CLI versions validate the same plan. Deno strict check passes, 0/35 feature/integration test cases pass (deliberate stubs), 0/31 accepted tickets. No production code is changed.

| Round | Original accepted / 31 | Improved accepted / 31 | Independent integration check | Notes |
|---|---:|---:|---|---|
| Baseline | 0 | 0 | both incomplete | identical Git tree and requirements |
| 1 (23:00 scheduled, 23:09 actual) | 0 published | 0 published | unavailable | worker-reported 31 vs 29, artifacts lost during host restart; excluded |
| 2 (00:00 scheduled, 00:09 actual) | 31 | 23 | both frozen integration tests passed | Both delivered 31/31 frozen-test-passing tickets; improved 8 reopened after lifecycle review |
| 3 (01:00 scheduled, 01:09 actual) | 31 (no new work) | 31 | all frozen tests and extra review probes passed | Improved corrected one readiness invariant and revalidated LAB-24–31 |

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


## Round 3 — correction and final verification

Original was already accepted and remained quiet. The improved worker received only the documented review findings and the same six-minute maximum work window. It changed one source line in `validateLobby`, rejecting active and finished matches without all roster members ready, and revalidated the eight reopened tickets. No frozen tests or requirements were changed. Round 3 used 37 seconds (00:09:14–00:09:51 UTC), 24 planning calls, 2.262 s summed CLI time and 59,996 stdout bytes. One correction attempt succeeded; no failed tests or blockers. Independently, both final implementations correctly reject missing/partial readiness and accept full readiness for active and finished matches, including decode of snapshots. The frozen score is 31/31 accepted, 35/35 tests and strict check for both, with no remaining findings in this review's scope. This is not exhaustive production assurance.

[Round 3 evidence](https://github.com/erfan-robot/plantool_lab/blob/4557ed20002b28ce4c446de6eb8397091c6f50ab/benchmark/runs/round-03.json) · [corrected worker snapshot](https://github.com/erfan-robot/plantool_lab/commit/8c8f34b52d3122c3ab58573091f2c10485655d96)

## Final comparison — one valid matched pair

| Metric | Original | Improved |
|---|---:|---:|
| Reviewed accepted tickets | 31/31 | 31/31 |
| Frozen tests | 35/35 | 35/35 |
| First frozen-test-passing candidate | 174 s | 136 s |
| Review correction worker time | 0 s | 37 s |
| **Total measured worker elapsed** | **174 s** | **173 s** |
| Planning CLI calls, all valid work | 141 | 135 |
| Summed CLI wall time | 13.681 s | 12.453 s |
| CLI stdout bytes | 114,666 | 221,060 |
| Direct ticket-level review findings | 0 | 2 (same underlying invariant) |
| Tickets reopened for prerequisite revalidation | 0 | 8 |
| Independent review correction attempts | 0 | 1 |

The improved workflow initially produced a candidate 21.8% sooner. After review correction the difference is **one second (0.6%)**, before separate reviewer effort. Planning calls fell 4.3%, accumulated CLI wall time 9.0%; output increased 92.8%. Bytes are not tokens. The improved arm required an additional review/reopen/correction cycle. Round-2 reviewer effort was not separately timed, so no exact total end-to-end labor or cost savings can be claimed. The 57m44s gap between improved round-2 worker end and round-3 worker start was scheduling/coordination, not coding time; its worker-start-to-final-candidate elapsed wall time was 60m37s. The original candidate took 174 seconds and did not need that additional round. The round-3 independent verification followed 25 seconds after worker end (including coordination, not measured active review).

**Conclusion:** neither tool has established a meaningful end-to-end coding speed advantage in this experiment. Next Batch may reduce planning calls, but the measured benefit was small relative to review and correction. There is also no basis to attribute the individual coding defect causally to Plantool. A single valid pair, same small test project and one excluded transport failure do not estimate general performance. Future matched comparisons should use several new projects and independently measure reviewer effort and actual quality. Both branches remain isolated, no production merge; the scheduled 24-hour window ends early because both arms achieved all reviewed criteria.
