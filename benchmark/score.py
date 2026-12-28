#!/usr/bin/env python3
"""Read-only score of checked-out worker code against immutable baseline checks.
Run from worker checkout with a baseline ref passed explicitly.
"""
import json, os, pathlib, re, subprocess, sys, time
base=sys.argv[1]
def git(*args):
    return subprocess.check_output(["git",*args],text=True)
def frozen(path):
    return git("show",base+":"+path)
manifest=json.loads(frozen("benchmark/manifest.json"))
for path in ["deno.json","tests/acceptance.test.ts","src/types.ts","benchmark/manifest.json","benchmark/PROTOCOL.md","benchmark/plan.py","benchmark/score.py"]:
    if pathlib.Path(path).read_text()!=frozen(path):
        raise SystemExit("Frozen file changed: "+path)
changes=git("diff","--name-only",base).splitlines()
allowed=set("src/"+t["module"]+".ts" for t in manifest["tasks"])
for path in changes:
    if path in allowed or path.startswith((".plan/tickets/",".plan/comments/",".plan/claims/","benchmark/runs/")):continue
    raise SystemExit("Unapproved change: "+path)
# Prevent modification of the requirements or dependency graph (only status/notes permitted).
tickets={}
baseline_ticket_paths=[p for p in git("ls-tree","-r","--name-only",base,".plan/tickets").splitlines() if p.endswith(".json")]
current_ticket_paths=set(str(p) for p in pathlib.Path(".plan/tickets").rglob("*.json"))
if current_ticket_paths!=set(baseline_ticket_paths):raise SystemExit("Ticket set changed")
fixed_fields=["number","id","title","kind","description","priority","labels","properties","parentId","why"]
for path in baseline_ticket_paths:
    prior=json.loads(frozen(path));cur=json.loads(pathlib.Path(path).read_text())
    for k in fixed_fields:
        if prior.get(k)!=cur.get(k):raise SystemExit("Requirement changed: "+path+" "+k)
    if [x["text"] for x in prior.get("acceptance",[])]!=[x["text"] for x in cur.get("acceptance",[])]:raise SystemExit("Acceptance changed: "+path)
    tickets["LAB-"+str(cur["number"])]=cur["status"]
env=dict(os.environ,NO_COLOR="1")
def run(args):
    start=time.monotonic()
    p=subprocess.run(args,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,timeout=90)
    return p.returncode,p.stdout,round(time.monotonic()-start,3)
check,ct,check_s=run(["deno","task","check"])
test,tt,test_s=run(["deno","task","test"])
outcomes={}
for line in tt.splitlines():
    m=re.match(r"^(LAB-\d+|INTEGRATION): .*? \.\.\. (ok|FAILED)(?: |$)",line)
    if m:outcomes.setdefault(m[1],[]).append(m[2]=="ok")
expected={}
for key in re.findall(r'Deno.test\("(LAB-\d+|INTEGRATION):',frozen("tests/acceptance.test.ts")):expected[key]=expected.get(key,0)+1
passed={k for k,n in expected.items() if len(outcomes.get(k,[]))==n and all(outcomes.get(k,[]))}
accepted=set()
for t in manifest["tasks"]: # frozen manifest is topologically ordered.
    k=t["key"]
    if check==0 and k in passed and tickets[k]=="done" and set(t["dependsOn"])<=accepted:accepted.add(k)
done={k for k,v in tickets.items() if v=="done"}
print(json.dumps({"schemaVersion":1,"checkExit":check,"testExit":test,"checkSeconds":check_s,"testSeconds":test_s,"testCasesPassed":sum(sum(xs) for xs in outcomes.values()),"testCasesTotal":sum(expected.values()),"passedTickets":sorted(passed-{"INTEGRATION"},key=lambda x:int(x.split("-")[1])),"accepted":sorted(accepted,key=lambda x:int(x.split("-")[1])),"falseDone":sorted(done-accepted,key=lambda x:int(x.split("-")[1])),"integrationPassed":"INTEGRATION" in passed,"testCaseOutcomes":outcomes},indent=2))
if check:print(ct,file=sys.stderr)
