import type { Region, Player, Party, QueueEntry, Match, Standing, Lobby, LocalStore } from "./types.ts";
export function validId(id: string): boolean { throw new Error("not implemented"); }
export function normalizeName(name: string): string { throw new Error("not implemented"); }
export function validatePlayer(player: Player): boolean { throw new Error("not implemented"); }
export function addPlayer(players: readonly Player[], player: Player): readonly Player[] { throw new Error("not implemented"); }
export function updateRating(players: readonly Player[], id: string, delta: number): readonly Player[] { throw new Error("not implemented"); }
