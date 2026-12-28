import type { Region, Player, Party, QueueEntry, Match, Standing, Lobby, LocalStore } from "./types.ts";
export function emptyLobby(): Lobby { throw new Error("not implemented"); }
export function validateLobby(lobby: Lobby): boolean { throw new Error("not implemented"); }
export function queueParty(lobby: Lobby, partyId: string, now: number): Lobby { throw new Error("not implemented"); }
export function formMatch(lobby: Lobby, id: string, teamSize: number, maxGap: number): Lobby { throw new Error("not implemented"); }
export function completeMatch(lobby: Lobby, id: string, winner: "A" | "B" | "draw"): Lobby { throw new Error("not implemented"); }
