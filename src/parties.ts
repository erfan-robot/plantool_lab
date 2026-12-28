import type { Region, Player, Party, QueueEntry, Match, Standing, Lobby, LocalStore } from "./types.ts";
export function createParty(id: string, leader: string, players: readonly Player[]): Party { throw new Error("not implemented"); }
export function joinParty(party: Party, id: string, players: readonly Player[]): Party { throw new Error("not implemented"); }
export function leaveParty(party: Party, id: string): Party | null { throw new Error("not implemented"); }
export function validateParties(parties: readonly Party[], players: readonly Player[]): boolean { throw new Error("not implemented"); }
