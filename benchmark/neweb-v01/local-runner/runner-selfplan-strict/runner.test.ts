import {
  actionShape,
  compactTicket,
  exactProposal,
  parseAction,
  strictActionSchema,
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
Deno.test("strict V3 action schema cannot choose arbitrary parent, status, done or shell", () => {
  assert(
    parseAction(
      '{"action":"repair","title":"Repair import","description":"Investigate actual barrel"}',
    ).action === "repair",
  );
  assert(
    parseAction('{"action":"inspect","target":"api-barrels"}').action ===
      "inspect",
  );
  for (
    const r of [
      '{"action":"done"}',
      '{"action":"repair","title":"T","description":"D","parent":"other"}',
      '{"action":"edit","edits":[],"command":"git"}',
      '{"action":"inspect","target":"x","path":"/tmp"}',
      '{"action":"repair","title":"T\\nX","description":"D"}',
      '{"action":"finish","reason":""}',
    ]
  ) throws(() => parseAction(r));
});
Deno.test("strict state-dependent oneOf action variants and sanitized rejection shape", () => {
  const full = strictActionSchema(2, ["api-barrels"], true, true).oneOf;
  assert(full.length === 4);
  const expected: Record<string, string[]> = {
    edit: ["action", "edits"],
    repair: ["action", "title", "description"],
    inspect: ["action", "target"],
    finish: ["action", "reason"],
  };
  for (const v of full) {
    const type = (v.properties.action as { enum: string[] }).enum[0];
    assert(v.additionalProperties === false);
    assert(JSON.stringify(v.required) === JSON.stringify(expected[type]));
    assert(
      Object.keys(v.properties).sort().join() ===
        expected[type].slice().sort().join(),
    );
  }
  const edits =
    (full.find((v) =>
      (v.properties.action as { enum: string[] }).enum[0] === "edit"
    )!.properties as Record<string, unknown>).edits as {
      minItems: number;
      maxItems: number;
      items: { additionalProperties: boolean; required: string[] };
    };
  assert(
    edits.minItems === 2 && edits.maxItems === 2 &&
      edits.items.additionalProperties === false &&
      edits.items.required.join() === "path,old,new",
  );
  const eligible = strictActionSchema(1, [], false, false).oneOf;
  assert(
    eligible.length === 1 &&
      (eligible[0].properties.action as { enum: string[] }).enum[0] ===
        "finish",
  );
  const shape = actionShape(
    '{"action":"inspect","target":"private-value","title":"extra-private","unknown-secret-key":"value"}',
  );
  assert(
    shape.action === "inspect" && shape.keys.join() === "action,target,title" &&
      shape.keyCount === 4 && shape.unknownKeyCount === 1,
  );
  assert(
    !JSON.stringify(shape).includes("private") &&
      !JSON.stringify(shape).includes("secret"),
  );
  assert(actionShape("{broken").jsonKind === "invalid-json");
  assert(actionShape('{"action":"unexpected-secret"}').action === null);
});
Deno.test("exact edits and compact context preserve original guards", () => {
  const p = {
    files: [{ path: "src/api.d.ts" }],
    check: [],
    tests: ["factory-gate/static.test.ts"],
    expectedTests: 1,
    staticOnly: true,
    editMode: "replace-exact" as const,
    editTargets: [{ path: "src/api.d.ts", old: "obsolete.ts" }],
  };
  const files = {
    "src/api.d.ts":
      "\ufeffexport type * from './obsolete.ts';\r\n// preserve\r\n",
  };
  const e = { path: "src/api.d.ts", old: "obsolete.ts", new: "real.d.ts" };
  const run = (edits: unknown, source = files) =>
    exactProposal(JSON.stringify({ edits }), p, source, 1000);
  assert(
    run([e])[0].content ===
      "\ufeffexport type * from './real.d.ts';\r\n// preserve\r\n",
  );
  throws(() => run([e, e]));
  throws(() => run([{ ...e, new: e.old }]));
  throws(() => run([{ ...e, old: "ts" }]));
  throws(() => run([e], { "src/api.d.ts": "obsolete.ts obsolete.ts" }));
  const compact = compactTicket({
    id: "r",
    key: "FIX-1",
    title: "Root",
    context: JSON.stringify({
      ticketRecord: { key: "FIX-1", title: "Root", description: "Frozen" },
      ancestors: ["hidden"],
    }),
  });
  assert(Object.keys(compact).sort().join() === "description,key,title");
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
Deno.test("actual V3 CLI: reject premature repair, inspect, gate rejection, native mock repair, retry and accepted microstep", async () => {
  const temp = await Deno.makeTempDir({ prefix: "selfplan-smoke-" });
  let server: Deno.HttpServer<Deno.NetAddr> | undefined;
  try {
    const seed = `${temp}/seed`,
      adapter = `${temp}/adapter.ts`,
      root = decodeURIComponent(new URL(".", import.meta.url).pathname);
    await Deno.mkdir(`${seed}/src`, { recursive: true });
    await Deno.mkdir(`${seed}/.plan/tickets/01`, { recursive: true });
    await Deno.writeTextFile(
      `${seed}/src/api.d.ts`,
      "export type * from './obsolete.ts';\n// preserve\n",
    );
    await Deno.writeTextFile(
      `${seed}/src/barrel.ts`,
      "export type Real = string;\nexport const hidden = 'not observation';\n",
    );
    const rootRecord = {
      schemaVersion: 1,
      id: "root-id",
      number: 1,
      title: "Fixture root",
      kind: "task",
      description: "Frozen root description",
      status: "todo",
      parentId: null,
      acceptance: [{ text: "Full product gate remains open", met: false }],
    };
    await Deno.writeTextFile(
      `${seed}/.plan/tickets/01/root-id.json`,
      text(rootRecord),
    );
    await Deno.writeTextFile(
      `${seed}/PLAN-INDEX.json`,
      text({ schemaVersion: 1, paths: [".plan/tickets/01/root-id.json"] }),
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
    // Mock native protocol writes actual local plan record; separate real native adapter is tested by parent worker.
    await Deno.writeTextFile(
      adapter,
      `const [op,repo,parent,proposal]=Deno.args; const dir=repo+'/.plan/tickets/01';const repair=dir+'/repair-id.json';if(op==='next'){let path=dir+'/root-id.json';try{await Deno.stat(repair);path=repair;}catch{}const t=JSON.parse(await Deno.readTextFile(path));const key='FIX-'+t.number;console.log(JSON.stringify({ticket:{id:t.id,key,title:t.title,context:JSON.stringify({ticketRecord:{...t,key},ancestors:['omit']})}}));}else if(op==='create'){if(parent!=='root-id')Deno.exit(1);const p=JSON.parse(await Deno.readTextFile(proposal));const t={schemaVersion:1,id:'repair-id',number:2,title:p.title,description:p.description,kind:'task',status:'todo',parentId:parent,acceptance:[]};await Deno.writeTextFile(repair,JSON.stringify(t,null,2)+'\\n',{createNew:true});console.log(JSON.stringify({ok:true,ticket:{id:t.id,key:'FIX-2',title:t.title}}));}else Deno.exit(1);`,
    );
    const gate = `${temp}/static.test.ts`,
      contents =
        'Deno.test("trusted source gate", async()=>{const src=await Deno.readTextFile("src/api.d.ts");if(src!=="export type * from \'./real.d.ts\';\\n// preserve\\n")throw Error("semantic mismatch");});\n';
    await Deno.writeTextFile(gate, contents);
    let calls = 0,
      postFailMode = false,
      malformedMode = false,
      malformedCalls = 0;
    server = Deno.serve(
      { hostname: "127.0.0.1", port: 0, onListen: () => {} },
      async (req) => {
        const b = await req.json();
        const p = JSON.parse(b.prompt);
        calls++;
        assert(b.stream === false && b.think === false);
        assert(
          p.rootTicket.key === "FIX-1" &&
            Object.keys(p.rootTicket).sort().join() === "description,key,title",
        );
        const variants = b.format.oneOf;
        assert(Array.isArray(variants));
        const actions = variants.map((
          v: { properties: { action: { enum: string[] } } },
        ) => v.properties.action.enum[0]);
        assert(
          actions.sort().join() === Object.keys(p.actionShapes).sort().join(),
        );
        assert(actions.includes("repair") === p.budget.repairAllowed);
        assert(actions.includes("inspect") === !!p.inspectAvailable.length);
        assert(actions.includes("finish"));
        let action: unknown;
        if (malformedMode) {
          malformedCalls++;
          action = malformedCalls === 1
            ? {
              action: "inspect",
              target: "api-barrels",
              title: "DO-NOT-LOG-PRIVATE-VALUE",
              "private-key-secret": "DONOTLOG",
            }
            : {
              action: "finish",
              reason: "Fixture stops after shape rejection",
            };
        } else if (postFailMode) {
          action = {
            action: "edit",
            edits: [{
              path: "src/api.d.ts",
              old: "obsolete.ts",
              new: "real.d.ts",
            }],
          };
        } else if (calls === 1) {
          assert(!p.budget.repairAllowed);
          action = {
            action: "repair",
            title: "Premature",
            description: "Must be refused",
          };
        } else if (calls === 2) {
          action = { action: "inspect", target: "api-barrels" };
        } else if (calls === 3) {
          assert(
            p.observations["api-barrels"].includes("export type Real") &&
              !p.observations["api-barrels"].includes("hidden"),
          );
          action = {
            action: "edit",
            edits: [{
              path: "src/api.d.ts",
              old: "obsolete.ts",
              new: "wrong.ts",
            }],
          };
        } else if (calls === 4) {
          assert(
            p.previousFailure.includes("Actual static gate rejected") &&
              !p.previousFailure.includes("real.d.ts") &&
              p.budget.repairAllowed,
          );
          action = {
            action: "repair",
            title: "Review barrel",
            description: "Inspect type declarations and repair the source path",
          };
        } else {
          assert(
            p.selectedTicket.key === "FIX-2" && p.localRepairs.length === 1 &&
              p.localRepairs[0].title === "Review barrel" &&
              !p.budget.repairAllowed,
          );
          action = {
            action: "edit",
            edits: [{
              path: "src/api.d.ts",
              old: "obsolete.ts",
              new: "real.d.ts",
            }],
          };
        }
        return Response.json({
          response: JSON.stringify(action),
          done: true,
          done_reason: "stop",
        });
      },
    );
    const config = {
      schemaVersion: 1,
      selfPlan: {
        rootKey: "FIX-1",
        maxActions: 8,
        maxRepairs: 2,
        inspectItems: [{
          id: "api-barrels",
          files: ["src/barrel.ts"],
          mode: "type-exports",
          maxBytes: 1000,
        }],
        gateFailureHint:
          "Static source must keep surrounding text and resolve its type export.",
      },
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
        attemptsPerTicket: 3,
        maxTickets: 1,
        maxPromptBytes: 16000,
        maxResponseBytes: 64000,
        maxFileBytes: 16000,
      },
      commonGates: "Fixture only",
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
          editMode: "replace-exact",
          contextMode: "compact",
          editTargets: [{ path: "src/api.d.ts", old: "obsolete.ts" }],
          taskHint: "Choose real type export",
        },
      },
    };
    const cfg = `${temp}/config.json`, out = `${temp}/out`;
    await Deno.writeTextFile(cfg, text(config));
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
    await cmd(Deno.execPath(), [...base, cfg, out], temp);
    const s = JSON.parse(await Deno.readTextFile(`${out}/state.json`));
    const summary = JSON.parse(await Deno.readTextFile(`${out}/summary.json`));
    assert(
      calls === 5 && s.accepted.length === 1 &&
        s.accepted[0].closed === false && s.repairs.length === 1,
      JSON.stringify(s),
    );
    assert(
      summary.acceptedCommonMicrosteps === 1 &&
        summary.fullMilestonesAccepted === 0 &&
        summary.openRepairs[0] === "FIX-2" && summary.editFailures === 1,
    );
    assert(
      s.timing.modelMs >= 0 && s.timing.nativeToolMs >= 0 &&
        summary.timing.wallMs >= s.timing.modelMs,
    );
    assert(
      JSON.stringify(
        JSON.parse(
          await Deno.readTextFile(
            `${out}/accepted/.plan/tickets/01/root-id.json`,
          ),
        ),
      ) === JSON.stringify(rootRecord),
    );
    assert(
      JSON.parse(
        await Deno.readTextFile(
          `${out}/accepted/.plan/tickets/01/repair-id.json`,
        ),
      ).status === "todo",
    );
    assert(
      (await Deno.readTextFile(`${out}/accepted/src/api.d.ts`)).includes(
        "real.d.ts",
      ),
    );
    assert(
      (await Deno.readTextFile(`${seed}/src/api.d.ts`)).includes("obsolete.ts"),
    );
    const rp = await Deno.readTextFile(`${out}/${s.repairs[0].patchPath}`),
      cp = await Deno.readTextFile(`${out}/${s.accepted[0].patchPath}`);
    assert(
      rp.includes(".plan/tickets/01/repair-id.json") &&
        !rp.includes("diff --git a/src/"),
    );
    assert(
      cp.includes("diff --git a/src/api.d.ts") &&
        !cp.includes("diff --git a/.plan/"),
    );
    await cmd(Deno.execPath(), [...base, cfg, out], temp);
    assert(calls === 5, "Finished run must not reset budget");
    assert(
      s.accepted[0].checks.length === 2 &&
        s.accepted[0].checks[0].phase === "pre-commit" &&
        s.accepted[0].checks[1].phase === "post-commit" &&
        s.accepted[0].checks[1].ok,
    );
    // Synthetic gate deterministically fails only the fixture post-commit phase.
    // Real runs get no phase parameter; both actual gate commands are identical.
    postFailMode = true;
    const badGate = `${temp}/postfail.test.ts`;
    const badContents = contents.replace(
      "const src=",
      'if(Deno.args.includes("--factory-fixture-post-commit"))throw Error("fixture post-commit failure");const src=',
    );
    await Deno.writeTextFile(badGate, badContents);
    const failConfig = {
      ...config,
      selfPlan: { ...config.selfPlan, maxActions: 1 },
      limits: { ...config.limits, attemptsPerTicket: 1 },
      tickets: {
        "FIX-1": {
          ...config.tickets["FIX-1"],
          gateFiles: [{
            path: "factory-gate/static.test.ts",
            source: badGate,
            sha256: await sha(badContents),
          }],
        },
      },
    };
    const failCfg = `${temp}/fail.json`, failOut = `${temp}/fail-out`;
    await Deno.writeTextFile(failCfg, text(failConfig));
    await cmd(Deno.execPath(), [...base, failCfg, failOut], temp);
    const failed = JSON.parse(await Deno.readTextFile(`${failOut}/state.json`));
    assert(
      failed.accepted.length === 0 &&
        failed.acceptedHead === failed.sourceCommit &&
        failed.editFailures === 1,
      JSON.stringify(failed),
    );
    assert(
      (await Deno.readTextFile(`${failOut}/accepted/src/api.d.ts`)).includes(
        "obsolete.ts",
      ),
    );
    const events = (await Deno.readTextFile(`${failOut}/metrics.jsonl`)).trim()
      .split("\n").map((line) => JSON.parse(line));
    assert(
      events.some((e) =>
        e.type === "checks" && e.phase === "pre-commit" && e.checks[0].ok
      ) && events.some((e) =>
        e.type === "checks" && e.phase === "post-commit" && !e.checks[0].ok
      ),
    );
    assert(
      (await cmd("git", ["rev-parse", "HEAD"], `${failOut}/accepted`))
        .trim() === failed.sourceCommit,
    );
    malformedMode = true;
    postFailMode = false;
    const malformedConfig = {
      ...config,
      selfPlan: { ...config.selfPlan, maxActions: 2 },
    };
    const malformedCfg = `${temp}/malformed.json`,
      malformedOut = `${temp}/malformed-out`;
    await Deno.writeTextFile(malformedCfg, text(malformedConfig));
    await cmd(Deno.execPath(), [...base, malformedCfg, malformedOut], temp);
    const malformedLog = await Deno.readTextFile(
      `${malformedOut}/metrics.jsonl`,
    );
    const rejected = malformedLog.trim().split("\n").map((line) =>
      JSON.parse(line)
    ).find((e) => e.type === "rejected-action" && e.actionShape);
    assert(
      rejected?.actionShape.action === "inspect" &&
        rejected.actionShape.keys.join() === "action,target,title" &&
        rejected.actionShape.unknownKeyCount === 1,
    );
    assert(
      !malformedLog.includes("DO-NOT-LOG") &&
        !malformedLog.includes("private-key-secret") &&
        !malformedLog.includes("DONOTLOG"),
    );
    assert(malformedCalls === 2);
  } finally {
    if (server) await server.shutdown();
    await Deno.remove(temp, { recursive: true });
  }
});
