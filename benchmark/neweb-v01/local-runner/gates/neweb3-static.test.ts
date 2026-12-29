// Protected, deterministic static gate. Model-proposed source is read as text only.
// This is one micro-step of NEWEB-3; it does not prove full typed runtime acceptance.
const cases = [
  {
    "path": "packages/engine/packages/core/index.ts",
    "original": "export type * from \"./index.d.ts\";\nexport type * from \"./../api/api.ts\";\nexport type * from \"./thread/index.ts\";\nexport * from \"./primitives/index.ts\";\nexport * from \"./utils/index.ts\"\nexport * from \"./loader/index.ts\";\nexport * from \"./context/index.ts\";\nexport * from \"./factory/index.ts\";\nexport * from \"./objects/index.ts\";\nexport * from \"./neweb.ts\";",
    "old": "./../api/api.ts"
  },
  {
    "path": "packages/engine/packages/core/index.d.ts",
    "original": "export type * from \"./thread/index.ts\";\nexport type * from \"./thread/event.type.ts\";\nexport type * from \"./utils/index.ts\";\nexport type * from \"./../def/index.d.ts\";\nexport type * from \"./../api/index.d.ts\";\nexport type * from \"./primitives/index.ts\";\nexport type * from \"./loader/index.ts\";\nexport type * from \"./context/index.ts\";\nexport type * from \"./factory/index.ts\";\nexport type * from \"./objects/index.ts\";\nexport type * from \"./neweb.ts\";",
    "old": "./../api/index.d.ts"
  }
] as const;
Deno.test("repair exactly two stale type-only barrel exports without unrelated edits", async () => {
  const allowedTargets = ["./../api/api.d.ts", "../api/api.d.ts", "./../api/index.ts", "../api/index.ts"];
  for (const item of cases) {
    const actual = (await Deno.readTextFile(item.path)).replace(/\n+$/, "");
    if (!allowedTargets.some((target) => actual === item.original.replace(item.old, target))) {
      throw Error(`Missing or unrelated change in ${item.path}`);
    }
  }
});
