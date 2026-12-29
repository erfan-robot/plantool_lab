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
interface Pending {
  ticket: string;
  id: string;
  attempt: number;
  candidate: string;
  startedAt: number;
  publish?: Accepted;
}
interface State {
  schemaVersion: 1;
  configHash: string;
  sourceCommit: string;
  sourceTree: string;
  acceptedHead: string;
  startedAt: number;
  lastClock: number;
  attempts: Record<string, number>;
  accepted: Accepted[];
  pending: Pending | null;
  stop: string | null;
  finishedAt: number | null;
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
async function ask(
  c: Config,
  ticket: Ticket,
  files: Record<string, string | null>,
  feedback: string,
  timeout: number,
) {
  const ticketPolicy = c.tickets[ticket.key];
  const editMode = ticketPolicy.editMode ?? "full-file",
    contextMode = ticketPolicy.contextMode ?? "full";
  const exact = editMode === "replace-exact";
  const ticketView = contextMode === "compact" ? compactTicket(ticket) : ticket;
  const targets = exact ? validateExactTargets(ticketPolicy) : undefined;
  if (targets) exactRanges(targets, files); // fail before paid-in-time model call if trusted target is stale
  const prompt = JSON.stringify({
    task: exact
      ? "Complete only the bounded micro-step in taskHint. Return JSON edits with path, old, new. Exactly one edit for every provided target, copying path and old exactly. Use the actual directory inventory; replace only the obsolete text. Do not output entire files or modify the rest of the ticket."
      : ticketPolicy.staticOnly
      ? "Implement only the bounded micro-step in taskHint. The ticket context describes a larger goal; do not implement or claim the rest. Return only full-text JSON replacements for allowed paths."
      : "Implement exactly this ticket. Code replacements only, no shell/tools, plan, test or config changes. Return one JSON object with replacements array of path/content full TypeScript files. Use allowed paths/imports. Pure TS lane; unsupported requirements must not be faked.",
    commonGates: c.commonGates,
    ticket: ticketView,
    policy: {
      files: exact ? undefined : ticketPolicy.files,
      taskHint: ticketPolicy.taskHint ?? "",
      staticOnly: ticketPolicy.staticOnly === true,
    },
    ...(exact ? { targets } : { files }),
    previousFailure: feedback,
  });
  const format = exact
    ? {
      type: "object",
      additionalProperties: false,
      required: ["edits"],
      properties: {
        edits: {
          type: "array",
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
      },
    }
    : {
      type: "object",
      additionalProperties: false,
      required: ["replacements"],
      properties: {
        replacements: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["path", "content"],
            properties: {
              path: { type: "string" },
              content: { type: "string" },
            },
          },
        },
      },
    };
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
      editMode,
      contextMode,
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
async function planClosure(
  repo: string,
  ticket: Ticket,
  codeCommit: string,
): Promise<void> {
  if ((await git(repo, ["rev-parse", "HEAD"])).trim() !== codeCommit) {
    die("Adapter must not commit or change HEAD.");
  }
  const changed = await changes(repo);
  const tpath = changed.find((p) =>
    p.startsWith(".plan/tickets/") && p.endsWith(`/${ticket.id}.json`)
  );
  if (!tpath) die("Adapter did not change selected ticket record.");
  for (const p of changed) {
    if (p === tpath || p === "PLAN-INDEX.json") continue;
    if (!/^\.plan\/comments\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.json$/.test(p)) {
      die(`Adapter touched forbidden path ${p}`);
    }
    if ((await git(repo, ["ls-files", "--", p])).trim()) {
      die("Existing plan comment modified.");
    }
    await noSymlink(repo, p);
    const comment = await load<{ ticketId: string }>(`${repo}/${p}`);
    if (comment.ticketId !== ticket.id) {
      die("Adapter comment is outside selected ticket.");
    }
  }
  await noSymlink(repo, tpath);
  const before = JSON.parse(
    await git(repo, ["show", `${codeCommit}:${tpath}`]),
  );
  const after = await load<Record<string, unknown>>(`${repo}/${tpath}`);
  unchangedNormative(before, after);
  if (
    (await git(repo, ["ls-files", "--", "PLAN-INDEX.json"])).trim() ===
      "PLAN-INDEX.json"
  ) {
    // Rebuild using tracked and newly created plan records, never model content.
    const paths = [
      ...new Set([
        ...list(await git(repo, ["ls-files", "-z", "--", ".plan"])),
        ...list(
          await git(repo, [
            "ls-files",
            "--others",
            "--exclude-standard",
            "-z",
            "--",
            ".plan",
          ]),
        ),
      ]),
    ].sort();
    const index = await load<{ schemaVersion: number; paths: string[] }>(
      `${repo}/PLAN-INDEX.json`,
    );
    if (index.schemaVersion !== 1 || !Array.isArray(index.paths)) {
      die("Unsupported manifest");
    }
    await Deno.writeTextFile(
      `${repo}/PLAN-INDEX.json`,
      pretty({ ...index, paths }),
    );
  }
  await git(repo, [
    "add",
    "-A",
    "--",
    ".plan",
    ...((await exists(`${repo}/PLAN-INDEX.json`)) ? ["PLAN-INDEX.json"] : []),
  ]);
  await git(repo, ["diff", "--cached", "--check"]);
  const staged = list(
    await git(repo, ["diff", "--cached", "--name-only", "-z"]),
  );
  if (staged.some((p) => !p.startsWith(".plan/") && p !== "PLAN-INDEX.json")) {
    die("Non-plan staged change rejected.");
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
async function finish(out: string, s: State, reason: string) {
  s.stop = reason;
  s.finishedAt = Date.now();
  await save(out, s);
  await log(out, {
    type: "stopped",
    reason,
    accepted: s.accepted.length,
    attempts: s.attempts,
    wallMs: s.finishedAt - s.startedAt,
  });
  console.log(
    JSON.stringify({ reason, accepted: s.accepted.map((a) => a.ticket), out }),
  );
}
async function main(args: string[]) {
  if (args.length !== 2) {
    die(
      "Usage: runner.ts CONFIG.json NEW_OUTPUT_DIR (reuse same args to resume)",
    );
  }
  const configPath = await Deno.realPath(args[0]),
    raw = await Deno.readTextFile(configPath),
    c = JSON.parse(raw) as Config;
  validateConfig(c);
  gitExecutable = c.gitExecutable ?? "/usr/bin/git";
  const configHash = await sha256(raw), seed = await Deno.realPath(c.seed);
  const outArg = args[1].replace(/\/+$/, ""),
    slash = outArg.lastIndexOf("/"),
    parent = await Deno.realPath(
      slash < 0 ? "." : outArg.slice(0, slash) || "/",
    ),
    name = outArg.slice(slash + 1);
  if (!name || name === "." || name === "..") {
    die("Use a dedicated output directory.");
  }
  let out = `${parent}/${name}`;
  if (await exists(out)) out = await Deno.realPath(out);
  if (out === seed || out.startsWith(seed + "/")) {
    die("Output must be outside seed checkout.");
  }
  const accepted = `${out}/accepted`;
  let s: State;
  if (!await exists(out)) {
    const setupStarted = Date.now();
    await clean(seed);
    const sourceCommit = (await git(seed, ["rev-parse", "HEAD"])).trim(),
      sourceTree = (await git(seed, ["rev-parse", "HEAD^{tree}"])).trim();
    if (sourceTree !== c.expectedTree) {
      die("Seed tree does not match frozen experiment.");
    }
    await Deno.mkdir(out);
    await Deno.mkdir(`${out}/adapter-home`);
    await Deno.mkdir(`${out}/deno-cache`);
    await cloneLocal(seed, accepted, sourceCommit);
    s = {
      schemaVersion: 1,
      configHash,
      sourceCommit,
      sourceTree,
      acceptedHead: sourceCommit,
      startedAt: Date.now(),
      lastClock: Date.now(),
      attempts: {},
      accepted: [],
      pending: null,
      stop: null,
      finishedAt: null,
    };
    await save(out, s);
    await log(out, {
      type: "started",
      sourceCommit,
      sourceTree,
      configHash,
      model: c.model.name,
      fixture: c.model.fixture === true,
      limits: c.limits,
      runnerVariant: "compact-exact-v2",
      policies: Object.fromEntries(
        Object.entries(c.tickets).map((
          [k, p],
        ) => [k, {
          editMode: p.editMode ?? "full-file",
          contextMode: p.contextMode ?? "full",
        }]),
      ),
      setupWallMs: Date.now() - setupStarted,
    });
  } else {
    s = await load<State>(`${out}/state.json`);
    if (
      s.schemaVersion !== 1 || s.configHash !== configHash ||
      s.sourceTree !== c.expectedTree
    ) die("Run config/base changed; cannot reset existing run.");
  }
  if (s.stop) {
    console.log(
      JSON.stringify({
        reason: s.stop,
        accepted: s.accepted.map((a) => a.ticket),
        out,
      }),
    );
    return;
  }
  await clean(accepted);
  const actual = (await git(accepted, ["rev-parse", "HEAD"])).trim();
  if (s.pending) {
    const p = s.pending;
    if (p.publish && actual === p.publish.planCommit) {
      s.accepted.push(p.publish);
      s.acceptedHead = actual;
      await log(out, { type: "recovered-published", ...p.publish });
    } else if (actual === s.acceptedHead) {
      await log(out, {
        type: "interrupted",
        ticket: p.ticket,
        attempt: p.attempt,
        candidate: p.candidate,
      });
    } else {die(
        "Interrupted transaction HEAD mismatch; manual inspection required.",
      );}
    s.pending = null;
    await save(out, s);
  }
  if (actual !== s.acceptedHead) {
    die("Accepted checkout HEAD changed outside runner.");
  }
  let feedback = "";
  while (remaining(s, c) > 0 && s.accepted.length < c.limits.maxTickets) {
    const n = await getTicket(
      c,
      out,
      accepted,
      "next",
      cap(s, c, c.limits.adapterMs),
      [],
    );
    await clean(accepted);
    if (
      (await git(accepted, ["rev-parse", "HEAD"])).trim() !== s.acceptedHead
    ) die("Adapter next modified HEAD.");
    const ticket = asTicket(n.value);
    await log(out, {
      type: "retrieve",
      ticket: ticket?.key ?? null,
      wallMs: n.wallMs,
      nativeStderr: n.nativeStderr,
    });
    if (!ticket) {
      const reason = isRecord(n.value) && typeof n.value.reason === "string"
        ? n.value.reason
        : "no ready ticket; manual blockers may remain";
      await finish(out, s, reason);
      return;
    }
    if (s.accepted.some((a) => a.id === ticket.id)) {
      await finish(out, s, `Adapter returned already accepted ${ticket.key}`);
      return;
    }
    const policy = c.tickets[ticket.key];
    if (!policy) {
      await finish(
        out,
        s,
        `Blocked ${ticket.key}: no independent check/file policy`,
      );
      return;
    }
    const attempt = (s.attempts[ticket.key] ?? 0) + 1;
    if (attempt > c.limits.attemptsPerTicket) {
      await finish(out, s, `Blocked ${ticket.key}: retry limit`);
      return;
    }
    const candidate = `${out}/candidate-${ticket.key}-${attempt}`;
    s.attempts[ticket.key] = attempt;
    s.pending = {
      ticket: ticket.key,
      id: ticket.id,
      attempt,
      candidate,
      startedAt: Date.now(),
    };
    await save(out, s);
    const files: Record<string, string | null> = {};
    let modelWallMs = 0;
    try {
      await cloneLocal(accepted, candidate, s.acceptedHead);
      for (const f of policy.files) {
        await noSymlink(candidate, f.path, !!f.create);
        const path = `${candidate}/${f.path}`;
        if (!await exists(path)) {
          if (!f.create) die(`Missing editable file ${f.path}`);
          files[f.path] = null;
        } else {
          const st = await Deno.lstat(path);
          if (!st.isFile || st.size > c.limits.maxFileBytes) {
            die(`Oversized/non-file ${f.path}`);
          }
          files[f.path] = policy.editMode === "replace-exact"
            ? new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
              await Deno.readFile(path),
            )
            : await Deno.readTextFile(path);
        }
      }
      // Validate all independently frozen test paths exist and are not model editable.
      for (const p of [...policy.check, ...policy.tests]) {
        if (
          !policy.files.some((f) => f.path === p && f.create) &&
          !(policy.gateFiles ?? []).some((g) => g.path === p)
        ) await noSymlink(candidate, p);
      }
      const callStart = performance.now();
      let response: Awaited<ReturnType<typeof ask>>;
      try {
        response = await ask(
          c,
          ticket,
          files,
          feedback,
          cap(s, c, c.limits.modelMs),
        );
      } catch (e) {
        modelWallMs = Math.round(performance.now() - callStart);
        await log(out, {
          type: "model",
          ticket: ticket.key,
          attempt,
          ok: false,
          wallMs: modelWallMs,
          promptTokens: null,
          evalTokens: null,
          evalNs: null,
          reason: String(e),
        });
        throw e;
      }
      modelWallMs = response.wallMs;
      const { raw: proposalRaw, ...metrics } = response;
      await log(out, {
        type: "model",
        ticket: ticket.key,
        attempt,
        fixture: c.model.fixture === true,
        ok: true,
        ...metrics,
      });
      const replacements = policy.editMode === "replace-exact"
        ? exactProposal(proposalRaw, policy, files, c.limits.maxFileBytes)
        : proposal(proposalRaw, policy, c.limits.maxFileBytes);
      for (const r of replacements) {
        const f = policy.files.find((x) => x.path === r.path)!;
        if (!policy.staticOnly) pureSource(r.content, f.imports ?? []);
        for (const spec of f.imports ?? []) {
          let targetSpec = spec, importer = r.path;
          if (spec.startsWith("@")) {
            if (!policy.importMap) die("Alias requires tracked import map");
            await noSymlink(candidate, policy.importMap);
            const map = await load<
              {
                imports: Record<string, string>;
                scopes?: Record<string, Record<string, string>>;
              }
            >(`${candidate}/${policy.importMap}`);
            const mapped = [
              map.imports?.[spec],
              ...Object.values(map.scopes ?? {}).map((scope) => scope[spec]),
            ].filter((x): x is string => x !== undefined);
            if (
              !mapped.length ||
              mapped.some((x) => !/^\.{1,2}\/[A-Za-z0-9._/-]+\.ts$/.test(x))
            ) die("Alias lacks a safe local TS import-map mapping.");
            targetSpec = mapped[0];
            importer = policy.importMap;
            for (const mapping of mapped) {
              const p = decodeURIComponent(
                new URL(mapping, `file://${encodeURI(candidate)}/${importer}`)
                  .pathname,
              );
              if (!p.startsWith(candidate + "/")) {
                die("Alias outside candidate");
              }
              await noSymlink(candidate, p.slice(candidate.length + 1));
            }
          }
          const to = new URL(
            targetSpec,
            `file://${encodeURI(candidate)}/${importer}`,
          );
          const target = decodeURIComponent(to.pathname);
          if (!target.startsWith(candidate + "/")) {
            die("Approved import outside candidate");
          }
          await noSymlink(candidate, target.slice(candidate.length + 1));
        }
        const dest = `${candidate}/${r.path}`;
        await Deno.mkdir(dest.slice(0, dest.lastIndexOf("/")), {
          recursive: true,
        });
        await Deno.writeTextFile(dest, r.content);
      }
      const changed = await changes(candidate);
      if (
        !changed.length ||
        changed.some((x) => !replacements.some((r) => r.path === x))
      ) die("No useful code diff or unexpected candidate paths.");
      if (remaining(s, c) <= 0) die("Time budget exhausted before checks.");
      const injected: string[] = [];
      let checks: CheckEvidence[];
      try {
        for (const g of policy.gateFiles ?? []) {
          const real = await Deno.realPath(g.source);
          if (real.startsWith(seed + "/") || real.startsWith(out + "/")) {
            die("Gate source must be outside seed/output.");
          }
          const content = await Deno.readTextFile(real);
          if (await sha256(content) !== g.sha256) {
            die("Trusted gate digest mismatch.");
          }
          const path = `${candidate}/${g.path}`;
          if (await exists(path)) {
            die("Trusted gate path collides with repository.");
          }
          await Deno.mkdir(path.slice(0, path.lastIndexOf("/")), {
            recursive: true,
          });
          await Deno.writeTextFile(path, content, { createNew: true });
          injected.push(g.path);
        }
        checks = await checkCandidate(
          candidate,
          out,
          policy,
          () => cap(s, c, c.limits.checkMs),
        );
      } finally {
        for (const p of injected) await Deno.remove(`${candidate}/${p}`);
      }
      await log(out, { type: "checks", ticket: ticket.key, attempt, checks });
      if (
        checks.length !== (policy.staticOnly ? 1 : 2) ||
        checks.some((x) => !x.ok)
      ) {
        feedback = checks.map((x) =>
          `${x.kind}: ${x.stderr.slice(0, 1000)} ${x.stdout.slice(-1000)}`
        ).join("\n");
        die("Independent check/test rejected proposal.");
      }
      if ((await changes(candidate)).join("\0") !== changed.join("\0")) {
        die("Candidate changed during test; reject.");
      }
      await git(candidate, ["add", "--", ...changed]);
      await git(candidate, ["diff", "--cached", "--check"]);
      const patch = await git(candidate, [
        "diff",
        "--cached",
        "--binary",
        "--full-index",
      ]);
      const patchPath = `code-${ticket.key}-${attempt}.patch`;
      await Deno.writeTextFile(`${out}/${patchPath}`, patch, {
        createNew: true,
      });
      await git(candidate, [
        "commit",
        "--quiet",
        "-m",
        `${ticket.key}: independently tested candidate`,
      ]);
      const codeCommit = (await git(candidate, ["rev-parse", "HEAD"])).trim();
      await clean(candidate);
      const evidencePath = `${out}/evidence-${ticket.key}-${attempt}.json`;
      await atomic(evidencePath, {
        ticket: ticket.key,
        id: ticket.id,
        codeCommit,
        checks,
        fixture: c.model.fixture === true,
      });
      let planCommit = codeCommit, planPatchPath: string | null = null;
      if (policy.closeTicket === true) {
        const closure = await getTicket(
          c,
          out,
          candidate,
          "accept",
          cap(s, c, c.limits.adapterMs),
          [ticket.id, evidencePath],
        );
        await log(out, {
          type: "closure",
          ticket: ticket.key,
          attempt,
          wallMs: closure.wallMs,
          nativeStderr: closure.nativeStderr,
        });
        if (!isRecord(closure.value) || closure.value.ok !== true) {
          die("Adapter closure failed.");
        }
        await planClosure(candidate, ticket, codeCommit);
        planPatchPath = `plan-${ticket.key}-${attempt}.patch`;
        await Deno.writeTextFile(
          `${out}/${planPatchPath}`,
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
          `${ticket.key}: native acceptance evidence`,
        ]);
        planCommit = (await git(candidate, ["rev-parse", "HEAD"])).trim();
        await clean(candidate);
      }
      if (remaining(s, c) <= 0) {
        die("Budget exhausted before publishing local candidate.");
      }
      const done: Accepted = {
        ticket: ticket.key,
        id: ticket.id,
        attempt,
        codeCommit,
        planCommit,
        checks,
        patchPath,
        planPatchPath,
        closed: policy.closeTicket === true,
        modelWallMs,
      };
      s.pending.publish = done;
      await save(out, s);
      await clean(accepted);
      if (
        (await git(accepted, ["rev-parse", "HEAD"])).trim() !== s.acceptedHead
      ) die("Accepted checkout changed.");
      await git(accepted, [
        "fetch",
        "--quiet",
        "--no-tags",
        "--no-recurse-submodules",
        candidate,
        planCommit,
      ]);
      await git(accepted, ["merge", "--ff-only", "--quiet", planCommit]);
      await clean(accepted);
      s.accepted.push(done);
      s.acceptedHead = planCommit;
      s.pending = null;
      await save(out, s);
      await log(out, { type: "accepted", ...done });
      feedback = "";
      if (!done.closed) {
        await finish(
          out,
          s,
          `Accepted micro-step ${ticket.key}; full ticket remains open`,
        );
        return;
      }
    } catch (e) {
      if (s.pending?.publish) throw e; // preserve journal for safe recovery if publication was attempted.
      const reason = e instanceof Error ? e.message : String(e);
      await log(out, {
        type: "rejected",
        ticket: ticket.key,
        attempt,
        reason,
        modelWallMs,
        candidate,
      });
      s.pending = null;
      await save(out, s);
      if (!feedback) feedback = reason.slice(0, 2000);
      if (attempt >= c.limits.attemptsPerTicket) {
        await finish(out, s, `Blocked ${ticket.key}: ${reason}`);
        return;
      }
    }
  }
  await finish(
    out,
    s,
    remaining(s, c) <= 0 ? "Wall budget exhausted" : "Ticket limit reached",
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
