import { applyResult } from "./standings.ts";
import { createMatch, finishMatch } from "./matches.ts";
import { validId, validatePlayer } from "./players.ts";
import { validateParties } from "./parties.ts";
import { createEntry, enqueue, selectTeams } from "./queue.ts";
import type { Region, Player, Party, QueueEntry, Match, Standing, Lobby, LocalStore } from "./types.ts";
export function emptyLobby(): Lobby { return { players: [], parties: [], queue: [], matches: [], standings: [] }; }
export function validateLobby(lobby: Lobby): boolean { try {
    if (!Array.isArray(lobby.players) || !Array.isArray(lobby.parties) || !Array.isArray(lobby.queue) || !Array.isArray(lobby.matches) || !Array.isArray(lobby.standings)) return false;
    const playerMap = new Map(lobby.players.map(p=>[p.id,p]));
    if (playerMap.size !== lobby.players.length || !lobby.players.every(validatePlayer) || !validateParties(lobby.parties,lobby.players)) return false;
    const partyMap = new Map(lobby.parties.map(p=>[p.id,p]));
    const queued = new Set<string>(), busy = new Set<string>(), matches = new Set<string>(), standings = new Set<string>();
    for (const q of lobby.queue) {
      const party = partyMap.get(q.partyId);
      if (!party || queued.has(q.partyId) || !Array.isArray(q.players)) return false;
      const expected = createEntry(party,lobby.players,q.joinedAt);
      if (q.region!==expected.region || q.rating!==expected.rating || q.players.length!==expected.players.length || q.players.some((p:string,i:number)=>p!==expected.players[i] || busy.has(p))) return false;
      queued.add(q.partyId);
      q.players.forEach((p:string)=>busy.add(p));
    }
    for (const m of lobby.matches) {
      if (!validId(m.id) || matches.has(m.id) || !Array.isArray(m.teamA) || !Array.isArray(m.teamB) || !Array.isArray(m.ready) || !m.teamA.length || m.teamA.length!==m.teamB.length || m.teamA.length>4 || !["eu","na","asia"].includes(m.region) || !["ready","active","finished","cancelled"].includes(m.status)) return false;
      matches.add(m.id);
      const roster=[...m.teamA,...m.teamB];
      if (new Set(roster).size!==roster.length || roster.some(p=>playerMap.get(p)?.region!==m.region) || new Set(m.ready).size!==m.ready.length || m.ready.some((p:string)=>!roster.includes(p))) return false;
      if ((m.status==="active" || m.status==="finished") && m.ready.length!==roster.length) return false;
      if (m.status==="finished" ? !["A","B","draw"].includes(m.winner ?? "") : m.winner!==undefined) return false;
      if (m.status==="ready" || m.status==="active") {
        if (roster.some(p=>busy.has(p))) return false;
        roster.forEach(p=>busy.add(p));
      }
    }
    for (const s of lobby.standings) {
      if (!playerMap.has(s.playerId) || standings.has(s.playerId) || ![s.played,s.wins,s.draws,s.losses].every(n=>Number.isInteger(n) && n>=0) || s.wins+s.draws+s.losses!==s.played) return false;
      standings.add(s.playerId);
    }
    return true;
  } catch { return false; } }
export function queueParty(lobby: Lobby, partyId: string, now: number): Lobby { const party = lobby.parties.find(p=>p.id===partyId);
  if (!party || lobby.matches.some(m=>(m.status==="ready" || m.status==="active") && [...m.teamA,...m.teamB].some(p=>party.members.includes(p)))) throw new RangeError("Cannot queue party");
  return {...lobby,queue:enqueue(lobby.queue,createEntry(party,lobby.players,now))}; }
export function formMatch(lobby: Lobby, id: string, teamSize: number, maxGap: number): Lobby { if (lobby.matches.some(m=>m.id===id)) throw new RangeError("Duplicate match ID");
  const teams=selectTeams(lobby.queue,teamSize,maxGap);
  if (!teams) return lobby;
  const match=createMatch(id,teams);
  const parties=new Set(teams.flat().map(q=>q.partyId));
  return {...lobby,queue:lobby.queue.filter(q=>!parties.has(q.partyId)),matches:[...lobby.matches,match]}; }
export function completeMatch(lobby: Lobby, id: string, winner: "A" | "B" | "draw"): Lobby { const index=lobby.matches.findIndex(m=>m.id===id);
  if (index<0) throw new RangeError("Unknown match");
  const finished=finishMatch(lobby.matches[index],winner);
  const standings=applyResult(lobby.standings,finished);
  return {...lobby,matches:lobby.matches.map((m,i)=>i===index?finished:m),standings}; }
