// Integration verification for two disposable frozen P1 checkouts.
// This test can close ONLY a synthetic fixture; never run it on a live project.
const P1_TREE = "e21f22136be8bfb0b3b45316ca0fbf73a237b2ad";
const FIRST = "01a2bf99-b5f4-7a24-ba7f-a2bbada5e038";
const ID = "NEWEB-3";
function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw Error(message);
}
function decode(b: Uint8Array) {
  return new TextDecoder().decode(b);
}
async function execute(cmd: string, args: string[], cwd?: string) {
  return await new Deno.Command(cmd, {
    args,
    cwd,
    stdout: "piped",
    stderr: "piped",
  }).output();
}
const [originalConfig, originalRepo, forkConfig, forkRepo, outputDir, mode] =
  Deno.args;
assert(
  originalConfig && originalRepo && forkConfig && forkRepo && outputDir &&
    mode === "--synthetic-fixture",
  "Usage: verify.ts ORIGINAL_CONFIG ORIGINAL_DISPOSABLE_REPO FORK_CONFIG FORK_DISPOSABLE_REPO OUTSIDE_EVIDENCE_DIR --synthetic-fixture",
);
const adapter = await Deno.realPath(new URL("./adapter.ts", import.meta.url));
const out = await Deno.realPath(outputDir);
const compared = [];
for (
  const [arm, configPath, repoPath] of [[
    "original",
    originalConfig,
    originalRepo,
  ], ["fork", forkConfig, forkRepo]] as const
) {
  const repo = await Deno.realPath(repoPath);
  assert(
    out !== repo && !out.startsWith(repo + "/"),
    "Evidence outside repo required",
  );
  const config = JSON.parse(await Deno.readTextFile(configPath));
  assert(
    config.arm === arm && config.allowFixture === true,
    "Fixture config required",
  );
  const git = await Deno.realPath(config.git);
  const exe = await Deno.realPath(config.executable);
  async function gitText(args: string[]) {
    const p = await execute(git, ["-C", repo, ...args]);
    assert(p.success, decode(p.stderr));
    return decode(p.stdout).trim();
  }
  assert(
    await gitText(["rev-parse", "HEAD^{tree}"]) === P1_TREE,
    "Wrong frozen P1 tree",
  );
  assert(
    await gitText(["status", "--porcelain"]) === "",
    "Expected clean fixture",
  );
  const head = await gitText(["rev-parse", "HEAD"]);
  const prefix = [
    "run",
    "--no-config",
    "--no-lock",
    "--no-npm",
    "--no-remote",
    "--allow-read",
    "--allow-run=" + exe + "," + git,
    "--allow-env",
    "--allow-sys",
    adapter,
    configPath,
  ];
  const next = await execute(Deno.execPath(), [...prefix, "next", repo]);
  assert(next.success, decode(next.stderr));
  const result = JSON.parse(decode(next.stdout));
  assert(
    result.ticket.id === FIRST && result.ticket.key === ID,
    "Incorrect first native ready ticket",
  );
  assert(
    await gitText(["status", "--porcelain"]) === "",
    "Native next wrote to repo",
  );
  const evidencePath = out + "/" + arm + "-evidence.json";
  const evidence = {
    ticket: ID,
    id: FIRST,
    codeCommit: head,
    checks: ["check", "test"].map((kind) => ({
      kind,
      ok: true,
      code: 0,
      wallMs: 1,
      timeout: false,
      outputLimit: false,
      stdout: "SYNTHETIC fixture, not product proof",
      stderr: "",
    })),
    fixture: false,
  };
  await Deno.writeTextFile(evidencePath, JSON.stringify(evidence), {
    createNew: true,
  });
  const refused = await execute(Deno.execPath(), [
    ...prefix,
    "accept",
    repo,
    FIRST,
    evidencePath,
  ]);
  assert(
    !refused.success &&
      decode(refused.stderr).includes("full frozen ticket gate"),
    "Real bounded proof should not close",
  );
  assert(
    await gitText(["status", "--porcelain"]) === "",
    "Refusal wrote to repo",
  );
  evidence.fixture = true;
  await Deno.writeTextFile(evidencePath, JSON.stringify(evidence));
  const accepted = await execute(Deno.execPath(), [
    ...prefix,
    "accept",
    repo,
    FIRST,
    evidencePath,
  ]);
  assert(
    accepted.success && JSON.parse(decode(accepted.stdout)).ok === true,
    decode(accepted.stderr),
  );
  assert(
    await gitText(["rev-parse", "HEAD"]) === head,
    "Adapter committed unexpectedly",
  );
  const changes = (await gitText(["status", "--porcelain"])).split("\n");
  assert(
    changes.length === 2 && changes.some((p) =>
      p.includes(".plan/tickets/") && p.includes(FIRST)
    ) && changes.some((p) => p.includes(".plan/comments/")),
    "Wrong mutation scope",
  );
  compared.push(result);
  await Deno.writeTextFile(
    out + "/" + arm + "-native-next.jsonl",
    decode(next.stderr),
  );
  await Deno.writeTextFile(
    out + "/" + arm + "-native-accept.jsonl",
    decode(accepted.stderr),
  );
}
assert(
  JSON.stringify(compared[0]) === JSON.stringify(compared[1]),
  "Normalized prompts differ",
);
console.log(
  JSON.stringify({
    ok: true,
    sameInitialContract: true,
    syntheticClosureOnly: true,
    realMicroGateRejected: true,
  }),
);
