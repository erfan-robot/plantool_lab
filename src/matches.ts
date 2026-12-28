import { validId } from "./players.ts";
import type { Region, Player, Party, QueueEntry, Match, Standing, Lobby, LocalStore } from "./types.ts";
export function createMatch(id: string, teams: readonly [readonly QueueEntry[], readonly QueueEntry[]]): Match {
  const teamA = teams[0].flatMap(e => e.players), teamB = teams[1].flatMap(e => e.players);
  const region = teams[0][0]?.region;
  if (!validId(id) || teamA.length < 1 || teamA.length !== teamB.length || teamA.length > 4 ||
      !region || !["eu","na","asia"].includes(region) || teams.flat().some(e => e.region !== region) ||
      new Set([...teamA, ...teamB]).size !== teamA.length + teamB.length) throw new RangeError("Invalid match teams");
  return { id, teamA, teamB, region, status: "ready", ready: [] };
}
export function confirmReady(match: Match, playerId: string): Match {
  if (match.status !== "ready" || ![...match.teamA, ...match.teamB].includes(playerId)) throw new RangeError("Cannot confirm");
  return match.ready.includes(playerId) ? match : { ...match, ready: [...match.ready, playerId] };
}
export function startMatch(match: Match): Match {
  if (match.status !== "ready" || ![...match.teamA, ...match.teamB].every(p => match.ready.includes(p))) throw new RangeError("Match not ready");
  return { ...match, status: "active" };
}
export function finishMatch(match: Match, winner: "A" | "B" | "draw"): Match {
  if (match.status !== "active" || !["A","B","draw"].includes(winner)) throw new RangeError("Cannot finish match");
  return { ...match, status: "finished", winner };
}
export function cancelMatch(match: Match): Match {
  if (match.status !== "ready" && match.status !== "active") throw new RangeError("Cannot cancel match");
  const { winner: _winner, ...rest } = match;
  return { ...rest, status: "cancelled" };
}
