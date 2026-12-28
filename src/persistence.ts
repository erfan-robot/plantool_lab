import { validateLobby, emptyLobby } from "./lobby.ts";
import type { Region, Player, Party, QueueEntry, Match, Standing, Lobby, LocalStore } from "./types.ts";
export function encodeLobby(lobby: Lobby): string {
  if (!validateLobby(lobby)) throw new RangeError("Invalid lobby");
  const { players, parties, queue, matches, standings } = lobby;
  return JSON.stringify({ version: 1, lobby: {
    players: players.map(({ id, name, rating, region }) => ({ id, name, rating, region })),
    parties: parties.map(({ id, leader, members }) => ({ id, leader, members })),
    queue: queue.map(({ partyId, players, rating, region, joinedAt }) => ({ partyId, players, rating, region, joinedAt })),
    matches: matches.map(({ id, teamA, teamB, region, status, ready, winner }) => ({ id, teamA, teamB, region, status, ready, winner })),
    standings: standings.map(({ playerId, played, wins, draws, losses }) => ({ playerId, played, wins, draws, losses })),
  }});
}
export function decodeLobby(text: string): Lobby {
  const snapshot = JSON.parse(text);
  if (!snapshot || Array.isArray(snapshot) || typeof snapshot !== "object" || snapshot.version !== 1 ||
      Object.keys(snapshot).length !== 2 || !Object.hasOwn(snapshot, "lobby") || !validateLobby(snapshot.lobby)) {
    throw new RangeError("Invalid snapshot");
  }
  return snapshot.lobby;
}
export function saveLobby(store: LocalStore, lobby: Lobby): void {
  const text = encodeLobby(lobby);
  store.write(text);
}
export function loadLobby(store: LocalStore): Lobby {
  const text = store.read();
  return text === null ? emptyLobby() : decodeLobby(text);
}
