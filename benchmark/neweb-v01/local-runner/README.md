# Pocket Software Factory: first real local Neweb micro-step

The experiment uses the same immutable **P1** plan for the original Plantool and Deno fork. It differs from the plan-quality P0/P1 comparison in the parent folder. It ran sequentially on an Apple M1 with 8 GB RAM, Deno 2.9.9, Node 26.15.1 for the original CLI and locally installed Ollama 0.40.26. Ollama was bound to loopback with cloud disabled; the public model GGUF was verified by SHA-256. No model binaries, per-user paths, prompt logs or executable user data are included.

| Pair | Workflow | Original wall | Fork wall | Accepted micro-steps |
| --- | --- | ---: | ---: | --- |
| 1 | Full context, complete file replacements | 62.633 s | 59.703 s | 0/2 attempts per arm |
| 2 | Compact context, exact text operations | 14.585 s | 16.304 s | 0/2 attempts per arm |
| 3 | Compact plus relevant actual API export context | 8.038 s | 8.036 s | 1/1 attempt per arm |

The two identical accepted patches fix two stale type-only barrel exports. Actual independent Deno strict diagnostics decrease from 402 to 350; strict type checking **still fails**, historical runtime tests remain 3/3 green. NEWEB-3 remains todo. Nothing is merged into Neweb main, and no full end product or general autonomous development ability has been demonstrated. Pair 3 is a guided follow-up after known failures; do not treat these sequential different-context runs as a controlled estimate of general productivity or attribute success to the Plantool version. The normalized context from both native tools was byte-identical. No additional Architecture Generator query was used for this micro-step.

## Reproduce

1. Use the exact source, P1 patch and tree in the parent manifest. Make a clean local seed commit from that verified P1 tree. The runner must never edit it.
2. Keep the two pinned native Plantool tool installations, the runner, fixed gate, and configs outside the editable seed. [Adapter instructions](plantool-adapter/README.md) include native compatibility. Set the portable path placeholders in configs to your real isolated tool paths. Use the same model, source, shared product gates, allowed paths and time budgets for each arm.
3. See [Runner v1](runner/README.md) for pair 1 and [Runner compact v2](runner-compact/README.md) for pairs 2 and 3. Deno validates and executes only the trusted static gate. The model may suggest changes to the two authorized type export strings. It cannot run commands or edit the gate/plan. Do not execute arbitrary model-authored code with broad host permissions.
4. The example configs have 240s per arm, at most two attempts, and explicitly leave full ticket closure false. Fresh output directories per experiment, same frozen seed, sequential arms with model unloaded between them. The real model's GGUF source and pin are in results; start Ollama locally without cloud or public listening.
5. The approved microstep's identical patch and [sanitized actual metrics](results/paired-results.json) are retained. The final accepted code was rechecked with the same strict and legacy test entry points; no acceptance metadata changed. No product test was claimed for failed candidates.

These are restricted pilot tools and deterministic admission checks, not a general OS security sandbox. Before additional real tickets can close automatically, independent criterion-specific acceptance gates and carefully bounded execution must exist. No deployment, GitHub push, or remote inference is part of the runner.
