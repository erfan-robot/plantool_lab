// V3 fixed native self-plan adapter for the Neweb P1 tool-only comparison.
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
  allowSelfPlan?: boolean;
};
const REVISION = {
  original: "a6bd5a7c725ff59e326faadb10dc6c69080b7303",
  fork: "fa63c3fe6742462ed931fc573c6b2f15c05e994d",
};
const ID = /^[A-Za-z0-9_-]+$/;
const KEY = /^[A-Z][A-Z0-9_-]*-[0-9]+$/;
const SHA = /^[a-f0-9]{40}$/;
const FROZEN_PARENT = "01a2bf99-b5f4-7a24-ba7f-a2bbada5e038";
const REPAIR_LIMIT = 2;
const REPAIR_ACCEPTANCE =
  "Reproduce and resolve the failed independent static gate without changing frozen product acceptance.";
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
function boundedRepair(value: unknown, maxBytes: number): string {
  const text = str(value).trim();
  if (
    !text || text.startsWith("-") || /[\p{Cc}\p{Cf}]/u.test(text) ||
    new TextEncoder().encode(text).length > maxBytes
  ) {
    fail("Invalid or oversized repair text");
  }
  return text;
}
function normalizedText(text: string): string {
  return text.normalize("NFKC").replace(/\s+/gu, " ").trim().toLowerCase();
}
async function main(args: string[]) {
  if (args.length < 3) {
    fail(
      "Usage: adapter.ts CONFIG.json next REPO | create REPO FROZEN_PARENT_ID PROPOSAL.json",
    );
  }
  const configPath = await Deno.realPath(args[0]),
    op = args[1],
    repo = await Deno.realPath(args[2]);
  if (
    (op !== "next" && op !== "create") ||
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
    [home, denoDir, ...(op === "create" ? [repo + "/.plan"] : [])].join(","),
    "--allow-env",
    "--allow-sys",
    "--allow-run=" + git,
    script,
  ];
  async function native(
    command: string[],
    expectJson = true,
  ): Promise<unknown> {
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
    if (p.success && expectJson) {
      try {
        value = JSON.parse(decoder.decode(p.stdout));
      } catch {
        invalidJson = true;
      }
    }
    if (p.success && !expectJson) value = decoder.decode(p.stdout);
    // Only stderr carries raw command telemetry; it never enters the model prompt.
    const rawFullBytes =
      value && typeof value === "object" && !Array.isArray(value)
        ? (value as RecordValue).fullBytes
        : undefined;
    console.error(JSON.stringify({
      type: "native-plantool",
      arm: config.arm,
      command: command.map((a, i) =>
        i > 0 && ["--title", "--description"].includes(command[i - 1])
          ? "<repair-text>"
          : a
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
  if (op === "create") {
    if (config.allowSelfPlan !== true || args[3] !== FROZEN_PARENT) {
      fail(
        "Create requires trusted self-plan mode and the frozen NEWEB-3 parent",
      );
    }
    const proposalPath = await Deno.realPath(args[4]);
    if (inside(proposalPath, repo)) {
      fail("Proposal must be runner-owned outside checkout");
    }
    const proposal = rec(await load(proposalPath, 4096));
    if (Object.keys(proposal).sort().join(",") !== "description,title") {
      fail("Proposal accepts exactly title and description");
    }
    const title = boundedRepair(proposal.title, 120);
    const description = boundedRepair(proposal.description, 1200);
    const parent = rec(
      await native(["ticket", "show", FROZEN_PARENT, "--format", "json"]),
    );
    if (
      parent.id !== FROZEN_PARENT || parent.key !== "NEWEB-3" ||
      parent.status !== "todo"
    ) {
      fail("Frozen repair parent missing or not open");
    }
    const children = await native([
      "ticket",
      "list",
      "--parent",
      FROZEN_PARENT,
      "--format",
      "json",
    ]);
    if (!Array.isArray(children) || children.length >= REPAIR_LIMIT) {
      fail("Repair ticket limit reached");
    }
    for (const child of children.map(rec)) {
      if (
        normalizedText(str(child.title)) === normalizedText(title) ||
        normalizedText(str(child.description)) === normalizedText(description)
      ) {
        fail("Duplicate repair proposal");
      }
    }
    const head = (await gitRun(repo, ["rev-parse", "HEAD"])).trim();
    if (!SHA.test(head)) fail("Invalid checkout HEAD");
    await clean();
    const created = rec(
      await native([
        "ticket",
        "create",
        "--kind",
        "task",
        "--status",
        "todo",
        "--parent",
        FROZEN_PARENT,
        "--title",
        title,
        "--description",
        description,
        "--why",
        "Temporary technical repair proposed after a failed independent static micro-gate in this disposable benchmark; does not change frozen product acceptance.",
        "--accept",
        REPAIR_ACCEPTANCE,
        "--format",
        "json",
      ]),
    );
    const id = str(created.id);
    if (!ID.test(id)) fail("Invalid created ticket ID");
    const actual = rec(
      await native(["ticket", "show", id, "--format", "json"]),
    );
    const key = str(actual.key);
    if (
      actual.id !== id || !KEY.test(key) || actual.parentId !== FROZEN_PARENT ||
      actual.kind !== "task" || actual.status !== "todo" ||
      actual.title !== title ||
      actual.description !== description ||
      canonical(actual.acceptance) !==
        canonical([{ text: REPAIR_ACCEPTANCE, met: false }]) ||
      actual.assignee || actual.outcome || actual.completedAt
    ) {
      fail("Native create did not preserve the technical repair-only contract");
    }
    const valid = await native(["validate"], false);
    const design = await native(["check"], false);
    if (
      typeof valid !== "string" || valid.trim() !== "Project is valid." ||
      typeof design !== "string" ||
      design.trim() !== "Design is consistent (0 warning(s))."
    ) {
      fail("Native plan validation or design consistency was not clean");
    }
    const changes = (await gitRun(repo, [
      "status",
      "--porcelain",
      "--untracked-files=all",
      "-z",
    ])).split("\0").filter(Boolean);
    if (
      changes.length !== 1 ||
      !new RegExp("^\\?\\? \\.plan/tickets/[A-Za-z0-9_-]+/" + id + "\\.json$")
        .test(changes[0]) ||
      (await gitRun(repo, ["rev-parse", "HEAD"])).trim() !== head
    ) {
      fail(
        "Native create touched unexpected paths or HEAD; runner must discard the disposable candidate",
      );
    }
    console.log(JSON.stringify({ ok: true, ticket: { id, key, title } }));
    return;
  }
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
}
if (import.meta.main) {
  try {
    await main(Deno.args);
  } catch (error) {
    console.error(String(error));
    Deno.exit(1);
  }
}
