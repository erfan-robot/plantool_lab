# Plantool Lab
A matched 24-hour A/B experiment: original Plantool vs our Deno-first fork with Next Batch. The workload is the same reusable TypeScript multiplayer lobby toolkit on two isolated branches, not a race to write the most untested code.

- [Experiment protocol](benchmark/PROTOCOL.md)
- [Pinned versions and 31 frozen tickets](benchmark/manifest.json)
- [Acceptance tests](tests/acceptance.test.ts)
- [Original arm](https://github.com/erfan-robot/plantool_lab/tree/ab/original)
- [Improved arm](https://github.com/erfan-robot/plantool_lab/tree/ab/improved)

The common baseline deliberately has unimplemented functions; all feature tests fail initially. Workers only modify their assigned branch, preserving the initial plan and acceptance criteria. The experiment is not a production library.
