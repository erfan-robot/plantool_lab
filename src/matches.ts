import type { Region, Player, Party, QueueEntry, Match, Standing, Lobby, LocalStore } from "./types.ts";
export function createMatch(id: string, teams: readonly [readonly QueueEntry[], readonly QueueEntry[]]): Match { throw new Error("not implemented"); }
export function confirmReady(match: Match, playerId: string): Match { throw new Error("not implemented"); }
export function startMatch(match: Match): Match { throw new Error("not implemented"); }
export function finishMatch(match: Match, winner: "A" | "B" | "draw"): Match { throw new Error("not implemented"); }
export function cancelMatch(match: Match): Match { throw new Error("not implemented"); }
