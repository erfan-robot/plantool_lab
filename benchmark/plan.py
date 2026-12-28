#!/usr/bin/env python3
"""Measure CLI calls without affecting stdout, exit codes, or tool semantics."""
import json, os, pathlib, subprocess, sys, time
arm=os.environ["LAB_ARM"]
tools=pathlib.Path(os.environ["LAB_TOOL_DIR"]).resolve()
if arm=="original":
    cmd=["node",str(tools/"original/bin/plantool.js")]
elif arm=="improved":
    cmd=["deno","run","--no-lock","--no-npm","--no-remote","--allow-read","--allow-write","--allow-env","--allow-sys","--allow-run=git","--allow-net=127.0.0.1,localhost",str(tools/"improved/bin/plantool.ts")]
else: raise SystemExit("Unknown arm")
start=time.monotonic_ns()
p=subprocess.run(cmd+sys.argv[1:],stdout=subprocess.PIPE,stderr=subprocess.PIPE)
elapsed=(time.monotonic_ns()-start)/1e6
with open(os.environ["LAB_PLAN_LOG"],"a",encoding="utf-8") as f:
    f.write(json.dumps({"command":sys.argv[1:3],"elapsedMs":round(elapsed,3),"stdoutBytes":len(p.stdout),"stderrBytes":len(p.stderr),"exit":p.returncode})+"\n")
sys.stdout.buffer.write(p.stdout);sys.stderr.buffer.write(p.stderr)
raise SystemExit(p.returncode)
