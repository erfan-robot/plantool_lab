import type { Region, Player, Party, QueueEntry, Match, Standing, Lobby, LocalStore } from "./types.ts";
export function emptyStanding(id: string): Standing { throw new Error("not implemented"); }
export function applyResult(standings: readonly Standing[], match: Match): readonly Standing[] { throw new Error("not implemented"); }
export function rankStandings(standings: readonly Standing[]): readonly Standing[] { throw new Error("not implemented"); }
