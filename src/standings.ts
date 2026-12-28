import { validId } from "./players.ts";
import type { Region, Player, Party, QueueEntry, Match, Standing, Lobby, LocalStore } from "./types.ts";
export function emptyStanding(id: string): Standing {
  if (!validId(id)) throw new RangeError("Invalid ID");
  return { playerId: id, played: 0, wins: 0, draws: 0, losses: 0 };
}
export function applyResult(standings: readonly Standing[], match: Match): readonly Standing[] {
  const participants = [...match.teamA, ...match.teamB];
  if (match.status !== "finished" || !["A","B","draw"].includes(match.winner ?? "") ||
      new Set(participants).size !== participants.length || !participants.every(validId)) throw new RangeError("Invalid match result");
  const byId = new Map(standings.map(s => [s.playerId, s]));
  for (const id of participants) {
    const current = byId.get(id) ?? emptyStanding(id);
    const draw = match.winner === "draw";
    const win = !draw && (match.winner === "A" ? match.teamA : match.teamB).includes(id);
    byId.set(id, { ...current, played: current.played + 1, wins: current.wins + Number(win),
      draws: current.draws + Number(draw), losses: current.losses + Number(!win && !draw) });
  }
  return [...byId.values()].sort((a,b) => a.playerId < b.playerId ? -1 : a.playerId > b.playerId ? 1 : 0);
}
export function rankStandings(standings: readonly Standing[]): readonly Standing[] {
  return [...standings].sort((a,b) => (3*b.wins+b.draws)-(3*a.wins+a.draws) || b.wins-a.wins ||
    a.losses-b.losses || (a.playerId < b.playerId ? -1 : a.playerId > b.playerId ? 1 : 0));
}
