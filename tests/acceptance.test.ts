import type { Region, Player, Party, QueueEntry, Match, Standing, Lobby, LocalStore } from "../src/types.ts";
function eq(actual:unknown,expected:unknown):void { const norm=(x:unknown):unknown=>Array.isArray(x)?x.map(norm):x!==null&&typeof x==="object"?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>[k,norm(v)])):x; if(JSON.stringify(norm(actual))!==JSON.stringify(norm(expected)))throw Error("expected "+JSON.stringify(expected)+" got "+JSON.stringify(actual)); }
function throws(f:()=>unknown):void { let threw=false;try{f()}catch{threw=true}if(!threw)throw Error("expected rejection"); }
const p=(id:string,rating=50,region:Region="eu"):Player=>({id,name:id.toUpperCase(),rating,region});
const party=(id:string,members:readonly string[]):Party=>({id,leader:members[0],members});
const entry=(partyId:string,players:readonly string[],joinedAt:number,rating=50,region:Region="eu"):QueueEntry=>({partyId,players,rating,region,joinedAt});
const match=(id:string,teamA:readonly string[],teamB:readonly string[]):Match=>({id,teamA,teamB,region:"eu",status:"ready",ready:[]});
import { emptyLobby, validateLobby, queueParty, formMatch, completeMatch } from "../src/lobby.ts";
import { createMatch, confirmReady, startMatch, finishMatch, cancelMatch } from "../src/matches.ts";
import { createParty, joinParty, leaveParty, validateParties } from "../src/parties.ts";
import { encodeLobby, decodeLobby, saveLobby, loadLobby } from "../src/persistence.ts";
import { validId, normalizeName, validatePlayer, addPlayer, updateRating } from "../src/players.ts";
import { createEntry, enqueue, dequeue, eligible, selectTeams } from "../src/queue.ts";
import { emptyStanding, applyResult, rankStandings } from "../src/standings.ts";

Deno.test("LAB-1: Validate stable lobby IDs",()=>{ eq(validId("a"),true); eq(validId("abc-1_2"),true); for(const v of ["","A","a b","a/1","a".repeat(33),"1a","é"]) eq(validId(v),false); });
Deno.test("LAB-2: Normalize player display names",()=>{ eq(normalizeName("  Erfan   Lab  "),"Erfan Lab"); eq(normalizeName("🎮".repeat(24)),"🎮".repeat(24)); throws(()=>normalizeName("  ")); throws(()=>normalizeName("🎮".repeat(25))); });
Deno.test("LAB-3: Validate immutable player records",()=>{ eq(validatePlayer(p("a")),true); for(const rating of [-1,3001,NaN,1.5,Infinity]) eq(validatePlayer({...p("a"),rating}),false); eq(validatePlayer({...p("a"),name:" A "}),false);eq(validatePlayer({...p("a"),region:"moon" as Region}),false); });
Deno.test("LAB-4: Register a player",()=>{ const a=Object.freeze([p("b")]); const x=addPlayer(a,p("a"));eq(x.map(x=>x.id),["a","b"]);eq(a.length,1);throws(()=>addPlayer(a,p("b")));throws(()=>addPlayer(a,p("BAD"))); });
Deno.test("LAB-5: Adjust player rating",()=>{ const a=[p("a",10),p("b",2990)];eq(updateRating(a,"a",-20).map(x=>x.rating),[0,2990]);eq(updateRating(a,"b",30).map(x=>x.rating),[10,3000]);eq(a[0].rating,10);throws(()=>updateRating(a,"x",1));throws(()=>updateRating(a,"a",1.5)); });
Deno.test("LAB-6: Create a party",()=>{ eq(createParty("party1","a",[p("a")]),{id:"party1",leader:"a",members:["a"]});throws(()=>createParty("!", "a",[p("a")]));throws(()=>createParty("ok","b",[p("a")])); });
Deno.test("LAB-7: Join a party",()=>{ const a=party("one",["a"]);const ps=[p("a"),p("b"),p("c",50,"na")];eq(joinParty(a,"b",ps).members,["a","b"]);eq(a.members,["a"]);throws(()=>joinParty(a,"a",ps));throws(()=>joinParty(a,"c",ps));throws(()=>joinParty(party("f",["a","b","d","e"]),"c",[...ps,p("d"),p("e")])); });
Deno.test("LAB-8: Leave party and transfer leadership",()=>{ const a=party("one",["a","b","c"]);eq(leaveParty(a,"a"),party("one",["b","c"]));eq(leaveParty(a,"b"),party("one",["a","c"]));eq(leaveParty(party("p",["a"]),"a"),null);throws(()=>leaveParty(a,"d"));eq(a.members,["a","b","c"]); });
Deno.test("LAB-9: Validate party membership across lobby",()=>{ const ps=[p("a"),p("b"),p("c",50,"na")];eq(validateParties([party("p",["a","b"])],ps),true);eq(validateParties([party("p",["a"]),party("q",["a"])],ps),false);eq(validateParties([party("p",["a","c"])],ps),false);eq(validateParties([{...party("p",["a"]),leader:"b"}],ps),false); });
Deno.test("LAB-10: Create matchmaking queue entry",()=>{ const a=party("p",["a","b"]); const q=createEntry(a,[p("a",1),p("b",2)],3);eq(q,{partyId:"p",players:["a","b"],rating:2,region:"eu",joinedAt:3});throws(()=>createEntry(a,[p("a")],3));throws(()=>createEntry(a,[p("a"),p("b")],-1)); });
Deno.test("LAB-11: Enqueue a party",()=>{ const q=[entry("b",["b"],20)];eq(enqueue(q,entry("a",["a"],20)).map(x=>x.partyId),["a","b"]);throws(()=>enqueue(q,entry("x",["b"],0)));throws(()=>enqueue(q,entry("b",["x"],0)));eq(q.length,1); });
Deno.test("LAB-12: Cancel a queue entry",()=>{ const q=[entry("a",["a"],0),entry("b",["b"],1)];eq(dequeue(q,"a"),[q[1]]);eq(dequeue(q,"missing"),q);eq(q.length,2); });
Deno.test("LAB-13: Filter eligible queue entries",()=>{ const q=[entry("a",["a"],0,900),entry("b",["b"],1,1000),entry("c",["c"],2,1101),entry("d",["d"],3,1000,"na")];eq(eligible(q,"eu",1000,100).map(e=>e.partyId),["a","b"]);throws(()=>eligible(q,"eu",1000,-1)); });
Deno.test("LAB-14: Select two balanced whole-party teams",()=>{ const q=[entry("a",["a","b"],0,100),entry("b",["c"],1,110),entry("c",["d"],2,90),entry("d",["e","f"],3,500)];const x=selectTeams(q,2,20);if(!x)throw Error("missing match");eq(x.map(t=>t.map(e=>e.partyId)),[["a"],["b","c"]]);eq(selectTeams(q,2,0)?.map(t=>t.map(e=>e.partyId)),[["a"],["b","c"]]);eq(selectTeams(q.slice(0,2),2,50),null);throws(()=>selectTeams(q,0,50)); });
Deno.test("LAB-15: Create match from selected teams",()=>{ const a=entry("a",["a"],0),b=entry("b",["b"],1);eq(createMatch("m",[[a],[b]]),match("m",["a"],["b"]));throws(()=>createMatch("m",[[a],[a]]));throws(()=>createMatch("m",[[a],[]])); });
Deno.test("LAB-16: Record ready confirmation",()=>{ const m=match("m",["a"],["b"]);const a=confirmReady(m,"a");eq(a.ready,["a"]);eq(confirmReady(a,"a"),a);throws(()=>confirmReady(m,"c"));eq(m.ready,[]); });
Deno.test("LAB-17: Start a fully confirmed match",()=>{ const m=match("m",["a"],["b"]);throws(()=>startMatch(m));const r={...m,ready:["b","a"]};eq(startMatch(r).status,"active");eq(r.status,"ready");throws(()=>startMatch({...r,status:"finished"})); });
Deno.test("LAB-18: Finish a running match exactly once",()=>{ const m={...match("m",["a"],["b"]),status:"active" as const};eq(finishMatch(m,"A"),{...m,status:"finished",winner:"A"});throws(()=>finishMatch({...m,status:"ready"},"A"));throws(()=>finishMatch(finishMatch(m,"B"),"A")); });
Deno.test("LAB-19: Cancel pending or active match",()=>{ const m=match("m",["a"],["b"]);eq(cancelMatch(m).status,"cancelled");eq(cancelMatch({...m,status:"active"}).status,"cancelled");throws(()=>cancelMatch({...m,status:"finished",winner:"A"}));eq(m.status,"ready"); });
Deno.test("LAB-20: Create zeroed standing",()=>{ eq(emptyStanding("a"),{playerId:"a",played:0,wins:0,draws:0,losses:0});throws(()=>emptyStanding("!")); });
Deno.test("LAB-21: Apply finished match result",()=>{ const s=[{...emptyStanding("a"),played:1,wins:1}];const m={...match("m",["a"],["b"]),status:"finished" as const,winner:"B" as const};eq(applyResult(s,m),[{playerId:"a",played:2,wins:1,draws:0,losses:1},{playerId:"b",played:1,wins:1,draws:0,losses:0}]);eq(s[0].played,1);throws(()=>applyResult(s,match("m",["a"],["b"]))); });
Deno.test("LAB-22: Rank standings deterministically",()=>{ const a={playerId:"a",played:2,wins:1,draws:1,losses:0},b={playerId:"b",played:3,wins:1,draws:1,losses:1},c={playerId:"c",played:2,wins:2,draws:0,losses:0};const s=[b,a,c];eq(rankStandings(s).map(x=>x.playerId),["c","a","b"]);eq(s.map(x=>x.playerId),["b","a","c"]); });
Deno.test("LAB-23: Create empty lobby state",()=>{ const a=emptyLobby(),b=emptyLobby();eq(a,{players:[],parties:[],queue:[],matches:[],standings:[]});if(a.players===b.players)throw Error("shared state"); });
Deno.test("LAB-24: Validate complete lobby referential integrity",()=>{ const a={...emptyLobby(),players:[p("a"),p("b")],parties:[party("x",["a"]),party("y",["b"])]};eq(validateLobby(a),true);eq(validateLobby({...a,players:[p("a"),p("a")]}),false);eq(validateLobby({...a,queue:[entry("missing",["a"],0)]}),false);eq(validateLobby({...a,matches:[match("m",["a"],["z"])]}),false);eq(validateLobby({...a,standings:[{playerId:"a",played:2,wins:0,draws:0,losses:1}]}),false); });
Deno.test("LAB-25: Queue a party in the lobby",()=>{ const l={...emptyLobby(),players:[p("a")],parties:[party("p",["a"])]};eq(queueParty(l,"p",10).queue,[entry("p",["a"],10,50)]);eq(l.queue,[]);throws(()=>queueParty(l,"missing",0));throws(()=>queueParty({...l,matches:[match("m",["a"],["b"])]},"p",0)); });
Deno.test("LAB-26: Form match and atomically remove queue entries",()=>{ const l={...emptyLobby(),queue:[entry("a",["a"],0),entry("b",["b"],1),entry("c",["c"],2,500)]};const n=formMatch(l,"m",1,10);eq(n.matches,[match("m",["a"],["b"])]);eq(n.queue,[l.queue[2]]);eq(l.matches,[]);eq(formMatch(l,"m",4,10),l);throws(()=>formMatch(n,"m",1,10)); });
Deno.test("LAB-27: Finalize match and standings atomically",()=>{ const l={...emptyLobby(),matches:[{...match("m",["a"],["b"]),status:"active" as const}]};const n=completeMatch(l,"m","draw");eq(n.matches[0].winner,"draw");eq(n.standings.map(s=>s.draws),[1,1]);eq(l.standings,[]);throws(()=>completeMatch(n,"m","A"));throws(()=>completeMatch(l,"unknown","B")); });
Deno.test("LAB-28: Encode validated lobby snapshot",()=>{ const l={...emptyLobby(),players:[p("a")]};const a=encodeLobby(l);eq(JSON.parse(a),{version:1,lobby:l}); const {players,parties,queue,matches,standings}=l;eq(encodeLobby({standings,matches,queue,parties,players}),a);throws(()=>encodeLobby({...l,players:[p("BAD")]})); });
Deno.test("LAB-29: Decode and validate snapshot",()=>{ const l={...emptyLobby(),players:[p("a")]};eq(decodeLobby(encodeLobby(l)),l);for(const s of ["bad","null","{}","{\"version\":2,\"lobby\":{}}","{\"version\":1,\"lobby\":null}"]) throws(()=>decodeLobby(s));throws(()=>decodeLobby(JSON.stringify({version:1,lobby:{...l,players:[p("BAD")]}}))); });
Deno.test("LAB-30: Save valid snapshots through storage interface",()=>{ let calls=0,value="";const store:LocalStore={read:()=>value,write:(v)=>{calls++;value=v}};saveLobby(store,emptyLobby());eq(calls,1);eq(value,encodeLobby(emptyLobby()));throws(()=>saveLobby(store,{...emptyLobby(),players:[p("BAD")]}));eq(calls,1); });
Deno.test("LAB-31: Load snapshot or initialize new state",()=>{ let reads=0;const store:LocalStore={read:()=>{reads++;return null},write:()=>{throw Error("write")}};eq(loadLobby(store),emptyLobby());eq(reads,1);const l={...emptyLobby(),players:[p("a")]};eq(loadLobby({read:()=>encodeLobby(l),write:()=>{throw Error("write")}}),l);throws(()=>loadLobby({read:()=>"bad",write:()=>{}})); });
Deno.test("LAB-14: rejects incompatible regions, oversized or overlapping teams",()=>{
  eq(selectTeams([entry("a",["a"],0,100,"eu"),entry("b",["b"],1,100,"na")],1,100),null);
  eq(selectTeams([entry("a",["a"],0),entry("b",["a"],1)],1,100),null);
  eq(selectTeams([entry("a",["a","b"],0),entry("b",["c"],1)],1,100),null);
});
Deno.test("LAB-24: queue and match invariants",()=>{
  const base={...emptyLobby(),players:[p("a"),p("b")],parties:[party("x",["a"]),party("y",["b"])]};
  eq(validateLobby({...base,queue:[entry("x",["a"],0)]}),true);
  eq(validateLobby({...base,queue:[entry("x",["b"],0)]}),false);
  eq(validateLobby({...base,queue:[entry("x",["a"],0)],matches:[match("m",["a"],["b"])]}),false);
  eq(validateLobby({...base,matches:[{...match("m",["a"],["b"]),ready:["a","a"]}]}),false);
  eq(validateLobby({...base,matches:[{...match("m",["a"],["b"]),status:"finished"}]}),false);
});
Deno.test("LAB-28: canonical nested key order",()=>{
  const a={...emptyLobby(),players:[p("a")]};
  const {name,id,rating,region}=a.players[0];
  eq(encodeLobby({...a,players:[{region,rating,name,id}]}),encodeLobby(a));
});
Deno.test("INTEGRATION: register, match, finish, persist and restore",()=>{
  let state={...emptyLobby(),players:addPlayer(addPlayer([],p("a")),p("b"))};
  state={...state,parties:[createParty("pa","a",state.players),createParty("pb","b",state.players)]};
  state=queueParty(queueParty(state,"pa",1),"pb",2);
  state=formMatch(state,"m",1,100);
  const started=startMatch(confirmReady(confirmReady(state.matches[0],"a"),"b"));
  state=completeMatch({...state,matches:[started]},"m","A");
  eq(rankStandings(state.standings).map(s=>s.playerId),["a","b"]);
  eq(state.queue,[]);eq(validateLobby(state),true);
  let snapshot:string|null=null;const store:LocalStore={read:()=>snapshot,write:(v)=>{snapshot=v}};
  saveLobby(store,state);eq(loadLobby(store),state);
});
