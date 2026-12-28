import { applyResult } from "./standings.ts";
import { createMatch, finishMatch } from "./matches.ts";
import { validId, validatePlayer } from "./players.ts";
import { validateParties } from "./parties.ts";
import { createEntry, enqueue, selectTeams } from "./queue.ts";
import type { Region, Player, Party, QueueEntry, Match, Standing, Lobby, LocalStore } from "./types.ts";
export function emptyLobby(): Lobby { return { players: [], parties: [], queue: [], matches: [], standings: [] }; }
export function validateLobby(lobby: Lobby): boolean {
  try {
    if (!lobby || ![lobby.players, lobby.parties, lobby.queue, lobby.matches, lobby.standings].every(Array.isArray)) return false;
    const players = new Map(lobby.players.map(p => [p.id, p]));
    if (players.size !== lobby.players.length || !lobby.players.every(validatePlayer) || !validateParties(lobby.parties, lobby.players)) return false;
    const parties = new Map(lobby.parties.map(p => [p.id, p]));
    const queued = new Set<string>(), busy = new Set<string>();
    for (const q of lobby.queue) {
      const party = parties.get(q.partyId);
      if (!party || queued.has(q.partyId) || !Array.isArray(q.players)) return false;
      const expected = createEntry(party, lobby.players, q.joinedAt);
      if (q.region !== expected.region || q.rating !== expected.rating || q.players.length !== expected.players.length ||
          q.players.some((p, i) => p !== expected.players[i] || busy.has(p))) return false;
      queued.add(q.partyId);
      for (const p of q.players) busy.add(p);
    }
    const matchIds = new Set<string>();
    for (const m of lobby.matches) {
      if (!validId(m.id) || matchIds.has(m.id) || !Array.isArray(m.teamA) || !Array.isArray(m.teamB) || !Array.isArray(m.ready) ||
          m.teamA.length < 1 || m.teamA.length > 4 || m.teamA.length !== m.teamB.length ||
          !["ready", "active", "finished", "cancelled"].includes(m.status) || !["eu","na","asia"].includes(m.region)) return false;
      matchIds.add(m.id);
      const roster = [...m.teamA, ...m.teamB], ids = new Set(roster);
      if (ids.size !== roster.length || roster.some(p => players.get(p)?.region !== m.region) ||
          new Set(m.ready).size !== m.ready.length || m.ready.some(p => !ids.has(p)) ||
          ((m.status === "active" || m.status === "finished") && m.ready.length !== roster.length)) return false;
      if (m.status === "finished" ? !["A","B","draw"].includes(m.winner ?? "") : m.winner !== undefined) return false;
      if (m.status === "ready" || m.status === "active") {
        if (roster.some(p => busy.has(p))) return false;
        for (const p of roster) busy.add(p);
      }
    }
    const standingIds = new Set<string>();
    for (const s of lobby.standings) {
      if (!players.has(s.playerId) || standingIds.has(s.playerId) ||
          ![s.played,s.wins,s.draws,s.losses].every(n => Number.isInteger(n) && n >= 0) ||
          s.wins + s.draws + s.losses !== s.played) return false;
      standingIds.add(s.playerId);
    }
    return true;
  } catch { return false; }
}
export function queueParty(lobby: Lobby, partyId: string, now: number): Lobby {
  const party = lobby.parties.find(p => p.id === partyId);
  if (!party || lobby.matches.some(m => (m.status === "ready" || m.status === "active") &&
      [...m.teamA, ...m.teamB].some(p => party.members.includes(p)))) throw new RangeError("Party missing or busy");
  return { ...lobby, queue: enqueue(lobby.queue, createEntry(party, lobby.players, now)) };
}
export function formMatch(lobby: Lobby, id: string, teamSize: number, maxGap: number): Lobby {
  if (lobby.matches.some(m => m.id === id)) throw new RangeError("Duplicate match ID");
  const teams = selectTeams(lobby.queue, teamSize, maxGap);
  if (!teams) return lobby;
  const match = createMatch(id, teams);
  const parties = new Set(teams.flat().map(e => e.partyId));
  return { ...lobby, matches: [...lobby.matches, match], queue: lobby.queue.filter(e => !parties.has(e.partyId)) };
}
export function completeMatch(lobby: Lobby, id: string, winner: "A" | "B" | "draw"): Lobby {
  const match = lobby.matches.find(m => m.id === id);
  if (!match) throw new RangeError("Unknown match");
  const finished = finishMatch(match, winner);
  return { ...lobby, matches: lobby.matches.map(m => m.id === id ? finished : m), standings: applyResult(lobby.standings, finished) };
}
