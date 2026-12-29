// Portable integration fixture. Never point at a live checkout.
// It intentionally commits only synthetic plan/index records in the two disposable copies.
const P1 = "e21f22136be8bfb0b3b45316ca0fbf73a237b2ad";
const PARENT = "01a2bf99-b5f4-7a24-ba7f-a2bbada5e038";
const CRITERION =
  "Reproduce and resolve the failed independent static gate without changing frozen product acceptance.";
type Json = Record<string, unknown>;
function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw Error(message);
}
function decode(b: Uint8Array) {
  return new TextDecoder().decode(b);
}
async function execute(cmd: string, args: string[]) {
  return await new Deno.Command(cmd, { args, stdout: "piped", stderr: "piped" })
    .output();
}
const [oc, or, fc, fr, outPath, mode] = Deno.args;
assert(
  oc && or && fc && fr && outPath && mode === "--synthetic-selfplan-fixture",
  "Usage: verify.ts ORIGINAL_CONFIG ORIGINAL_DISPOSABLE_REPO FORK_CONFIG FORK_DISPOSABLE_REPO OUTSIDE_EVIDENCE_DIR --synthetic-selfplan-fixture",
);
const adapter = await Deno.realPath(new URL("./adapter.ts", import.meta.url));
const out = await Deno.realPath(outPath);
const proposal1 = {
  title: "Repair stale runtime barrel exports",
  description:
    "Inspect the two missing exports in the frozen static diagnostic gate and rerun the independent check.",
};
const proposal2 = {
  title: "Check the affected runtime declarations",
  description:
    "Recheck the specific declaration wiring against the frozen static evidence and record any remaining failure.",
};
const results = [];
for (
  const [arm, configPath, repoPath] of [["original", oc, or], [
    "fork",
    fc,
    fr,
  ]] as const
) {
  const repo = await Deno.realPath(repoPath);
  assert(
    out !== repo && !out.startsWith(repo + "/"),
    "Evidence outside repo required",
  );
  const config = JSON.parse(await Deno.readTextFile(configPath));
  assert(
    config.arm === arm && config.allowSelfPlan === true,
    "Selfplan config required",
  );
  const git = await Deno.realPath(config.git),
    exe = await Deno.realPath(config.executable);
  async function gitText(args: string[]) {
    const p = await execute(git, ["-C", repo, ...args]);
    assert(p.success, decode(p.stderr));
    return decode(p.stdout).trim();
  }
  assert(
    await gitText(["rev-parse", "HEAD^{tree}"]) === P1,
    "Wrong frozen P1 tree",
  );
  const initialHead = await gitText(["rev-parse", "HEAD"]);
  assert(
    await gitText(["status", "--porcelain"]) === "",
    "Expected clean fixture",
  );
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
  const command = (args: string[]) =>
    execute(Deno.execPath(), [...prefix, ...args]);
  const next = await command(["next", repo]);
  assert(next.success, decode(next.stderr));
  const initialNext = JSON.parse(decode(next.stdout));
  assert(initialNext.ticket.id === PARENT, "Wrong initial native ready parent");
  assert(await gitText(["status", "--porcelain"]) === "", "Native next wrote");
  const paths = await gitText(["ls-files", "--", ".plan"]);
  const frozen = paths.split("\n");
  const proposalPath = out + "/" + arm + "-proposal.json";
  await Deno.writeTextFile(
    proposalPath,
    JSON.stringify({ ...proposal1, status: "done" }),
    { createNew: true },
  );
  async function refused(args: string[], reason: string) {
    const r = await command(args);
    assert(!r.success && decode(r.stderr).includes(reason), decode(r.stderr));
    assert(
      await gitText(["status", "--porcelain"]) === "",
      "Rejected operation wrote",
    );
  }
  await refused(
    ["create", repo, PARENT, proposalPath],
    "exactly title and description",
  );
  await Deno.writeTextFile(proposalPath, JSON.stringify(proposal1));
  await refused([
    "create",
    repo,
    "01a2bf99-b543-7b99-923d-c808a6ca460d",
    proposalPath,
  ], "frozen NEWEB-3 parent");
  await refused(
    ["accept", repo, PARENT, proposalPath],
    "Invalid adapter command",
  );
  const tickets: Json[] = [];
  const raw: string[] = [decode(next.stderr)];
  for (const [i, proposal] of [proposal1, proposal2].entries()) {
    await Deno.writeTextFile(proposalPath, JSON.stringify(proposal));
    const head = await gitText(["rev-parse", "HEAD"]);
    const created = await command(["create", repo, PARENT, proposalPath]);
    assert(created.success, decode(created.stderr));
    raw.push(decode(created.stderr));
    const result = JSON.parse(decode(created.stdout));
    assert(
      result.ok && result.ticket.title === proposal.title &&
        result.ticket.key === "NEWEB-" + (25 + i),
      "Wrong native create response",
    );
    assert(
      await gitText(["rev-parse", "HEAD"]) === head,
      "Adapter committed unexpectedly",
    );
    const change = await gitText([
      "status",
      "--porcelain",
      "--untracked-files=all",
    ]);
    const match =
      /^\?\? (\.plan\/tickets\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.json)$/.exec(
        change,
      );
    assert(match, "Expected only new native ticket");
    const path = match[1],
      ticket = JSON.parse(await Deno.readTextFile(repo + "/" + path));
    assert(
      ticket.id === result.ticket.id && ticket.parentId === PARENT &&
        ticket.kind === "task" && ticket.status === "todo" &&
        ticket.title === proposal.title &&
        ticket.description === proposal.description,
      "Wrong repair semantics",
    );
    assert(
      JSON.stringify(ticket.acceptance) ===
        JSON.stringify([{ text: CRITERION, met: false }]),
      "Repair criterion must remain unmet",
    );
    assert(
      !ticket.outcome && !ticket.completedAt && !ticket.assignee,
      "Unexpected closure/evidence",
    );
    tickets.push({
      ...ticket,
      id: undefined,
      createdAt: undefined,
      updatedAt: undefined,
    });
    // Reproduce runner's exact metadata-only index/commit (fixture only).
    const index = JSON.parse(
      await Deno.readTextFile(repo + "/PLAN-INDEX.json"),
    );
    index.paths = [...new Set([...index.paths, path])].sort();
    await Deno.writeTextFile(
      repo + "/PLAN-INDEX.json",
      JSON.stringify(index, null, 2) + "\n",
    );
    await gitText(["add", "--", path, "PLAN-INDEX.json"]);
    await gitText([
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "commit",
      "-m",
      "Synthetic selfplan fixture only",
    ]);
    const after = await command(["next", repo]);
    assert(after.success, decode(after.stderr));
    raw.push(decode(after.stderr));
    assert(
      JSON.parse(decode(after.stdout)).ticket.key === "NEWEB-25",
      "Native next must select first created repair",
    );
    if (i === 0) {
      await refused(
        ["create", repo, PARENT, proposalPath],
        "Duplicate repair proposal",
      );
    }
  }
  await Deno.writeTextFile(
    proposalPath,
    JSON.stringify({
      title: "Third repair",
      description: "Must not be created.",
    }),
  );
  await refused(["create", repo, PARENT, proposalPath], "Repair ticket limit");
  assert(
    await gitText([
      "diff",
      "--name-only",
      initialHead,
      "HEAD",
      "--",
      ...frozen,
    ]) === "",
    "Original frozen plan record changed",
  );
  assert(
    await gitText(["status", "--porcelain"]) === "",
    "Fixture commit not clean",
  );
  await Deno.writeTextFile(
    out + "/" + arm + "-native-timings.jsonl",
    raw.join(""),
  );
  results.push({ initial: initialNext, tickets });
}
assert(
  JSON.stringify(results[0]) === JSON.stringify(results[1]),
  "Same proposal produced different normalized native semantics",
);
console.log(JSON.stringify({
  ok: true,
  sameInitialContract: true,
  nativeRepairTicketsPerArm: 2,
  sameRepairSemantics: true,
  originalRecordsUnchanged: true,
  noCompletedCriteria: true,
  invalidParentExtraStatusDuplicateAndLimitRejected: true,
}));
