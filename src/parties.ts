import { validId } from "./players.ts";
import type { Region, Player, Party, QueueEntry, Match, Standing, Lobby, LocalStore } from "./types.ts";
export function createParty(id: string, leader: string, players: readonly Player[]): Party { if (!validId(id) || !players.some(p => p.id === leader)) throw new RangeError("Invalid party ID or leader"); return {id, leader, members:[leader]}; }
export function joinParty(party: Party, id: string, players: readonly Player[]): Party { const player = players.find(p => p.id === id); const leader = players.find(p => p.id === party.leader); if (!player || !leader || player.region !== leader.region || party.members.includes(id) || party.members.length >= 4 || party.members.some(m => players.find(p => p.id === m)?.region !== leader.region)) throw new RangeError("Cannot join party"); return {...party, members:[...party.members, id]}; }
export function leaveParty(party: Party, id: string): Party | null { if (!party.members.includes(id)) throw new RangeError("Unknown member"); const members = party.members.filter(m => m !== id); if (!members.length) return null; return {...party, members, leader: party.leader === id ? members[0] : party.leader}; }
export function validateParties(parties: readonly Party[], players: readonly Player[]): boolean { const ids = new Set<string>(), members = new Set<string>();
  for (const party of parties) {
    if (!validId(party.id) || ids.has(party.id) || !Array.isArray(party.members) || !party.members.length || party.members.length > 4 || !party.members.includes(party.leader)) return false;
    ids.add(party.id);
    const leader = players.find(p => p.id === party.leader);
    if (!leader) return false;
    for (const member of party.members) {
      const player = players.find(p => p.id === member);
      if (!player || player.region !== leader.region || members.has(member)) return false;
      members.add(member);
    }
  }
  return true; }
