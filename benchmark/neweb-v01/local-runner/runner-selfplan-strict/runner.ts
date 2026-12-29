/** Native Deno local factory runner. No model-selected command execution. */
const DEC = new TextDecoder("utf-8", { fatal: true });
const ENC = new TextEncoder();
const pretty = (v: unknown) => JSON.stringify(v, null, 2) + "\n";
function die(message: string): never {
  throw Error(message);
}
const sha256 = async (s: string) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", ENC.encode(s))),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
const exists = async (p: string) => {
  try {
    await Deno.lstat(p);
    return true;
  } catch (e) {
    if (e instanceof Deno.errors.NotFound) return false;
    throw e;
  }
};
async function atomic(p: string, v: unknown) {
  const t = `${p}.${crypto.randomUUID()}.tmp`;
  try {
    await Deno.writeTextFile(t, pretty(v), { createNew: true });
    await Deno.rename(t, p);
  } finally {
    if (await exists(t)) await Deno.remove(t);
  }
}
const load = async <T>(p: string) =>
  JSON.parse(await Deno.readTextFile(p)) as T;
interface FilePolicy {
  path: string;
  create?: boolean;
  imports?: string[];
}
interface GateFile {
  path: string;
  source: string;
  sha256: string;
}
interface TicketPolicy {
  files: FilePolicy[];
  check: string[];
  tests: string[];
  expectedTests: number;
  read?: string[];
  gateFiles?: GateFile[];
  importMap?: string;
  closeTicket?: boolean;
  staticOnly?: boolean;
  taskHint?: string;
  editMode?: "full-file" | "replace-exact";
  contextMode?: "full" | "compact";
  editTargets?: ExactTarget[];
}
interface Config {
  schemaVersion: 1;
  selfPlan: {
    rootKey: string;
    maxActions: number;
    maxRepairs: number;
    inspectItems?: InspectItem[];
    gateFailureHint?: string;
  };
  seed: string;
  expectedTree: string;
  gitExecutable?: string;
  adapter: { executable: string; args: string[] };
  model: {
    endpoint: string;
    name: string;
    fixture?: boolean;
    context: number;
    maxTokens: number;
    seed: number;
  };
  limits: {
    wallMs: number;
    modelMs: number;
    checkMs: number;
    adapterMs: number;
    attemptsPerTicket: number;
    maxTickets: number;
    maxPromptBytes: number;
    maxResponseBytes: number;
    maxFileBytes: number;
  };
  commonGates: string;
  tickets: Record<string, TicketPolicy>;
}
interface ExactTarget {
  path: string;
  old: string;
}
interface Ticket {
  id: string;
  key: string;
  title: string;
  context: string;
}
interface Replacement {
  path: string;
  content: string;
}
interface ProcessResult {
  ok: boolean;
  code: number;
  stdout: string;
  stderr: string;
  wallMs: number;
  timeout: boolean;
  outputLimit: boolean;
}
interface CheckEvidence {
  kind: string;
  phase?: "pre-commit" | "post-commit";
  ok: boolean;
  code: number;
  wallMs: number;
  timeout: boolean;
  outputLimit: boolean;
  stdout: string;
  stderr: string;
}
interface Accepted {
  ticket: string;
  id: string;
  attempt: number;
  codeCommit: string;
  planCommit: string;
  checks: CheckEvidence[];
  patchPath: string;
  planPatchPath: string | null;
  closed: boolean;
  modelWallMs: number;
}
interface InspectItem {
  id: string;
  files: string[];
  mode: "type-exports";
  maxBytes?: number;
}
interface Repair {
  id: string;
  key: string;
  title: string;
  description: string;
  parentId: string;
  commit: string;
  patchPath: string;
}
interface Pending {
  action: number;
  candidate: string;
  publish?: { kind: "code"; value: Accepted } | {
    kind: "repair";
    value: Repair;
  };
}
interface State {
  schemaVersion: 3;
  configHash: string;
  sourceCommit: string;
  sourceTree: string;
  acceptedHead: string;
  startedAt: number;
  lastClock: number;
  lastSavedAt: number;
  root: Ticket | null;
  actions: number;
  editAttempts: number;
  editFailures: number;
  lastRepairFailure: number;
  repairs: Repair[];
  observations: Record<string, string>;
  feedback: string;
  accepted: Accepted[];
  pending: Pending | null;
  stop: string | null;
  finishedAt: number | null;
  timing: {
    modelMs: number;
    nativeToolMs: number;
    reviewMs: number;
    inspectMs: number;
    resumeGapMs: number;
  };
}
const safeInteger = (x: unknown, min: number, max: number): x is number =>
  typeof x === "number" && Number.isSafeInteger(x) && x >= min && x <= max;
const isRecord = (x: unknown): x is Record<string, unknown> =>
  x !== null && typeof x === "object" && !Array.isArray(x);
export function relativePath(p: unknown): p is string {
  return typeof p === "string" && /^[A-Za-z0-9._/-]+$/.test(p) &&
    p.split("/").every((s) =>
      s && s !== "." && s !== ".." && !s.startsWith(".")
    );
}
export function validPath(p: unknown): p is string {
  return relativePath(p) && p.endsWith(".ts");
}
export function editablePath(p: unknown): boolean {
  return validPath(p) &&
    !p.split("/").some((s) =>
      [
        "test",
        "tests",
        "tools",
        "node_modules",
        "fixtures",
        "scripts",
        "factory-gate",
      ]
        .includes(
          s,
        )
    ) && !/(?:\.test|\.spec|\.config|\.d)\.ts$/.test(p);
}
export function loopback(value: string) {
  const u = new URL(value);
  if (
    u.protocol !== "http:" ||
    !["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) ||
    u.pathname !== "/api/generate" || u.username || u.password || u.search ||
    u.hash || !u.port
  ) {
    die(
      "Ollama endpoint must be explicit local HTTP /api/generate with a port.",
    );
  }
  return u.href;
}
export function validateConfig(c: Config) {
  if (
    c.schemaVersion !== 1 || typeof c.seed !== "string" ||
    !/^[a-f0-9]{40}$/.test(c.expectedTree) ||
    !c.adapter.executable.startsWith("/") || !Array.isArray(c.adapter.args) ||
    c.adapter.args.some((a) => typeof a !== "string") ||
    typeof c.commonGates !== "string" || c.commonGates.length > 100_000
  ) die("Invalid trusted run config.");
  if (c.gitExecutable !== undefined && !c.gitExecutable.startsWith("/")) {
    die("gitExecutable must be an absolute trusted Git binary.");
  }
  loopback(c.model.endpoint);
  if (
    typeof c.model.name !== "string" || !c.model.name ||
    !safeInteger(c.model.context, 512, 131072) ||
    !safeInteger(c.model.maxTokens, 16, 32768) ||
    !safeInteger(c.model.seed, 0, 2147483647) ||
    c.model.maxTokens >= c.model.context
  ) die("Invalid model settings.");
  const l = c.limits;
  for (const [k, v] of Object.entries(l)) {
    if (!safeInteger(v, 1, 1_000_000_000)) die(`Invalid limit ${k}`);
  }
  if (
    l.wallMs > 86_400_000 || l.attemptsPerTicket > 10 || l.maxTickets > 100 ||
    l.maxFileBytes > 131072 || l.maxResponseBytes > 1_048_576 ||
    l.maxPromptBytes > 1_048_576
  ) die("Safety ceiling exceeded.");
  for (const [key, p] of Object.entries(c.tickets)) {
    if (
      !/^[A-Z][A-Z0-9_-]*-[0-9]+$/.test(key) || !Array.isArray(p.files) ||
      !p.files.length || p.files.length > 8 || !p.files.every((f) =>
        editablePath(f.path) ||
        (p.staticOnly === true && validPath(f.path) &&
          f.path.endsWith(".d.ts") &&
          editablePath(f.path.replace(/\.d\.ts$/, ".ts")))
      ) || new Set(p.files.map((f) =>
          f.path
        )).size !== p.files.length ||
      !Array.isArray(p.check) || (!p.staticOnly && !p.check.length) ||
      !p.check.every(validPath) ||
      !Array.isArray(p.tests) || !p.tests.length || !p.tests.every(validPath) ||
      !safeInteger(p.expectedTests, 1, 10000)
    ) die(`Invalid policy ${key}`);
    if (
      p.editMode !== undefined && p.editMode !== "full-file" &&
      p.editMode !== "replace-exact"
    ) die("Invalid editMode");
    if (
      p.contextMode !== undefined && p.contextMode !== "full" &&
      p.contextMode !== "compact"
    ) die("Invalid contextMode");
    if (p.editMode === "replace-exact") validateExactTargets(p);
    else if (p.editTargets !== undefined) {
      die(
        "editTargets require replace-exact mode",
      );
    }
    if (p.closeTicket === true && (!c.model.fixture || p.staticOnly)) {
      die(
        "Real full-ticket closure requires separately implemented criterion-specific gates; use closeTicket:false.",
      );
    }
    if (
      p.staticOnly === true &&
      (p.check.length || p.closeTicket === true ||
        p.tests.some((t) => !(p.gateFiles ?? []).some((g) => g.path === t)))
    ) {
      die(
        "Static-only micro-step must use external pinned tests only, no typecheck or close.",
      );
    }
    if (p.tests.some((t) => p.files.some((f) => f.path === t))) {
      die("Independent tests cannot be editable by model.");
    }
    for (const r of p.read ?? []) {
      if (
        !relativePath(r) ||
        p.files.some((f) =>
          f.path.startsWith(r + "/") || (f.path === r && !p.staticOnly)
        )
      ) {
        die(
          "Read fixtures must be trusted, narrow and separate from editable code.",
        );
      }
    }
    for (const g of p.gateFiles ?? []) {
      if (
        !validPath(g.path) || !g.path.startsWith("factory-gate/") ||
        !g.source.startsWith("/") || !/^[a-f0-9]{64}$/.test(g.sha256) ||
        p.files.some((f) => f.path === g.path)
      ) die("Invalid protected gate file.");
    }
    if (
      p.importMap !== undefined &&
      (!relativePath(p.importMap) || !p.importMap.endsWith(".json"))
    ) die("Import map must be a tracked local JSON path.");
    for (const f of p.files) {
      for (const imp of f.imports ?? []) {
        if (
          typeof imp !== "string" ||
          (!/^\.{1,2}\/[A-Za-z0-9._/-]+\.ts$/.test(imp) &&
            !(p.importMap && /^@[A-Za-z0-9_/-]+$/.test(imp)))
        ) die("Only explicitly allowed relative .ts imports.");
      }
    }
  }
}
export function proposal(
  raw: string,
  p: TicketPolicy,
  maxBytes: number,
): Replacement[] {
  const v: unknown = JSON.parse(raw);
  if (
    !isRecord(v) || Object.keys(v).join() !== "replacements" ||
    !Array.isArray(v.replacements) || !v.replacements.length ||
    v.replacements.length > p.files.length
  ) die("Expected {replacements:[{path,content}]} only.");
  const out: Replacement[] = [];
  for (const r of v.replacements) {
    if (
      !isRecord(r) || Object.keys(r).sort().join() !== "content,path" ||
      typeof r.path !== "string" || typeof r.content !== "string" ||
      !p.files.some((f) => f.path === r.path) ||
      ENC.encode(r.content).length > maxBytes || out.some((x) =>
        x.path === r.path
      )
    ) die("Replacement outside policy, duplicate, or too large.");
    out.push({ path: r.path, content: r.content });
  }
  return out;
}
/** V2 restricted exact replacement: no model-controlled file reconstruction. */
function validateExactTargets(p: TicketPolicy): ExactTarget[] {
  const targets = p.editTargets;
  if (
    p.staticOnly !== true || p.closeTicket === true ||
    !Array.isArray(targets) || !targets.length || targets.length > 16 ||
    p.files.some((f) => f.create)
  ) {
    die(
      "replace-exact requires static-only open micro-step and existing files",
    );
  }
  const seen = new Set<string>();
  for (const t of targets) {
    if (
      !isRecord(t) || Object.keys(t).sort().join() !== "old,path" ||
      typeof t.path !== "string" || typeof t.old !== "string" || !t.old ||
      ENC.encode(t.old).length > 4096 || !p.files.some((f) => f.path === t.path)
    ) die("Invalid preauthorized exact target");
    const id = JSON.stringify([t.path, t.old]);
    if (seen.has(id)) die("Duplicate preauthorized exact target");
    seen.add(id);
  }
  if (p.files.some((f) => !targets.some((t) => t.path === f.path))) {
    die("Every editable file in exact mode requires a target");
  }
  return targets;
}
function exactRanges(
  targets: ExactTarget[],
  files: Record<string, string | null>,
) {
  const ranges = targets.map((t) => {
    const source = files[t.path];
    if (typeof source !== "string") {
      die("Exact target requires existing UTF-8 file");
    }
    const start = source.indexOf(t.old);
    if (start < 0 || source.indexOf(t.old, start + 1) >= 0) {
      die("Preauthorized old text must match exactly once");
    }
    return { ...t, start, end: start + t.old.length };
  });
  for (let i = 0; i < ranges.length; i++) {
    for (let j = i + 1; j < ranges.length; j++) {
      const a = ranges[i], b = ranges[j];
      if (a.path === b.path && a.start < b.end && b.start < a.end) {
        die("Overlapping exact targets");
      }
    }
  }
  return ranges;
}
export function exactProposal(
  raw: string,
  p: TicketPolicy,
  files: Record<string, string | null>,
  maxBytes: number,
): Replacement[] {
  const targets = validateExactTargets(p), ranges = exactRanges(targets, files);
  const v: unknown = JSON.parse(raw);
  if (
    !isRecord(v) || Object.keys(v).join() !== "edits" ||
    !Array.isArray(v.edits) || v.edits.length !== targets.length
  ) die("Expected exactly one edit per authorized target");
  const edits = new Map<string, string>();
  for (const e of v.edits) {
    if (
      !isRecord(e) || Object.keys(e).sort().join() !== "new,old,path" ||
      typeof e.path !== "string" || typeof e.old !== "string" ||
      typeof e.new !== "string" || !e.new || e.new === e.old ||
      ENC.encode(e.new).length > 4096 ||
      (!e.old.includes("\n") && /[\r\n]/.test(e.new)) ||
      Array.from(e.new).some((ch) => {
        const code = ch.charCodeAt(0);
        return code < 32 && ![9, 10, 13].includes(code);
      }) ||
      new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
          ENC.encode(e.new),
        ) !== e.new
    ) die("Invalid or no-op exact edit");
    const id = JSON.stringify([e.path, e.old]);
    if (
      !targets.some((t) => JSON.stringify([t.path, t.old]) === id) ||
      edits.has(id)
    ) die("Unauthorized or duplicate old text");
    edits.set(id, e.new);
  }
  const out: Replacement[] = [];
  for (const path of new Set(targets.map((t) => t.path))) {
    let next = files[path]!;
    for (
      const r of ranges.filter((t) => t.path === path).sort((a, b) =>
        b.start - a.start
      )
    ) {
      next = next.slice(0, r.start) +
        edits.get(JSON.stringify([r.path, r.old]))! + next.slice(r.end);
    }
    if (next === files[path] || ENC.encode(next).length > maxBytes) {
      die("No-op or oversized resulting file");
    }
    out.push({ path, content: next });
  }
  return out;
}
export function compactTicket(
  ticket: Ticket,
): { key: string; title: string; description: string } {
  const context: unknown = JSON.parse(ticket.context);
  if (!isRecord(context)) die("Expected normalized ticket context JSON");
  const record = context.ticketRecord ?? context.ticket;
  if (
    !isRecord(record) || record.key !== ticket.key ||
    record.title !== ticket.title || typeof record.description !== "string"
  ) die("Normalized ticket description/key/title mismatch");
  return {
    key: ticket.key,
    title: ticket.title,
    description: record.description,
  };
}
/** Conservative pure module lane. Heuristic, NOT hostile JS sandbox. */
export function pureSource(source: string, allowedImports: string[]): void {
  if (
    /@ts-(?:ignore|nocheck|expect-error)|<reference\s|\\[uUxX][0-9a-fA-F]|\b(?:Deno|globalThis|process|require|eval|Function|Worker|SharedWorker|WebAssembly|fetch|WebSocket|XMLHttpRequest|importScripts|constructor|prototype|__proto__|Reflect|Proxy|Atomics|SharedArrayBuffer|setTimeout|setInterval|queueMicrotask)\b/
      .test(source)
  ) die("Unsupported or unsafe source token; pure TS lane only.");
  let rest = source.replace(
    /^[\t ]*import(?:\s+[\s\S]*?\s+from\s+|\s*)["']([^"'\n]+)["'][\t ]*;?[\t ]*$/gm,
    (_statement, spec: string) => {
      if (!allowedImports.includes(spec)) die(`Import not allowed: ${spec}`);
      return "";
    },
  );
  if (/\bimport\b|\bexport\s+(?:\*|\{[^}]*\})\s+from\b/.test(rest)) {
    die("Dynamic, complex or re-export imports are unsupported.");
  }
  // Avoid prelude directives, computed/module injection and obvious global mutations.
  rest = rest.trim();
  if (!rest) die("Empty proposal.");
}
async function bounded(
  exe: string,
  args: string[],
  cwd: string,
  timeout: number,
  env: Record<string, string>,
  cap = 131072,
): Promise<ProcessResult> {
  const start = performance.now();
  if (timeout <= 0) die("Time budget exhausted.");
  const child = new Deno.Command(exe, {
    args,
    cwd,
    clearEnv: true,
    env,
    stdout: "piped",
    stderr: "piped",
    stdin: "null",
  }).spawn();
  let timed = false, limited = false;
  const kill = () => {
    try {
      child.kill("SIGKILL");
    } catch { /* exited */ }
  };
  const timer = setTimeout(() => {
    timed = true;
    kill();
  }, timeout);
  async function collect(stream: ReadableStream<Uint8Array>) {
    const chunks: Uint8Array[] = [];
    let total = 0;
    for await (const chunk of stream) {
      if (total + chunk.length > cap) {
        limited = true;
        kill();
        break;
      }
      chunks.push(chunk);
      total += chunk.length;
    }
    const result = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) {
      result.set(c, off);
      off += c.length;
    }
    return new TextDecoder().decode(result);
  }
  try {
    const [status, stdout, stderr] = await Promise.all([
      child.status,
      collect(child.stdout),
      collect(child.stderr),
    ]);
    return {
      ok: status.success && !timed && !limited,
      code: status.code,
      stdout,
      stderr,
      wallMs: Math.round(performance.now() - start),
      timeout: timed,
      outputLimit: limited,
    };
  } finally {
    clearTimeout(timer);
  }
}
const gitEnv = {
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_TERMINAL_PROMPT: "0",
  GIT_OPTIONAL_LOCKS: "0",
  PATH: "/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:/usr/local/bin",
};
let gitExecutable = "/usr/bin/git";
async function git(
  cwd: string,
  args: string[],
  timeout = 15000,
): Promise<string> {
  const r = await bounded(
    gitExecutable,
    [
      "-c",
      "core.hooksPath=/dev/null",
      "-c",
      "protocol.allow=never",
      "-c",
      "protocol.file.allow=always",
      "-c",
      "user.name=Local Factory Lab",
      "-c",
      "user.email=factory@example.invalid",
      ...args,
    ],
    cwd,
    timeout,
    gitEnv,
    2_097_152,
  );
  if (!r.ok) die(`Git ${args[0]} failed: ${r.stderr.slice(0, 1000)}`);
  return r.stdout;
}
const list = (s: string) => s.split("\0").filter(Boolean);
async function clean(repo: string) {
  if (
    (await git(repo, [
      "status",
      "--porcelain",
      "--untracked-files=all",
      "--ignore-submodules=none",
    ])).trim()
  ) die("Expected clean local checkout.");
}
async function changes(repo: string) {
  return [
    ...new Set([
      ...list(
        await git(repo, [
          "diff",
          "--name-only",
          "--no-renames",
          "-z",
          "HEAD",
          "--",
        ]),
      ),
      ...list(
        await git(repo, ["ls-files", "--others", "--exclude-standard", "-z"]),
      ),
    ]),
  ].sort();
}
async function noSymlink(repo: string, p: string, allowMissing = false) {
  let dir = repo;
  for (const part of p.split("/")) {
    dir += "/" + part;
    if (!await exists(dir)) {
      if (allowMissing) continue;
      die(`Missing required path ${p}`);
    }
    const st = await Deno.lstat(dir);
    if (st.isSymlink) die(`Symlink forbidden: ${p}`);
  }
}
async function cloneLocal(source: string, dest: string, head: string) {
  await git(source, [
    "clone",
    "--quiet",
    "--no-hardlinks",
    "--no-checkout",
    "--no-recurse-submodules",
    source,
    dest,
  ]);
  await git(dest, ["checkout", "--quiet", "--detach", head]);
  await clean(dest);
}
async function getTicket(
  c: Config,
  out: string,
  repo: string,
  op: string,
  timeout: number,
  extra: string[],
): Promise<{ value: unknown; wallMs: number; nativeStderr: string }> {
  const r = await bounded(
    c.adapter.executable,
    [...c.adapter.args, op, repo, ...extra],
    out,
    timeout,
    {
      PATH: gitEnv.PATH,
      HOME: `${out}/adapter-home`,
      DENO_DIR: `${out}/deno-cache`,
      PLANTOOL_NO_REGISTER: "1",
      NO_COLOR: "1",
    },
  );
  if (!r.ok) die(`Adapter ${op} failed: ${r.stderr.slice(0, 1000)}`);
  return {
    value: JSON.parse(r.stdout),
    wallMs: r.wallMs,
    nativeStderr: r.stderr.slice(0, 16000),
  };
}
/** Discriminated JSON Schema mirrors the exact runtime action parser. */
export function strictActionSchema(
  targetCount: number,
  inspectTargets: string[],
  repairAllowed: boolean,
  editAllowed: boolean,
) {
  if (!safeInteger(targetCount, 1, 16)) die("Invalid exact target count");
  const branch = (action: string, properties: Record<string, unknown>) => ({
    type: "object",
    additionalProperties: false,
    required: ["action", ...Object.keys(properties)],
    properties: { action: { type: "string", enum: [action] }, ...properties },
  });
  return {
    oneOf: [
      ...(editAllowed
        ? [branch("edit", {
          edits: {
            type: "array",
            minItems: targetCount,
            maxItems: targetCount,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["path", "old", "new"],
              properties: {
                path: { type: "string" },
                old: { type: "string" },
                new: { type: "string" },
              },
            },
          },
        })]
        : []),
      ...(repairAllowed
        ? [
          branch("repair", {
            title: { type: "string", minLength: 1, maxLength: 100 },
            description: { type: "string", minLength: 1, maxLength: 480 },
          }),
        ]
        : []),
      ...(inspectTargets.length
        ? [
          branch("inspect", {
            target: { type: "string", enum: inspectTargets },
          }),
        ]
        : []),
      branch("finish", {
        reason: { type: "string", minLength: 1, maxLength: 240 },
      }),
    ],
  };
}
const actionNames = ["edit", "repair", "inspect", "finish"];
const actionFields = [
  "action",
  "edits",
  "title",
  "description",
  "target",
  "reason",
];
/** Never retain model values or arbitrary key names in shape telemetry. */
export function actionShape(
  raw: string,
): {
  jsonKind: string;
  keys: string[];
  keyCount: number;
  unknownKeyCount: number;
  action: string | null;
} {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return {
      jsonKind: "invalid-json",
      keys: [],
      keyCount: 0,
      unknownKeyCount: 0,
      action: null,
    };
  }
  if (!isRecord(value)) {
    return {
      jsonKind: Array.isArray(value)
        ? "array"
        : value === null
        ? "null"
        : typeof value,
      keys: [],
      keyCount: 0,
      unknownKeyCount: 0,
      action: null,
    };
  }
  const keys = Object.keys(value),
    known = keys.filter((k) => actionFields.includes(k)).sort();
  return {
    jsonKind: "object",
    keys: known,
    keyCount: keys.length,
    unknownKeyCount: keys.length - known.length,
    action:
      typeof value.action === "string" && actionNames.includes(value.action)
        ? value.action
        : null,
  };
}
async function ask(
  c: Config,
  s: State,
  ticket: Ticket,
  files: Record<string, string | null>,
  timeout: number,
) {
  const policy = c.tickets[c.selfPlan.rootKey],
    targets = validateExactTargets(policy);
  exactRanges(targets, files);
  const available = (c.selfPlan.inspectItems ?? []).filter((i) =>
    !(i.id in s.observations)
  );
  const repairAllowed = s.editFailures > s.lastRepairFailure &&
    s.repairs.length < c.selfPlan.maxRepairs;
  const editAllowed = s.editAttempts < c.limits.attemptsPerTicket;
  const prompt = JSON.stringify({
    task:
      "Return exactly ONE JSON action object. Select only an available action shape below. Include only that action’s required keys; omit every unused field, even if empty or null. Do not claim done, execute code, or add arbitrary paths. If source evidence is missing, inspect a listed available item first; use actual feedback and the frozen root remains open.",
    actionShapes: {
      ...(available.length
        ? { inspect: { action: "inspect", target: available[0].id } }
        : {}),
      ...(editAllowed
        ? {
          edit: {
            action: "edit",
            edits: [{
              path: "<authorized path>",
              old: "<exact old text>",
              new: "<replacement>",
            }],
          },
        }
        : {}),
      ...(repairAllowed
        ? {
          repair: {
            action: "repair",
            title: "<short title>",
            description: "<technical description>",
          },
        }
        : {}),
      finish: { action: "finish", reason: "<short reason>" },
    },
    actionRules:
      "Examples show shapes only, not literal placeholder values. For edit, include exactly one path/old/new per authorized target. Inspect only a listed available target. Do not mix fields across action shapes.",
    commonGates: c.commonGates,
    rootTicket: compactTicket(s.root!),
    selectedTicket: compactTicket(ticket),
    taskHint: policy.taskHint ?? "",
    targets,
    inspectAvailable: (c.selfPlan.inspectItems ?? []).filter((i) =>
      !(i.id in s.observations)
    ).map((i) => ({ id: i.id, mode: i.mode, files: i.files })),
    observations: s.observations,
    localRepairs: s.repairs.map((r) => ({
      key: r.key,
      title: r.title,
      description: r.description,
      status: "todo",
    })),
    previousFailure: s.feedback,
    budget: {
      actionsRemaining: c.selfPlan.maxActions - s.actions + 1,
      editAttemptsRemaining: c.limits.attemptsPerTicket - s.editAttempts,
      repairAllowed: s.editFailures > s.lastRepairFailure &&
        s.repairs.length < c.selfPlan.maxRepairs,
    },
  });
  const format = strictActionSchema(
    targets.length,
    available.map((i) => i.id),
    repairAllowed,
    editAllowed,
  );
  const promptBytes = ENC.encode(prompt).length;
  if (promptBytes > c.limits.maxPromptBytes) {
    die("Prompt exceeds fixed budget; ticket needs bounded context.");
  }
  const start = performance.now();
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeout);
  try {
    const response = await fetch(loopback(c.model.endpoint), {
      method: "POST",
      redirect: "error",
      headers: { "content-type": "application/json" },
      signal: abort.signal,
      body: JSON.stringify({
        model: c.model.name,
        prompt,
        stream: false,
        think: false,
        format,
        options: {
          temperature: 0,
          seed: c.model.seed,
          num_ctx: c.model.context,
          num_predict: c.model.maxTokens,
        },
      }),
    });
    if (!response.ok || !response.body) {
      die(`Local model HTTP ${response.status}`);
    }
    const reader = response.body.getReader();
    const arrays: Uint8Array[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.length;
        if (bytes > c.limits.maxResponseBytes) {
          abort.abort();
          die("Local model response too large.");
        }
        arrays.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const all = new Uint8Array(bytes);
    let pos = 0;
    for (const a of arrays) {
      all.set(a, pos);
      pos += a.length;
    }
    const v: unknown = JSON.parse(DEC.decode(all));
    if (!isRecord(v) || typeof v.response !== "string" || v.done !== true) {
      die("Invalid/incomplete local model response.");
    }
    const metric = (k: string) =>
      typeof v[k] === "number" && Number.isFinite(v[k]) && (v[k] as number) >= 0
        ? v[k] as number
        : null;
    return {
      raw: v.response,
      promptBytes,
      editMode: "replace-exact",
      contextMode: "compact",
      wallMs: Math.round(performance.now() - start),
      promptTokens: metric("prompt_eval_count"),
      evalTokens: metric("eval_count"),
      promptEvalNs: metric("prompt_eval_duration"),
      evalNs: metric("eval_duration"),
      totalNs: metric("total_duration"),
      loadNs: metric("load_duration"),
      doneReason: typeof v.done_reason === "string" ? v.done_reason : null,
    };
  } finally {
    clearTimeout(timer);
  }
}
const flags = [
  "--no-config",
  "--no-lock",
  "--no-npm",
  "--no-remote",
  "--cached-only",
];
const deny = [
  "--no-prompt",
  "--deny-write",
  "--deny-net",
  "--deny-env",
  "--deny-run",
  "--deny-ffi",
  "--deny-sys",
  "--deny-import",
];
async function checkCandidate(
  candidate: string,
  out: string,
  policy: TicketPolicy,
  timeout: () => number,
  fixturePhase?: "pre-commit" | "post-commit",
): Promise<CheckEvidence[]> {
  const env = {
    DENO_DIR: `${out}/deno-cache`,
    HOME: `${out}/adapter-home`,
    NO_COLOR: "1",
  };
  const results: CheckEvidence[] = [];
  for (const path of [...policy.check, ...policy.tests]) {
    await noSymlink(candidate, path);
  }
  const readPaths = [];
  async function inspect(dir: string) {
    const st = await Deno.lstat(dir);
    if (st.isSymlink) die("Symlink in trusted fixture");
    if (st.isDirectory) {
      for await (const ent of Deno.readDir(dir)) {
        await inspect(`${dir}/${ent.name}`);
      }
    } else if (!st.isFile) die("Non-regular fixture");
  }
  for (const path of policy.read ?? []) {
    await noSymlink(candidate, path);
    const absolute = `${candidate}/${path}`;
    await inspect(absolute);
    readPaths.push(absolute);
  }
  const importFlags = policy.importMap
    ? [`--import-map=${policy.importMap}`]
    : [];
  if (policy.importMap) {
    await noSymlink(candidate, policy.importMap);
    if (
      (await git(candidate, ["ls-files", "--", policy.importMap])).trim() !==
        policy.importMap
    ) die("Import map must be immutable tracked file.");
  }
  const readFlag = readPaths.length
    ? `--allow-read=${readPaths.join(",")}`
    : "--deny-read";
  const commands: [string, string[]][] = [];
  if (!policy.staticOnly) {
    commands.push(["check", [
      "check",
      ...flags,
      ...importFlags,
      ...policy.check,
      ...policy.tests,
    ]]);
  }
  commands.push([policy.staticOnly ? "static-test" : "test", [
    "test",
    ...flags,
    ...importFlags,
    ...deny,
    readFlag,
    "--reporter=dot",
    ...policy.tests,
    ...(fixturePhase ? ["--", `--factory-fixture-${fixturePhase}`] : []),
  ]]);
  for (const [kind, args] of commands) {
    const r = await bounded(
      Deno.execPath(),
      [...args],
      candidate,
      timeout(),
      env,
    );
    let ok = r.ok;
    if (kind === "test" || kind === "static-test") {
      const m = r.stdout.match(/ok\s*\|\s*(\d+) passed\s*\|\s*0 failed/);
      ok = ok && m !== null && Number(m[1]) === policy.expectedTests;
    }
    results.push({
      ...r,
      kind,
      ok,
      stdout: r.stdout.slice(0, 16000),
      stderr: r.stderr.slice(0, 16000),
    });
    if (!ok) break;
  }
  return results;
}
export function unchangedNormative(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
) {
  const clean = (x: Record<string, unknown>) => {
    const y = { ...x };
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
    ) delete y[k];
    if (Array.isArray(y.acceptance)) {
      y.acceptance = y.acceptance.map((a) => {
        if (!isRecord(a)) die("Invalid acceptance");
        const copy = { ...a };
        delete copy.met;
        return copy;
      });
    }
    return y;
  };
  const canonical = (x: unknown): string =>
    JSON.stringify(
      x,
      (_k, v) =>
        isRecord(v)
          ? Object.fromEntries(
            Object.entries(v).sort(([a], [b]) => a.localeCompare(b)),
          )
          : v,
    );
  if (
    canonical(clean(before)) !== canonical(clean(after)) ||
    after.status !== "done"
  ) {
    die(
      "Adapter changed normative ticket fields or did not close selected ticket.",
    );
  }
}
async function log(out: string, event: Record<string, unknown>) {
  await Deno.writeTextFile(
    `${out}/metrics.jsonl`,
    JSON.stringify({ at: new Date().toISOString(), ...event }) + "\n",
    { append: true, create: true },
  );
}
async function save(out: string, s: State) {
  s.lastSavedAt = Date.now();
  await atomic(`${out}/state.json`, s);
}
function remaining(s: State, c: Config) {
  const now = Date.now();
  if (now < s.lastClock || now < s.startedAt) die("Clock moved backwards.");
  s.lastClock = now;
  return Math.max(0, c.limits.wallMs - (now - s.startedAt));
}
function cap(s: State, c: Config, max: number) {
  return Math.min(max, remaining(s, c));
}
function asTicket(x: unknown): Ticket | null {
  if (!isRecord(x) || !Object.hasOwn(x, "ticket")) {
    die("Invalid adapter next JSON.");
  }
  if (x.ticket === null) return null;
  const t = x.ticket;
  if (
    !isRecord(t) || typeof t.id !== "string" ||
    !/^[A-Za-z0-9_-]+$/.test(t.id) || typeof t.key !== "string" ||
    !/^[A-Z][A-Z0-9_-]*-[0-9]+$/.test(t.key) || typeof t.title !== "string" ||
    typeof t.context !== "string"
  ) die("Invalid adapter ticket.");
  return { id: t.id, key: t.key, title: t.title, context: t.context };
}
type Action =
  | { action: "edit"; edits: unknown[] }
  | { action: "repair"; title: string; description: string }
  | { action: "inspect"; target: string }
  | { action: "finish"; reason: string };
export function parseAction(raw: string): Action {
  const v: unknown = JSON.parse(raw);
  if (!isRecord(v)) die("Action must be one JSON object");
  const keys = Object.keys(v).sort().join();
  const short = (x: unknown, max: number): x is string =>
    typeof x === "string" && x.trim() === x && x.length > 0 &&
    x.length <= max && !Array.from(x).some((ch) => ch.charCodeAt(0) < 32);
  if (
    v.action === "edit" && keys === "action,edits" && Array.isArray(v.edits)
  ) return { action: "edit", edits: v.edits };
  if (
    v.action === "repair" && keys === "action,description,title" &&
    short(v.title, 100) && short(v.description, 480)
  ) return { action: "repair", title: v.title, description: v.description };
  if (
    v.action === "inspect" && keys === "action,target" && short(v.target, 64)
  ) return { action: "inspect", target: v.target };
  if (
    v.action === "finish" && keys === "action,reason" && short(v.reason, 240)
  ) return { action: "finish", reason: v.reason };
  die("Invalid action or extraneous fields");
}
function validateSelf(c: Config) {
  validateConfig(c);
  const sp = c.selfPlan;
  if (
    !sp || !safeInteger(sp.maxActions, 1, 8) ||
    !safeInteger(sp.maxRepairs, 0, 2) ||
    (!c.model.fixture && c.limits.wallMs !== 240000) ||
    c.limits.maxTickets !== 1 || !c.tickets[sp.rootKey] ||
    Object.keys(c.tickets).length !== 1
  ) {
    die(
      "V3 requires single frozen root, <=8 actions, <=2 repair records, real 240000ms budget.",
    );
  }
  const p = c.tickets[sp.rootKey];
  if (
    !p.staticOnly || p.closeTicket !== false ||
    p.editMode !== "replace-exact" || p.contextMode !== "compact"
  ) die("V3 allows only exact compact static microstep; no closure.");
  if (
    (sp.inspectItems ?? []).length > 4 ||
    (sp.gateFailureHint?.length ?? 0) > 400
  ) die("Inspection or gate hint exceeds limit.");
  for (const i of sp.inspectItems ?? []) {
    if (
      !/^[A-Za-z0-9_-]{1,64}$/.test(i.id) || i.mode !== "type-exports" ||
      !Array.isArray(i.files) || !i.files.length || i.files.length > 5 ||
      !i.files.every(validPath) || !safeInteger(i.maxBytes ?? 1200, 1, 3000)
    ) die("Invalid inspection item.");
  }
  if (
    new Set((sp.inspectItems ?? []).map((i) => i.id)).size !==
      (sp.inspectItems ?? []).length
  ) die("Duplicate inspection IDs.");
}
async function inspect(repo: string, item: InspectItem) {
  const result: Record<string, string[]> = {};
  for (const p of item.files) {
    await noSymlink(repo, p);
    if ((await git(repo, ["ls-files", "--", p])).trim() !== p) {
      die("Inspect path is not tracked");
    }
    const st = await Deno.lstat(`${repo}/${p}`);
    if (!st.isFile || st.size > 131072) die("Inspect file too large");
    result[p] = (await Deno.readTextFile(`${repo}/${p}`)).split(/\r?\n/).filter(
      (line) => /^\s*export\s+(?:type\b|interface\b|declare\b)/.test(line),
    ).slice(0, 30);
  }
  const text = JSON.stringify(result);
  if (ENC.encode(text).length > (item.maxBytes ?? 1200)) {
    die("Inspect result exceeded byte limit; no truncation");
  }
  return text;
}
async function repairCommit(
  candidate: string,
  root: Ticket,
  action: Extract<Action, { action: "repair" }>,
  reply: unknown,
  base: string,
  out: string,
  actionNo: number,
) {
  if (!isRecord(reply) || reply.ok !== true || !isRecord(reply.ticket)) {
    die("Invalid native create response");
  }
  const t = reply.ticket;
  if (
    typeof t.id !== "string" || !/^[A-Za-z0-9_-]+$/.test(t.id) ||
    typeof t.key !== "string" || !/^[A-Z][A-Z0-9_-]*-[0-9]+$/.test(t.key) ||
    t.title !== action.title
  ) die("Native created ticket mismatch");
  if (
    (await git(candidate, ["rev-parse", "HEAD"])).trim() !== base ||
    list(await git(candidate, ["diff", "--cached", "--name-only", "-z"])).length
  ) die("Native create may not stage or commit");
  const paths = await changes(candidate),
    p = paths.find((x) =>
      x.startsWith(".plan/tickets/") && x.endsWith(`/${t.id}.json`)
    );
  if (
    !p || paths.some((x) => x !== p && x !== "PLAN-INDEX.json") ||
    (await git(candidate, ["ls-files", "--", p])).trim()
  ) die("Native repair touched existing normative or unrelated files");
  await noSymlink(candidate, p);
  const record = await load<Record<string, unknown>>(`${candidate}/${p}`);
  if (
    record.id !== t.id || record.title !== action.title ||
    record.description !== action.description || record.parentId !== root.id ||
    record.kind !== "task" || record.status !== "todo" || record.outcome ||
    record.completedAt || record.assignee ||
    !Array.isArray(record.acceptance ?? []) ||
    (Array.isArray(record.acceptance) &&
      record.acceptance.some((v) => !isRecord(v) || v.met !== false))
  ) die("Native repair record unverified or contains execution evidence");
  if (
    (await git(candidate, ["ls-files", "--", "PLAN-INDEX.json"])).trim() ===
      "PLAN-INDEX.json"
  ) {
    const original = JSON.parse(
      await git(candidate, ["show", `${base}:PLAN-INDEX.json`]),
    );
    if (
      original.schemaVersion !== 1 || !Array.isArray(original.paths) ||
      original.paths.includes(p)
    ) die("Unexpected frozen manifest");
    await Deno.writeTextFile(
      `${candidate}/PLAN-INDEX.json`,
      pretty({ ...original, paths: [...original.paths, p].sort() }),
    );
  }
  await git(candidate, [
    "add",
    "--",
    p,
    ...((await exists(`${candidate}/PLAN-INDEX.json`))
      ? ["PLAN-INDEX.json"]
      : []),
  ]);
  await git(candidate, ["diff", "--cached", "--check"]);
  const staged = list(
    await git(candidate, ["diff", "--cached", "--name-only", "-z"]),
  );
  if (staged.some((x) => x !== p && x !== "PLAN-INDEX.json")) {
    die("Unexpected staged plan change");
  }
  const patchPath = `repair-${actionNo}.patch`;
  await Deno.writeTextFile(
    `${out}/${patchPath}`,
    await git(candidate, ["diff", "--cached", "--binary", "--full-index"]),
    { createNew: true },
  );
  await git(candidate, [
    "commit",
    "--quiet",
    "-m",
    `${t.key}: local repair proposal`,
  ]);
  const commit = (await git(candidate, ["rev-parse", "HEAD"])).trim();
  await clean(candidate);
  return {
    id: t.id,
    key: t.key,
    title: action.title,
    description: action.description,
    parentId: root.id,
    commit,
    patchPath,
  };
}
async function publishLocal(
  out: string,
  s: State,
  accepted: string,
  candidate: string,
  target: string,
) {
  await save(out, s);
  await clean(accepted);
  if ((await git(accepted, ["rev-parse", "HEAD"])).trim() !== s.acceptedHead) {
    die("Accepted checkout changed");
  }
  await git(accepted, [
    "fetch",
    "--quiet",
    "--no-tags",
    "--no-recurse-submodules",
    candidate,
    target,
  ]);
  await git(accepted, ["merge", "--ff-only", "--quiet", target]);
  await clean(accepted);
  s.acceptedHead = target;
}
async function finish(out: string, s: State, reason: string) {
  s.stop = reason;
  s.finishedAt = Date.now();
  const wallMs = s.finishedAt - s.startedAt;
  const timing = {
    ...s.timing,
    wallMs,
    scheduledWaitMs: 0,
    unattributedWallMs: Math.max(
      0,
      wallMs - s.timing.modelMs - s.timing.nativeToolMs - s.timing.reviewMs -
        s.timing.inspectMs,
    ),
  };
  await save(out, s);
  const summary = {
    reason,
    runnerVariant: "selfplan-v3.1-strict",
    acceptedCommonMicrosteps: s.accepted.length,
    openRepairs: s.repairs.map((r) => r.key),
    frozenRootStillOpen: s.root?.key ?? null,
    actions: s.actions,
    editAttempts: s.editAttempts,
    editFailures: s.editFailures,
    timing,
    fullMilestonesAccepted: 0,
  };
  await atomic(`${out}/summary.json`, summary);
  await log(out, { type: "stopped", ...summary });
  console.log(JSON.stringify({ ...summary, out }));
}
async function staticGate(
  candidate: string,
  out: string,
  seed: string,
  policy: TicketPolicy,
  timeout: () => number,
  phase: "pre-commit" | "post-commit",
  fixture: boolean,
) {
  const injected: string[] = [];
  try {
    for (const g of policy.gateFiles ?? []) {
      const real = await Deno.realPath(g.source);
      if (real.startsWith(seed + "/") || real.startsWith(out + "/")) {
        die("Gate source must be outside seed/output");
      }
      const content = await Deno.readTextFile(real);
      if (await sha256(content) !== g.sha256) {
        die("Trusted gate digest mismatch");
      }
      const path = `${candidate}/${g.path}`;
      if (await exists(path)) die("Trusted gate path collides");
      await Deno.mkdir(path.slice(0, path.lastIndexOf("/")), {
        recursive: true,
      });
      await Deno.writeTextFile(path, content, { createNew: true });
      injected.push(g.path);
    }
    return (await checkCandidate(
      candidate,
      out,
      policy,
      timeout,
      fixture ? phase : undefined,
    )).map((check) => ({ ...check, phase }));
  } finally {
    for (const p of injected) await Deno.remove(`${candidate}/${p}`);
  }
}
function staticPassed(checks: CheckEvidence[]) {
  return checks.length === 1 && checks[0].kind === "static-test" &&
    checks[0].ok;
}
async function main(args: string[]) {
  if (args.length !== 2) {
    die("Usage: runner.ts CONFIG.json NEW_OUTPUT_DIR (same args to resume)");
  }
  const raw = await Deno.readTextFile(await Deno.realPath(args[0])),
    c = JSON.parse(raw) as Config;
  validateSelf(c);
  gitExecutable = c.gitExecutable ?? "/usr/bin/git";
  const configHash = await sha256(raw), seed = await Deno.realPath(c.seed);
  const outArg = args[1].replace(/\/+$/, ""),
    slash = outArg.lastIndexOf("/"),
    parent = await Deno.realPath(
      slash < 0 ? "." : outArg.slice(0, slash) || "/",
    ),
    name = outArg.slice(slash + 1);
  if (!name || name === "." || name === "..") {
    die("Dedicated output directory required");
  }
  let out = `${parent}/${name}`;
  if (await exists(out)) out = await Deno.realPath(out);
  if (out === seed || out.startsWith(seed + "/")) {
    die("Output must be outside seed");
  }
  const accepted = `${out}/accepted`, policy = c.tickets[c.selfPlan.rootKey];
  let s: State;
  if (!await exists(out)) {
    const setup = Date.now();
    await clean(seed);
    const sourceCommit = (await git(seed, ["rev-parse", "HEAD"])).trim(),
      sourceTree = (await git(seed, ["rev-parse", "HEAD^{tree}"])).trim();
    if (sourceTree !== c.expectedTree) die("Frozen seed mismatch");
    await Deno.mkdir(out);
    await Deno.mkdir(`${out}/adapter-home`);
    await Deno.mkdir(`${out}/deno-cache`);
    await cloneLocal(seed, accepted, sourceCommit);
    const now = Date.now();
    s = {
      schemaVersion: 3,
      configHash,
      sourceCommit,
      sourceTree,
      acceptedHead: sourceCommit,
      startedAt: now,
      lastClock: now,
      lastSavedAt: now,
      root: null,
      actions: 0,
      editAttempts: 0,
      editFailures: 0,
      lastRepairFailure: 0,
      repairs: [],
      observations: {},
      feedback: "",
      accepted: [],
      pending: null,
      stop: null,
      finishedAt: null,
      timing: {
        modelMs: 0,
        nativeToolMs: 0,
        reviewMs: 0,
        inspectMs: 0,
        resumeGapMs: 0,
      },
    };
    await save(out, s);
    await log(out, {
      type: "started",
      runnerVariant: "selfplan-v3.1-strict",
      sourceCommit,
      sourceTree,
      configHash,
      model: c.model.name,
      fixture: c.model.fixture === true,
      limits: c.limits,
      selfPlan: c.selfPlan,
      setupWallMs: Date.now() - setup,
    });
  } else {
    s = await load<State>(`${out}/state.json`);
    if (
      s.schemaVersion !== 3 || s.configHash !== configHash ||
      s.sourceTree !== c.expectedTree
    ) die("Run config/base mismatch");
    if (s.stop) {
      console.log(
        JSON.stringify({ reason: s.stop, accepted: s.accepted.length, out }),
      );
      return;
    }
    s.timing.resumeGapMs += Math.max(0, Date.now() - s.lastSavedAt);
  }
  await clean(accepted);
  const actual = (await git(accepted, ["rev-parse", "HEAD"])).trim();
  if (s.pending) {
    const p = s.pending,
      commit = p.publish?.kind === "repair"
        ? p.publish.value.commit
        : p.publish?.value.codeCommit;
    if (p.publish && actual === commit) {
      if (p.publish.kind === "repair") {
        s.repairs.push(p.publish.value);
        s.lastRepairFailure = s.editFailures;
      } else s.accepted.push(p.publish.value);
      s.acceptedHead = actual;
      await log(out, { type: "recovered-published", ...p.publish });
    } else if (actual === s.acceptedHead) {
      await log(out, {
        type: "interrupted",
        action: p.action,
        candidate: p.candidate,
      });
      s.feedback =
        "Previous action was interrupted; no unverified outcome accepted.";
    } else die("Interrupted transaction HEAD mismatch");
    s.pending = null;
    await save(out, s);
  }
  if (actual !== s.acceptedHead) die("Accepted HEAD changed");
  if (s.accepted.length) {
    await finish(
      out,
      s,
      "Accepted common static microstep; frozen root remains open",
    );
    return;
  }
  while (
    remaining(s, c) > 0 && s.actions < c.selfPlan.maxActions &&
    s.editAttempts < c.limits.attemptsPerTicket
  ) {
    const n = await getTicket(
      c,
      out,
      accepted,
      "next",
      cap(s, c, c.limits.adapterMs),
      [],
    );
    s.timing.nativeToolMs += n.wallMs;
    await clean(accepted);
    if (
      (await git(accepted, ["rev-parse", "HEAD"])).trim() !== s.acceptedHead
    ) die("Adapter next modified HEAD");
    const selected = asTicket(n.value);
    await log(out, {
      type: "retrieve",
      ticket: selected?.key ?? null,
      wallMs: n.wallMs,
      nativeStderr: n.nativeStderr,
    });
    if (!selected) {
      await finish(out, s, "No ready native ticket; frozen root remains open");
      return;
    }
    if (!s.root) {
      if (selected.key !== c.selfPlan.rootKey) {
        await finish(out, s, "Expected frozen root not ready");
        return;
      }
      s.root = selected;
    } else if (
      selected.id !== s.root.id &&
      !s.repairs.some((r) => r.id === selected.id && r.key === selected.key)
    ) {
      await finish(
        out,
        s,
        `Unrelated native ready ticket ${selected.key}; stop at common gate`,
      );
      return;
    }
    const files: Record<string, string | null> = {};
    for (const f of policy.files) {
      await noSymlink(accepted, f.path);
      const path = `${accepted}/${f.path}`, st = await Deno.lstat(path);
      if (!st.isFile || st.size > c.limits.maxFileBytes) {
        die("Invalid exact source file");
      }
      files[f.path] = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })
        .decode(await Deno.readFile(path));
    }
    const no = ++s.actions, candidate = `${out}/candidate-action-${no}`;
    s.pending = { action: no, candidate };
    await save(out, s);
    let modelWallMs = 0, action: Action, responseReceived = false;
    let rejectedShape: ReturnType<typeof actionShape> | null = null;
    const modelStart = performance.now();
    try {
      const response = await ask(
        c,
        s,
        selected,
        files,
        cap(s, c, c.limits.modelMs),
      );
      modelWallMs = response.wallMs;
      s.timing.modelMs += modelWallMs;
      const { raw: payload, ...metrics } = response;
      responseReceived = true;
      rejectedShape = actionShape(payload);
      await log(out, {
        type: "model",
        actionNo: no,
        ticket: selected.key,
        ok: true,
        fixture: c.model.fixture === true,
        ...metrics,
      });
      action = parseAction(payload);
    } catch (e) {
      if (!responseReceived) {
        modelWallMs = Math.round(performance.now() - modelStart);
        s.timing.modelMs += modelWallMs;
        await log(out, {
          type: "model",
          actionNo: no,
          ok: false,
          wallMs: modelWallMs,
          promptTokens: null,
          evalTokens: null,
          reason: e instanceof SyntaxError
            ? "Invalid model response JSON"
            : String(e).slice(0, 300),
        });
      }
      s.feedback = responseReceived
        ? "Invalid JSON action shape. Return one exact action object with no unused/extra fields; follow actionShapes."
        : "Model call failed: " +
          (e instanceof SyntaxError
            ? "Invalid response JSON"
            : String(e).slice(0, 300));
      s.pending = null;
      await save(out, s);
      await log(out, {
        type: "rejected-action",
        actionNo: no,
        reason: s.feedback,
        ...(rejectedShape ? { actionShape: rejectedShape } : {}),
      });
      continue;
    }
    if (remaining(s, c) <= 0) {
      s.pending = null;
      await finish(out, s, "Wall budget exhausted before action");
      return;
    }
    if (action.action === "finish") {
      s.pending = null;
      await finish(
        out,
        s,
        `Model stopped: ${action.reason}; frozen root remains open`,
      );
      return;
    }
    if (action.action === "inspect") {
      const start = performance.now();
      try {
        const item = (c.selfPlan.inspectItems ?? []).find((i) =>
          i.id === action.target
        );
        if (!item || Object.hasOwn(s.observations, item.id)) {
          die("Unknown or already inspected item");
        }
        const observed = await inspect(accepted, item);
        s.observations[item.id] = observed;
        await log(out, {
          type: "inspect",
          actionNo: no,
          target: item.id,
          bytes: ENC.encode(observed).length,
          observed,
        });
      } catch (e) {
        s.feedback = String(e).slice(0, 300);
        await log(out, {
          type: "rejected-action",
          actionNo: no,
          reason: s.feedback,
        });
      } finally {
        s.timing.inspectMs += Math.round(performance.now() - start);
        s.pending = null;
        await save(out, s);
      }
      continue;
    }
    const reviewStart = performance.now();
    let createWall = 0, actualGateFailure = false;
    try {
      if (action.action === "repair") {
        const norm = (x: string) => x.toLowerCase().replace(/\s+/g, " ");
        if (
          s.editFailures <= s.lastRepairFailure ||
          s.repairs.length >= c.selfPlan.maxRepairs || s.repairs.some((r) =>
            norm(r.title) === norm(action.title) ||
            norm(r.description) === norm(action.description)
          )
        ) {
          die(
            "Repair requires a fresh actual edit rejection, unique wording and available budget",
          );
        }
        await cloneLocal(accepted, candidate, s.acceptedHead);
        const proposalPath = `${out}/repair-proposal-${no}.json`;
        await atomic(proposalPath, {
          title: action.title,
          description: action.description,
        });
        const r = await getTicket(
          c,
          out,
          candidate,
          "create",
          cap(s, c, c.limits.adapterMs),
          [s.root.id, proposalPath],
        );
        createWall = r.wallMs;
        s.timing.nativeToolMs += createWall;
        await log(out, {
          type: "native-create",
          actionNo: no,
          wallMs: r.wallMs,
          nativeStderr: r.nativeStderr,
        });
        const repair = await repairCommit(
          candidate,
          s.root,
          action,
          r.value,
          s.acceptedHead,
          out,
          no,
        );
        if (remaining(s, c) <= 0) {
          die("Budget ended before local repair publication");
        }
        s.pending.publish = { kind: "repair", value: repair };
        await publishLocal(out, s, accepted, candidate, repair.commit);
        s.repairs.push(repair);
        s.lastRepairFailure = s.editFailures;
        s.pending = null;
        await log(out, { type: "repair-created", actionNo: no, ...repair });
      } else {
        s.editAttempts++;
        await save(out, s);
        await cloneLocal(accepted, candidate, s.acceptedHead);
        const replacements = exactProposal(
          JSON.stringify({ edits: action.edits }),
          policy,
          files,
          c.limits.maxFileBytes,
        );
        for (const r of replacements) {
          await Deno.writeTextFile(`${candidate}/${r.path}`, r.content);
        }
        const changed = await changes(candidate);
        if (
          changed.length !== replacements.length ||
          changed.some((x) => !replacements.some((r) => r.path === x))
        ) die("Unexpected code scope or no useful change");
        const checks = await staticGate(
          candidate,
          out,
          seed,
          policy,
          () => cap(s, c, c.limits.checkMs),
          "pre-commit",
          c.model.fixture === true,
        );
        await log(out, {
          type: "checks",
          phase: "pre-commit",
          actionNo: no,
          ticket: s.root.key,
          checks,
        });
        if (!staticPassed(checks)) {
          actualGateFailure = true;
          die("Independent pre-commit static gate rejected candidate");
        }
        if ((await changes(candidate)).join("\0") !== changed.join("\0")) {
          die("Candidate scope changed during gate");
        }
        await git(candidate, ["add", "--", ...changed]);
        await git(candidate, ["diff", "--cached", "--check"]);
        const patchPath = `code-${no}.patch`;
        await Deno.writeTextFile(
          `${out}/${patchPath}`,
          await git(candidate, [
            "diff",
            "--cached",
            "--binary",
            "--full-index",
          ]),
          { createNew: true },
        );
        await git(candidate, [
          "commit",
          "--quiet",
          "-m",
          `${s.root.key}: independent static microstep`,
        ]);
        const codeCommit = (await git(candidate, ["rev-parse", "HEAD"])).trim();
        await clean(candidate);
        const committedTree =
          (await git(candidate, ["rev-parse", "HEAD^{tree}"])).trim();
        const committedPaths = list(
          await git(candidate, [
            "diff",
            "--name-only",
            "--no-renames",
            "-z",
            s.acceptedHead,
            codeCommit,
            "--",
          ]),
        ).sort();
        if (
          committedPaths.join("\0") !== changed.join("\0") ||
          (await git(candidate, ["rev-parse", "HEAD^"])).trim() !==
            s.acceptedHead
        ) die("Unexpected committed code tree scope or parent");
        for (const r of replacements) {
          if (
            (await sha256(
              new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
                await Deno.readFile(`${candidate}/${r.path}`),
              ),
            )) !== (await sha256(r.content))
          ) die("Committed source bytes mismatch");
        }
        if (remaining(s, c) <= 0) die("Budget ended before post-commit gate");
        const post = await staticGate(
          candidate,
          out,
          seed,
          policy,
          () => cap(s, c, c.limits.checkMs),
          "post-commit",
          c.model.fixture === true,
        );
        await log(out, {
          type: "checks",
          phase: "post-commit",
          actionNo: no,
          ticket: s.root.key,
          codeCommit,
          committedTree,
          checks: post,
        });
        if (!staticPassed(post)) {
          actualGateFailure = true;
          die(
            "Independent post-commit static gate rejected; local accepted ref untouched",
          );
        }
        await clean(candidate);
        if (
          (await git(candidate, ["rev-parse", "HEAD"])).trim() !== codeCommit ||
          (await git(candidate, ["rev-parse", "HEAD^{tree}"])).trim() !==
            committedTree
        ) die("Post-commit gate changed exact candidate tree");
        checks.push(...post);
        if (remaining(s, c) <= 0) die("Budget ended before local acceptance");
        const done: Accepted = {
          ticket: s.root.key,
          id: s.root.id,
          attempt: s.editAttempts,
          codeCommit,
          planCommit: codeCommit,
          checks,
          patchPath,
          planPatchPath: null,
          closed: false,
          modelWallMs,
        };
        s.pending.publish = { kind: "code", value: done };
        await publishLocal(out, s, accepted, candidate, codeCommit);
        s.accepted.push(done);
        s.pending = null;
        await log(out, {
          type: "accepted-common-microstep",
          actionNo: no,
          ...done,
        });
      }
    } catch (e) {
      if (s.pending?.publish) throw e;
      const reason = e instanceof Error ? e.message : String(e);
      if (action.action === "edit") {
        s.editFailures++;
        s.feedback = actualGateFailure
          ? `Actual static gate rejected (see local checks). ${
            c.selfPlan.gateFailureHint ??
              "Review allowed source inspection and the bounded objective; no expected answer disclosed."
          }`
          : `Exact edit rejected: ${reason.slice(0, 300)}`;
      } else s.feedback = `Repair action rejected: ${reason.slice(0, 300)}`;
      await log(out, {
        type: "rejected-action",
        actionNo: no,
        action: action.action,
        reason,
        actualGateFailure,
        candidate,
      });
      s.pending = null;
    } finally {
      s.timing.reviewMs += Math.max(
        0,
        Math.round(performance.now() - reviewStart) - createWall,
      );
      await save(out, s);
    }
    if (s.accepted.length) {
      await finish(
        out,
        s,
        "Accepted common static microstep; frozen root remains open",
      );
      return;
    }
  }
  await finish(
    out,
    s,
    remaining(s, c) <= 0
      ? "Wall budget exhausted"
      : s.actions >= c.selfPlan.maxActions
      ? "Action limit reached"
      : "Edit retry limit reached",
  );
}
if (import.meta.main) {
  try {
    await main(Deno.args);
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    Deno.exitCode = 1;
  }
}
