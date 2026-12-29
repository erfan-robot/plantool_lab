// Fixed trusted process adapter for the Neweb P1 tool-only comparison.
// The runner owns evidence and commits. This file must be outside its editable repo.
type RecordValue = Record<string, unknown>;
type Arm = "original" | "fork";
type Config = {
  arm: Arm;
  executable: string;
  git: string;
  toolRoot: string;
  home: string;
  denoDir: string;
  allowFixture?: boolean;
  fullGatePolicies?: Record<string, string>;
};
const REVISION = {
  original: "a6bd5a7c725ff59e326faadb10dc6c69080b7303",
  fork: "fa63c3fe6742462ed931fc573c6b2f15c05e994d",
};
const ID = /^[A-Za-z0-9_-]+$/;
const KEY = /^[A-Z][A-Z0-9_-]*-[0-9]+$/;
const SHA = /^[a-f0-9]{40}$/;
const SHA256 = /^[a-f0-9]{64}$/;
const BUDGET = "1048576";
const decoder = new TextDecoder("utf-8", { fatal: true });
function fail(message: string): never {
  throw Error(message);
}
function rec(value: unknown): RecordValue {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail("Expected JSON object");
  }
  return value as RecordValue;
}
function str(value: unknown): string {
  if (typeof value !== "string" || !value) fail("Expected nonempty string");
  return value;
}
function canonical(value: unknown): string {
  return JSON.stringify(
    value,
    (_k, v) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0),
        )
        : v,
  );
}
async function digest(bytes: Uint8Array): Promise<string> {
  const b = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0"))
    .join("");
}
async function load(path: string, max = 1024 * 1024): Promise<unknown> {
  const s = await Deno.stat(path);
  if (!s.isFile || s.size > max) fail("Invalid or oversized JSON file");
  return JSON.parse(await Deno.readTextFile(path));
}
function inside(path: string, root: string): boolean {
  return path === root || path.startsWith(root + "/");
}
function normalizeTicket(ticket: RecordValue): RecordValue {
  const copy = { ...ticket };
  for (
    const k of [
      "status",
      "assignee",
      "updatedAt",
      "completedAt",
      "outcome",
      "claim",
      "lease",
    ]
  ) delete copy[k];
  if (Array.isArray(copy.acceptance)) {
    copy.acceptance = copy.acceptance.map((a) => {
      const item = { ...rec(a) };
      delete item.met;
      return item;
    });
  }
  return copy;
}
function criteria(ticket: RecordValue): { text: string; met: boolean }[] {
  return (Array.isArray(ticket.acceptance) ? ticket.acceptance : []).map(
    (a) => {
      const v = rec(a);
      if (typeof v.met !== "boolean") fail("Invalid acceptance flag");
      return { text: str(v.text), met: v.met };
    },
  );
}
function verifyChecks(evidence: RecordValue) {
  if (!Array.isArray(evidence.checks) || evidence.checks.length !== 2) {
    fail("Expected both independent check and test");
  }
  const kinds = new Set<string>();
  for (const c of evidence.checks) {
    const v = rec(c), kind = str(v.kind);
    if (
      !["check", "test"].includes(kind) || kinds.has(kind) || v.ok !== true ||
      v.code !== 0 || v.timeout !== false || v.outputLimit !== false ||
      typeof v.wallMs !== "number" || !Number.isFinite(v.wallMs) ||
      v.wallMs < 0 ||
      typeof v.stdout !== "string" || typeof v.stderr !== "string"
    ) {
      fail("Independent checks did not pass");
    }
    kinds.add(kind);
  }
}
function verifyFullGate(
  config: Config,
  evidence: RecordValue,
  ticket: RecordValue,
): string {
  verifyChecks(evidence);
  if (evidence.fixture === true) {
    if (!config.allowFixture) fail("Fixture closure is disabled");
    return "SYNTHETIC fixture only; not product acceptance";
  }
  if (evidence.fixture !== false) fail("Missing explicit evidence mode");
  // A bounded implementation check/test is not proof of the complete frozen ticket.
  // This trusted configuration must explicitly pin the independently frozen full-gate policy.
  if (!evidence.fullGate) {
    fail(
      "Real closure requires an explicitly pinned, independent full frozen ticket gate",
    );
  }
  const gate = rec(evidence.fullGate);
  const pinned = config.fullGatePolicies?.[str(ticket.id)];
  if (
    !pinned || !SHA256.test(pinned) || gate.policySha256 !== pinned ||
    gate.independent !== true || gate.frozen !== true ||
    !Array.isArray(gate.criteria)
  ) {
    fail(
      "Real closure requires an explicitly pinned, independent full frozen ticket gate",
    );
  }
  const expected = criteria(ticket);
  if (gate.criteria.length !== expected.length) {
    fail("Full gate does not cover every acceptance criterion");
  }
  for (let i = 0; i < expected.length; i++) {
    const c = rec(gate.criteria[i]);
    if (
      c.text !== expected[i].text || c.passed !== true ||
      typeof c.evidenceSha256 !== "string" || !SHA256.test(c.evidenceSha256)
    ) {
      fail("Full gate criterion evidence mismatch");
    }
  }
  return "Independent frozen full gate " + pinned;
}
async function main(args: string[]) {
  if (args.length < 3) {
    fail(
      "Usage: adapter.ts CONFIG.json next REPO | accept REPO ID EVIDENCE.json",
    );
  }
  const configPath = await Deno.realPath(args[0]),
    op = args[1],
    repo = await Deno.realPath(args[2]);
  if (
    (op !== "next" && op !== "accept") ||
    args.length !== (op === "next" ? 3 : 5)
  ) fail("Invalid adapter command");
  if (inside(configPath, repo)) {
    fail("Configuration must be outside editable checkout");
  }
  const config = rec(await load(configPath, 65536)) as unknown as Config;
  if (config.arm !== "original" && config.arm !== "fork") fail("Unknown arm");
  const toolRoot = await Deno.realPath(str(config.toolRoot)),
    exe = await Deno.realPath(str(config.executable));
  const git = await Deno.realPath(str(config.git)),
    home = await Deno.realPath(str(config.home)),
    denoDir = await Deno.realPath(str(config.denoDir));
  if ([toolRoot, exe, git, home, denoDir].some((p) => inside(p, repo))) {
    fail("Trusted executable, tool and home must be outside editable checkout");
  }
  const rootInfo = await Deno.lstat(repo + "/.plan");
  if (!rootInfo.isDirectory || rootInfo.isSymlink) {
    fail("Missing or linked plan directory");
  }
  const env = {
    HOME: home,
    TMPDIR: home,
    XDG_CACHE_HOME: home + "/cache",
    DENO_DIR: denoDir,
    PATH: git.slice(0, git.lastIndexOf("/")) + ":" +
      exe.slice(0, exe.lastIndexOf("/")) + ":/usr/bin:/bin",
    PLANTOOL_AGENT: "benchmark",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_TERMINAL_PROMPT: "0",
  };
  async function gitRun(cwd: string, command: string[]): Promise<string> {
    const p = await new Deno.Command(git, {
      args: command,
      cwd,
      env,
      clearEnv: true,
      stdout: "piped",
      stderr: "piped",
    }).output();
    if (!p.success) {
      fail(
        "Git command failed: " + command[0] + " " +
          decoder.decode(p.stderr).slice(0, 500),
      );
    }
    return decoder.decode(p.stdout);
  }
  if (
    (await gitRun(toolRoot, ["rev-parse", "HEAD"])).trim() !==
      REVISION[config.arm] ||
    (await gitRun(toolRoot, ["status", "--porcelain", "--untracked-files=no"]))
      .trim()
  ) fail("Tool revision or tracked worktree mismatch");
  if ((await gitRun(repo, ["rev-parse", "--show-toplevel"])).trim() !== repo) {
    fail("Not checkout root");
  }
  async function clean() {
    if (
      (await gitRun(repo, ["status", "--porcelain", "--untracked-files=all"]))
        .trim()
    ) fail("Adapter requires a clean disposable checkout");
  }
  const script = await Deno.realPath(
    toolRoot + "/bin/plantool." + (config.arm === "original" ? "js" : "ts"),
  );
  if (!inside(script, toolRoot)) fail("Tool entrypoint escapes pin");
  if ([repo, toolRoot, home, denoDir, git].some((p) => p.includes(","))) {
    fail("Comma in permission path");
  }
  const prefix = config.arm === "original" ? [script] : [
    "run",
    "--no-config",
    "--no-lock",
    "--no-npm",
    "--no-remote",
    "--allow-read=" + [repo, toolRoot, home, denoDir].join(","),
    "--allow-write=" +
    [home, denoDir, ...(op === "accept" ? [repo + "/.plan"] : [])].join(","),
    "--allow-env",
    "--allow-sys",
    "--allow-run=" + git,
    script,
  ];
  async function native(command: string[]): Promise<unknown> {
    const start = performance.now();
    const p = await new Deno.Command(exe, {
      args: [...prefix, ...command],
      cwd: repo,
      env,
      clearEnv: true,
      stdout: "piped",
      stderr: "piped",
    }).output();
    const wallMs = performance.now() - start;
    let value: unknown;
    let invalidJson = false;
    if (p.success) {
      try {
        value = JSON.parse(decoder.decode(p.stdout));
      } catch {
        invalidJson = true;
      }
    }
    // Only stderr carries raw command telemetry; it never enters the model prompt.
    const rawFullBytes =
      value && typeof value === "object" && !Array.isArray(value)
        ? (value as RecordValue).fullBytes
        : undefined;
    console.error(JSON.stringify({
      type: "native-plantool",
      arm: config.arm,
      command: command.map((a, i) =>
        i > 0 && command[i - 1] === "--note" ? "<evidence-note>" : a
      ),
      wallMs,
      exitCode: p.code,
      stdoutBytes: p.stdout.byteLength,
      stderrBytes: p.stderr.byteLength,
      stdoutSha256: await digest(p.stdout),
      rawFullBytes,
    }));
    if (!p.success) {
      fail(
        "Native Plantool command failed: " + command[0] + " (" + p.code + ") " +
          decoder.decode(p.stderr).slice(0, 1000),
      );
    }
    if (invalidJson) fail("Native command did not return JSON");
    return value;
  }
  async function selected() {
    const list = await native(["next", "--limit", "1", "--format", "json"]);
    if (!Array.isArray(list)) fail("Invalid native next");
    if (list.length === 0) return null;
    if (list.length !== 1) fail("Native next returned more than one ticket");
    const next = rec(list[0]),
      id = str(next.id),
      key = str(next.key),
      title = str(next.title);
    if (!ID.test(id) || !KEY.test(key)) {
      fail("Invalid native ticket identifier");
    }
    const ticket = rec(
      await native(["ticket", "show", id, "--format", "json"]),
    );
    const context = rec(
      await native(["context", id, "--budget", BUDGET, "--format", "json"]),
    );
    const ct = rec(context.ticket), ready = rec(context.readiness);
    if (
      ticket.id !== id || ct.id !== id || ticket.key !== key ||
      ct.key !== key || ticket.title !== title ||
      ticket.status !== "todo" || ready.ready !== true
    ) fail("Native next/show/context mismatch");
    if (context.truncated) {
      fail("Native context truncated; refuse silent information loss");
    }
    // Native original omits checks; both arms use the exact same frozen config.
    const projectConfig = rec(await load(repo + "/.plan/config.json"));
    const checks = projectConfig.checks;
    if (
      context.checks !== undefined &&
      canonical(context.checks) !== canonical(checks)
    ) fail("Native verification checks do not match frozen config");
    const common: RecordValue = {
      ...context,
      ...(checks === undefined ? {} : { checks }),
    };
    delete common.fullBytes; // only instrumentation differs with checks projection
    return {
      id,
      key,
      title,
      ticket,
      context: canonical({ ...common, ticketRecord: ticket }),
    };
  }
  await clean();
  const next = await selected();
  if (op === "next") {
    await clean(); // Native read commands must not change the checkout.
    console.log(
      JSON.stringify(
        next
          ? {
            ticket: {
              id: next.id,
              key: next.key,
              title: next.title,
              context: next.context,
            },
          }
          : { ticket: null, reason: "Native next returned no ready ticket" },
      ),
    );
    return;
  }
  if (!next || next.id !== args[3]) {
    fail("Evidence does not target the first native ready ticket");
  }
  const evidencePath = await Deno.realPath(args[4]);
  if (inside(evidencePath, repo)) {
    fail("Evidence must be runner-owned outside checkout");
  }
  const evidenceStat = await Deno.stat(evidencePath);
  if (!evidenceStat.isFile || evidenceStat.size > 1024 * 1024) {
    fail("Invalid or oversized evidence");
  }
  const bytes = await Deno.readFile(evidencePath);
  if (bytes.length > 1024 * 1024) fail("Oversized evidence");
  const evidence = rec(JSON.parse(decoder.decode(bytes))),
    head = (await gitRun(repo, ["rev-parse", "HEAD"])).trim();
  if (
    !SHA.test(head) || evidence.id !== next.id ||
    evidence.ticket !== next.key || evidence.codeCommit !== head
  ) fail("Evidence ticket or code commit does not match");
  await clean();
  const proof = verifyFullGate(config, evidence, next.ticket);
  const hash = await digest(bytes);
  // Only after verified full-gate (or explicit disposable fixture) proof.
  for (const [i, c] of criteria(next.ticket).entries()) {
    if (!c.met) {
      // ticket check prints text in both pins; use ticket update only via native check,
      // keeping its raw telemetry out of JSON stdout.
      const command = ["ticket", "check", next.id, String(i + 1)];
      const s = performance.now();
      const p = await new Deno.Command(exe, {
        args: [...prefix, ...command],
        cwd: repo,
        env,
        clearEnv: true,
        stdout: "piped",
        stderr: "piped",
      }).output();
      console.error(JSON.stringify({
        type: "native-plantool",
        arm: config.arm,
        command,
        wallMs: performance.now() - s,
        exitCode: p.code,
        stdoutBytes: p.stdout.byteLength,
        stderrBytes: p.stderr.byteLength,
        stdoutSha256: await digest(p.stdout),
      }));
      if (!p.success) fail("Native acceptance check failed");
    }
  }
  await native([
    "done",
    next.id,
    "--agent",
    "benchmark",
    "--note",
    proof + "; evidence SHA-256 " + hash,
    "--verified",
    "Runner-owned independent check/test evidence " + hash,
    "--commit",
    head,
    "--format",
    "json",
  ]);
  const after = rec(
    await native(["ticket", "show", next.id, "--format", "json"]),
  );
  if (
    after.status !== "done" ||
    canonical(normalizeTicket(after)) !==
      canonical(normalizeTicket(next.ticket)) ||
    criteria(after).some((c) => !c.met) ||
    (await gitRun(repo, ["rev-parse", "HEAD"])).trim() !== head
  ) fail("Native closure changed frozen normative ticket or HEAD");
  console.log(JSON.stringify({ ok: true }));
}
if (import.meta.main) {
  try {
    await main(Deno.args);
  } catch (error) {
    console.error(String(error));
    Deno.exit(1);
  }
}
