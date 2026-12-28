import type { Region, Player, Party, QueueEntry, Match, Standing, Lobby, LocalStore } from "./types.ts";
export function encodeLobby(lobby: Lobby): string { throw new Error("not implemented"); }
export function decodeLobby(text: string): Lobby { throw new Error("not implemented"); }
export function saveLobby(store: LocalStore, lobby: Lobby): void { throw new Error("not implemented"); }
export function loadLobby(store: LocalStore): Lobby { throw new Error("not implemented"); }
