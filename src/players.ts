import type { Region, Player, Party, QueueEntry, Match, Standing, Lobby, LocalStore } from "./types.ts";
export function validId(id: string): boolean { return typeof id === "string" && /^[a-z][a-z0-9_-]{0,31}$/.test(id) && !/[\r\n]$/.test(id); }
export function normalizeName(name: string): string { const normalized = name.trim().replace(/\s+/gu, " "); if (!normalized || [...normalized].length > 24) throw new RangeError("Invalid name"); return normalized; }
export function validatePlayer(player: Player): boolean {
  try {
    return player != null && validId(player.id) && typeof player.name === "string" &&
      normalizeName(player.name) === player.name && Number.isInteger(player.rating) &&
      player.rating >= 0 && player.rating <= 3000 && ["eu", "na", "asia"].includes(player.region);
  } catch { return false; }
}
export function addPlayer(players: readonly Player[], player: Player): readonly Player[] {
  if (!validatePlayer(player) || players.some(p => p.id === player.id)) throw new RangeError("Invalid or duplicate player");
  return [...players, player].sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
export function updateRating(players: readonly Player[], id: string, delta: number): readonly Player[] {
  if (!Number.isSafeInteger(delta) || !players.some(p => p.id === id)) throw new RangeError("Invalid delta or missing player");
  return players.map(p => p.id === id ? { ...p, rating: Math.min(3000, Math.max(0, p.rating + delta)) } : p);
}
