import { validId } from "./players.ts";
import type { Region, Player, Party, QueueEntry, Match, Standing, Lobby, LocalStore } from "./types.ts";
export function createParty(id: string, leader: string, players: readonly Player[]): Party {
  if (!validId(id) || !players.some(p => p.id === leader)) throw new RangeError("Invalid party ID or leader");
  return { id, leader, members: [leader] };
}
export function joinParty(party: Party, id: string, players: readonly Player[]): Party {
  const leader = players.find(p => p.id === party.leader);
  const joining = players.find(p => p.id === id);
  if (!leader || !joining || party.members.includes(id) || party.members.length >= 4 ||
      joining.region !== leader.region || party.members.some(m => players.find(p => p.id === m)?.region !== leader.region)) {
    throw new RangeError("Invalid party membership");
  }
  return { ...party, members: [...party.members, id] };
}
export function leaveParty(party: Party, id: string): Party | null {
  if (!party.members.includes(id)) throw new RangeError("Not a member");
  const members = party.members.filter(m => m !== id);
  return members.length === 0 ? null : { ...party, members, leader: party.leader === id ? members[0] : party.leader };
}
export function validateParties(parties: readonly Party[], players: readonly Player[]): boolean {
  const ids = new Set<string>(), members = new Set<string>();
  const byId = new Map(players.map(p => [p.id, p]));
  for (const party of parties) {
    if (!party || !validId(party.id) || ids.has(party.id) || !Array.isArray(party.members) ||
        party.members.length < 1 || party.members.length > 4 || !party.members.includes(party.leader)) return false;
    ids.add(party.id);
    const leader = byId.get(party.leader);
    if (!leader) return false;
    for (const id of party.members) {
      const player = byId.get(id);
      if (!player || player.region !== leader.region || members.has(id)) return false;
      members.add(id);
    }
  }
  return true;
}
