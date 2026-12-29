import {
  compactTicket,
  editablePath,
  exactProposal,
  loopback,
  proposal,
  pureSource,
  unchangedNormative,
} from "./runner.ts";
function assert(x: unknown, m = "assertion failed"): asserts x {
  if (!x) throw Error(m);
}
function throws(f: () => unknown) {
  let caught = false;
  try {
    f();
  } catch {
    caught = true;
  }
  assert(caught);
}
const text = (x: unknown) => JSON.stringify(x, null, 2) + "\n";
const td = new TextDecoder();
const sha = async (s: string) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
Deno.test("proposal guards exact paths, no extra shell fields, duplicates, unsafe imports", () => {
  const p = {
    files: [{ path: "src/math.ts", imports: [] }],
    check: ["src/math.ts"],
    tests: ["tests/math.test.ts"],
    expectedTests: 1,
  };
  assert(editablePath("src/math.ts"));
  for (
    const q of [
      "../escape.ts",
      ".plan/x.ts",
      "tests/x.test.ts",
      "tools/x.ts",
      "factory-gate/x.ts",
      "src/x.d.ts",
    ]
  ) assert(!editablePath(q));
  assert(
    proposal(
      '{"replacements":[{"path":"src/math.ts","content":"export const n = 1;"}]}',
      p,
      100,
    ).length === 1,
  );
  for (
    const q of [
      '{"replacements":[{"path":"tests/math.test.ts","content":"x"}]}',
      '{"replacements":[],"command":"rm"}',
      '{"replacements":[{"path":"src/math.ts","content":"x"},{"path":"src/math.ts","content":"y"}]}',
    ]
  ) throws(() => proposal(q, p, 100));
  pureSource("export function add(a:number,b:number){return a+b;}", []);
  throws(() =>
    pureSource('import x from "../../secret.ts";\nexport const n=1;', [])
  );
  throws(() =>
    pureSource('export function f(){return Deno.readTextFile("x");}', [])
  );
  assert(loopback("http://127.0.0.1:11434/api/generate"));
  throws(() => loopback("https://example.com/api/generate"));
});
Deno.test("exact edits preserve all other bytes, reject no-op, duplicate, stale and unauthorized targets", () => {
  const p = {
    files: [{ path: "src/a.ts" }, { path: "src/b.d.ts" }],
    check: [],
    tests: ["factory-gate/static.test.ts"],
    expectedTests: 1,
    staticOnly: true,
    editMode: "replace-exact" as const,
    editTargets: [{ path: "src/a.ts", old: "./../api/a.ts" }, {
      path: "src/b.d.ts",
      old: "./../api/b.d.ts",
    }],
  };
  const files = {
    "src/a.ts": "\ufeffexport type {A} from './..\/api/a.ts';\r\n// keep\r\n",
    "src/b.d.ts": "export type {B} from './..\/api/b.d.ts';\n",
  };
  const a = { path: "src/a.ts", old: "./../api/a.ts", new: "../api/a.d.ts" },
    b = { path: "src/b.d.ts", old: "./../api/b.d.ts", new: "../api/b.ts" };
  const run = (edits: unknown, source = files) =>
    exactProposal(JSON.stringify({ edits }), p, source, 1000);
  const result = run([b, a]);
  assert(
    result[0].content ===
      "\ufeffexport type {A} from '../api/a.d.ts';\r\n// keep\r\n",
  );
  assert(result[1].content === "export type {B} from '../api/b.ts';\n");
  throws(() => run([a, a]));
  throws(() => run([{ ...a, new: a.old }, b]));
  throws(() => run([{ ...a, old: "api/a.ts" }, b]));
  throws(() => run([{ ...a, path: "src/other.ts" }, b]));
  throws(() => run([a]));
  throws(() =>
    run([a, b], { ...files, "src/a.ts": files["src/a.ts"] + a.old })
  );
  throws(() => run([a, b], { ...files, "src/a.ts": "not found" }));
  throws(() => run([{ ...a, new: "x\nextra" }, b]));
  const overlap = {
    ...p,
    editTargets: [{ path: "src/a.ts", old: "abc" }, {
      path: "src/a.ts",
      old: "bc",
    }, { path: "src/b.d.ts", old: "old" }],
  };
  throws(() =>
    exactProposal(
      JSON.stringify({
        edits: [{ path: "src/a.ts", old: "abc", new: "1" }, {
          path: "src/a.ts",
          old: "bc",
          new: "2",
        }, { path: "src/b.d.ts", old: "old", new: "3" }],
      }),
      overlap,
      { "src/a.ts": "abc", "src/b.d.ts": "old" },
      100,
    )
  );
});
Deno.test("compact context keeps key title description only and fails closed on mismatch", () => {
  const t = {
    id: "A",
    key: "FIX-1",
    title: "Fixture",
    context: JSON.stringify({
      ticketRecord: {
        key: "FIX-1",
        title: "Fixture",
        description: "Test description",
        acceptance: ["hidden"],
      },
      ancestors: ["irrelevant"],
    }),
  };
  assert(
    JSON.stringify(compactTicket(t)) ===
      JSON.stringify({
        key: "FIX-1",
        title: "Fixture",
        description: "Test description",
      }),
  );
  throws(() => compactTicket({ ...t, key: "FIX-2" }));
});
Deno.test("normative plan content cannot be changed by synthetic closure", () => {
  const before = {
    id: "A",
    title: "Independent",
    status: "todo",
    acceptance: [{ text: "A", met: false }],
  };
  unchangedNormative(before, {
    ...before,
    status: "done",
    acceptance: [{ text: "A", met: true }],
    outcome: "actual fixture evidence",
  });
  throws(() =>
    unchangedNormative(before, { ...before, status: "done", title: "Changed" })
  );
  throws(() =>
    unchangedNormative(before, {
      ...before,
      status: "done",
      acceptance: [{ text: "fake", met: true }],
    })
  );
});
async function cmd(exe: string, args: string[], cwd: string) {
  const r = await new Deno.Command(exe, {
    args,
    cwd,
    stdout: "piped",
    stderr: "piped",
  }).output();
  assert(
    r.success,
    `${exe} ${args.join(" ")}\n${td.decode(r.stdout)}\n${td.decode(r.stderr)}`,
  );
  return td.decode(r.stdout);
}
Deno.test("CLI dummy wrong→right, independent gate, local closure, then static-only microstep", async () => {
  const temp = await Deno.makeTempDir({ prefix: "factory-smoke-" });
  let server: Deno.HttpServer<Deno.NetAddr> | undefined;
  try {
    const seed = `${temp}/seed`,
      adapter = `${temp}/adapter.ts`,
      root = decodeURIComponent(new URL(".", import.meta.url).pathname);
    await Deno.mkdir(`${seed}/src`, { recursive: true });
    await Deno.mkdir(`${seed}/tests`);
    await Deno.mkdir(`${seed}/.plan/tickets/01`, { recursive: true });
    await Deno.writeTextFile(
      `${seed}/src/math.ts`,
      "export function add(a:number,b:number):number{return a-b;}\n",
    );
    await Deno.writeTextFile(
      `${seed}/src/api.d.ts`,
      "export type Old = string;\n",
    );
    await Deno.writeTextFile(
      `${seed}/tests/math.test.ts`,
      'import {add} from "../src/math.ts";\nDeno.test("trusted expected output",()=>{if(add(3,2)!==5||add(-1,4)!==3)throw new Error("wrong result");});\n',
    );
    await Deno.writeTextFile(
      `${seed}/.plan/tickets/01/ticket-1.json`,
      text({
        id: "ticket-1",
        title: "Fixture add",
        status: "todo",
        acceptance: [{ text: "Fixture expected output", met: false }],
      }),
    );
    await Deno.writeTextFile(
      `${seed}/PLAN-INDEX.json`,
      text({ schemaVersion: 1, paths: [".plan/tickets/01/ticket-1.json"] }),
    );
    await cmd("git", ["init", "-q"], seed);
    await cmd("git", ["add", "."], seed);
    await cmd("git", [
      "-c",
      "user.name=Smoke",
      "-c",
      "user.email=smoke@example.invalid",
      "commit",
      "-qm",
      "seed",
    ], seed);
    const tree = (await cmd("git", ["rev-parse", "HEAD^{tree}"], seed)).trim();
    await Deno.writeTextFile(
      adapter,
      `const [op,repo,id,evidence]=Deno.args; const p=repo+'/.plan/tickets/01/ticket-1.json'; const t=JSON.parse(await Deno.readTextFile(p)); if(op==='next')console.log(JSON.stringify({ticket:t.status==='todo'?{id:t.id,key:'FIX-1',title:t.title,context:JSON.stringify({ticketRecord:{key:'FIX-1',title:t.title,description:'Fixture only'},ancestors:['omit from compact prompt']})}:null,reason:'fixture exhausted'})); else {const ev=JSON.parse(await Deno.readTextFile(evidence));if(id!==t.id||ev.fixture!==true||ev.checks.length!==2||ev.checks.some(c=>!c.ok))Deno.exit(1);t.status='done';t.outcome={summary:'Independent synthetic fixture gate'};t.acceptance[0].met=true;await Deno.writeTextFile(p,JSON.stringify(t,null,2)+'\\n');console.log(JSON.stringify({ok:true}));}`,
    );
    let calls = 0, mode = "runtime";
    server = Deno.serve(
      { hostname: "127.0.0.1", port: 0, onListen: () => {} },
      async (req) => {
        const b = await req.json();
        assert(b.stream === false);
        calls++;
        if (mode === "compact") {
          const parsed = JSON.parse(b.prompt);
          assert(
            Object.keys(parsed.ticket).sort().join() ===
              "description,key,title",
          );
          assert(
            !("files" in parsed) && parsed.targets.length === 1 &&
              parsed.targets[0].old === "Old",
          );
          assert(b.format.required[0] === "edits");
          return Response.json({
            response: JSON.stringify({
              edits: [{ path: "src/api.d.ts", old: "Old", new: "New" }],
            }),
            done: true,
            done_reason: "stop",
          });
        }
        const r = mode === "runtime"
          ? {
            path: "src/math.ts",
            content: `export function add(a:number,b:number):number{return a${
              calls === 1 ? "*" : "+"
            }b;}\n`,
          }
          : { path: "src/api.d.ts", content: "export type New = string;\n" };
        return Response.json({
          response: JSON.stringify({ replacements: [r] }),
          done: true,
          done_reason: "stop",
        });
      },
    );
    const config = {
      schemaVersion: 1,
      seed,
      expectedTree: tree,
      adapter: {
        executable: Deno.execPath(),
        args: [
          "run",
          "--no-config",
          "--no-lock",
          "--no-npm",
          "--no-remote",
          "--allow-read",
          "--allow-write",
          adapter,
        ],
      },
      model: {
        endpoint: `http://127.0.0.1:${server.addr.port}/api/generate`,
        name: "dummy-fixture",
        fixture: true,
        context: 4096,
        maxTokens: 512,
        seed: 1,
      },
      limits: {
        wallMs: 60000,
        modelMs: 5000,
        checkMs: 20000,
        adapterMs: 5000,
        attemptsPerTicket: 2,
        maxTickets: 2,
        maxPromptBytes: 16000,
        maxResponseBytes: 64000,
        maxFileBytes: 16000,
      },
      commonGates: "Fixture only",
      tickets: {
        "FIX-1": {
          files: [{ path: "src/math.ts", imports: [] }],
          check: ["src/math.ts"],
          tests: ["tests/math.test.ts"],
          expectedTests: 1,
          closeTicket: true,
        },
      },
    };
    const configFile = `${temp}/config.json`, out = `${temp}/out`;
    await Deno.writeTextFile(configFile, text(config));
    const base = [
      "run",
      "--no-config",
      "--no-lock",
      "--no-npm",
      "--no-remote",
      "--allow-read",
      "--allow-write",
      "--allow-run=/usr/bin/git,deno",
      `--allow-net=127.0.0.1:${server.addr.port}`,
      `${root}runner.ts`,
    ];
    await cmd(Deno.execPath(), [...base, configFile, out], temp);
    let state = JSON.parse(await Deno.readTextFile(`${out}/state.json`));
    assert(
      state.accepted.length === 1 && state.accepted[0].attempt === 2 &&
        state.accepted[0].closed === true,
      JSON.stringify(state),
    );
    assert(calls === 2);
    assert(
      (await Deno.readTextFile(`${out}/accepted/src/math.ts`)).includes("a+b"),
    );
    assert((await Deno.readTextFile(`${seed}/src/math.ts`)).includes("a-b"));
    assert(
      JSON.parse(
        await Deno.readTextFile(
          `${out}/accepted/.plan/tickets/01/ticket-1.json`,
        ),
      ).status === "done",
    );
    assert(
      (await Deno.readTextFile(`${out}/metrics.jsonl`)).includes(
        '"type":"rejected"',
      ),
    );
    await cmd(Deno.execPath(), [...base, configFile, out], temp);
    assert(calls === 2, "Finished run must not reset budget");
    // Static-only protected gate reads candidate source text, never imports it.
    mode = "static";
    const gate = `${temp}/static.test.ts`,
      contents =
        'Deno.test("trusted static only", async()=>{const src=await Deno.readTextFile("src/api.d.ts");if(src!=="export type New = string;\\n")throw Error("expected static replacement");});\n';
    await Deno.writeTextFile(gate, contents);
    const staticConfig = {
      ...config,
      model: { ...config.model, fixture: true },
      tickets: {
        "FIX-1": {
          files: [{ path: "src/api.d.ts" }],
          check: [],
          tests: ["factory-gate/static.test.ts"],
          expectedTests: 1,
          read: ["src/api.d.ts"],
          gateFiles: [{
            path: "factory-gate/static.test.ts",
            source: gate,
            sha256: await sha(contents),
          }],
          staticOnly: true,
          closeTicket: false,
        },
      },
    };
    const staticFile = `${temp}/static.json`, staticOut = `${temp}/static-out`;
    await Deno.writeTextFile(staticFile, text(staticConfig));
    await cmd(Deno.execPath(), [...base, staticFile, staticOut], temp);
    state = JSON.parse(await Deno.readTextFile(`${staticOut}/state.json`));
    assert(
      state.accepted.length === 1 && state.accepted[0].closed === false &&
        state.accepted[0].checks[0].kind === "static-test",
      JSON.stringify(state),
    );
    assert(
      JSON.parse(
        await Deno.readTextFile(
          `${staticOut}/accepted/.plan/tickets/01/ticket-1.json`,
        ),
      ).status === "todo",
    );
    assert(state.accepted[0].planPatchPath === null);
    mode = "compact";
    const compactConfig = {
      ...staticConfig,
      tickets: {
        "FIX-1": {
          ...staticConfig.tickets["FIX-1"],
          editMode: "replace-exact",
          contextMode: "compact",
          editTargets: [{ path: "src/api.d.ts", old: "Old" }],
        },
      },
    };
    const compactFile = `${temp}/compact.json`,
      compactOut = `${temp}/compact-out`;
    await Deno.writeTextFile(compactFile, text(compactConfig));
    await cmd(Deno.execPath(), [...base, compactFile, compactOut], temp);
    state = JSON.parse(await Deno.readTextFile(`${compactOut}/state.json`));
    assert(
      state.accepted.length === 1 && !state.accepted[0].closed &&
        state.accepted[0].checks[0].kind === "static-test",
      JSON.stringify(state),
    );
    assert(
      (await Deno.readTextFile(`${compactOut}/accepted/src/api.d.ts`)) ===
        "export type New = string;\n",
    );
    assert(
      JSON.parse(
        await Deno.readTextFile(
          `${compactOut}/accepted/.plan/tickets/01/ticket-1.json`,
        ),
      ).status === "todo",
    );
    const metrics = (await Deno.readTextFile(`${compactOut}/metrics.jsonl`))
      .trim().split("\n").map((line) => JSON.parse(line));
    assert(
      metrics.some((e) =>
        e.type === "model" && e.editMode === "replace-exact" &&
        e.contextMode === "compact"
      ),
    );
    assert(metrics[0].runnerVariant === "compact-exact-v2");
  } finally {
    if (server) await server.shutdown();
    await Deno.remove(temp, { recursive: true });
  }
});
