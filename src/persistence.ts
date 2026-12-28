import { emptyLobby, validateLobby } from "./lobby.ts";
import type { Region, Player, Party, QueueEntry, Match, Standing, Lobby, LocalStore } from "./types.ts";
export function encodeLobby(lobby: Lobby): string { if (!validateLobby(lobby)) throw new RangeError("Invalid lobby");
  const canonical: Lobby = {
    players:lobby.players.map(({id,name,rating,region})=>({id,name,rating,region})),
    parties:lobby.parties.map(({id,leader,members})=>({id,leader,members})),
    queue:lobby.queue.map(({partyId,players,rating,region,joinedAt})=>({partyId,players,rating,region,joinedAt})),
    matches:lobby.matches.map(({id,teamA,teamB,region,status,ready,winner})=>({id,teamA,teamB,region,status,ready,...(winner===undefined?{}:{winner})})),
    standings:lobby.standings.map(({playerId,played,wins,draws,losses})=>({playerId,played,wins,draws,losses}))
  };
  return JSON.stringify({version:1,lobby:canonical}); }
export function decodeLobby(text: string): Lobby { const value:unknown = JSON.parse(text);
  if (typeof value !== "object" || value===null || Array.isArray(value) || !("version" in value) || value.version!==1 || !("lobby" in value) || Object.keys(value).length!==2 || !validateLobby(value.lobby as Lobby)) throw new RangeError("Invalid snapshot");
  return value.lobby as Lobby; }
export function saveLobby(store: LocalStore, lobby: Lobby): void { store.write(encodeLobby(lobby)); }
export function loadLobby(store: LocalStore): Lobby { const text = store.read(); return text===null ? emptyLobby() : decodeLobby(text); }
