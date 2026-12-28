import { validId } from "./players.ts";
import type { Region, Player, Party, QueueEntry, Match, Standing, Lobby, LocalStore } from "./types.ts";
export function emptyStanding(id: string): Standing { if (!validId(id)) throw new RangeError("Invalid id"); return {playerId: id, played: 0, wins: 0, draws: 0, losses: 0}; }
export function applyResult(standings: readonly Standing[], match: Match): readonly Standing[] { const participants=[...match.teamA,...match.teamB];
  if (match.status!=="finished" || !["A","B","draw"].includes(match.winner ?? "") || new Set(participants).size!==participants.length || !participants.every(validId)) throw new RangeError("Invalid finished match");
  const results=new Map(standings.map(s=>[s.playerId,s]));
  for (const id of participants) {
    const s=results.get(id) ?? emptyStanding(id);
    const draw=match.winner==="draw";
    const won=!draw && (match.winner==="A" ? match.teamA.includes(id) : match.teamB.includes(id));
    results.set(id,{...s,played:s.played+1,wins:s.wins+(won?1:0),draws:s.draws+(draw?1:0),losses:s.losses+(won||draw?0:1)});
  }
  return [...results.values()].sort((a,b)=>a.playerId<b.playerId?-1:a.playerId>b.playerId?1:0); }
export function rankStandings(standings: readonly Standing[]): readonly Standing[] { return [...standings].sort((a,b)=>(b.wins*3+b.draws)-(a.wins*3+a.draws) || b.wins-a.wins || a.losses-b.losses || (a.playerId<b.playerId?-1:a.playerId>b.playerId?1:0)); }
