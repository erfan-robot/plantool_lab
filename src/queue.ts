import { validateParties } from "./parties.ts";
import type { Region, Player, Party, QueueEntry, Match, Standing, Lobby, LocalStore } from "./types.ts";
export function createEntry(party: Party, players: readonly Player[], joinedAt: number): QueueEntry {
  if (!validateParties([party], players) || !Number.isSafeInteger(joinedAt) || joinedAt < 0) throw new RangeError("Invalid party or time");
  const members = party.members.map(id => players.find(p => p.id === id)!);
  return { partyId: party.id, players: [...party.members], rating: Math.round(members.reduce((sum,p) => sum + p.rating, 0) / members.length), region: members[0].region, joinedAt };
}
function compareEntries(a: QueueEntry, b: QueueEntry): number {
  return a.joinedAt - b.joinedAt || (a.partyId < b.partyId ? -1 : a.partyId > b.partyId ? 1 : 0);
}
export function enqueue(queue: readonly QueueEntry[], entry: QueueEntry): readonly QueueEntry[] {
  if (queue.some(e => e.partyId === entry.partyId || e.players.some(id => entry.players.includes(id)))) throw new RangeError("Overlapping entry");
  return [...queue, entry].sort(compareEntries);
}
export function dequeue(queue: readonly QueueEntry[], partyId: string): readonly QueueEntry[] {
  return queue.filter(e => e.partyId !== partyId);
}
export function eligible(queue: readonly QueueEntry[], region: Region, rating: number, maxGap: number): readonly QueueEntry[] {
  if (!Number.isInteger(maxGap) || maxGap < 0 || !Number.isInteger(rating) || rating < 0 || rating > 3000) throw new RangeError("Invalid rating or gap");
  return queue.filter(e => e.region === region && Math.abs(e.rating - rating) <= maxGap);
}
export function selectTeams(queue: readonly QueueEntry[], teamSize: number, maxGap: number): readonly [readonly QueueEntry[], readonly QueueEntry[]] | null {
  if (!Number.isInteger(teamSize) || teamSize < 1 || teamSize > 4 || !Number.isInteger(maxGap) || maxGap < 0) throw new RangeError("Invalid team size or gap");
  interface Team { entries: readonly QueueEntry[]; players: ReadonlySet<string>; parties: ReadonlySet<string>; rating: number; region: Region }
  const teams: Team[] = [];
  function visit(start: number, entries: readonly QueueEntry[], players: ReadonlySet<string>, parties: ReadonlySet<string>, sum: number, region?: Region): void {
    if (players.size === teamSize && region !== undefined) {
      teams.push({ entries, players, parties, rating: sum / teamSize, region });
      return;
    }
    for (let i = start; i < queue.length; i++) {
      const e = queue[i], n = e.players.length;
      if (n === 0 || players.size + n > teamSize || (region !== undefined && region !== e.region) ||
          parties.has(e.partyId) || new Set(e.players).size !== n || e.players.some(p => players.has(p))) continue;
      visit(i + 1, [...entries, e], new Set([...players, ...e.players]), new Set([...parties, e.partyId]), sum + e.rating * n, e.region);
    }
  }
  visit(0, [], new Set(), new Set(), 0);
  for (let a = 0; a < teams.length; a++) {
    for (let b = a + 1; b < teams.length; b++) {
      const left = teams[a], right = teams[b];
      if (left.region === right.region && Math.abs(left.rating - right.rating) <= maxGap &&
          [...left.players].every(p => !right.players.has(p)) && [...left.parties].every(p => !right.parties.has(p))) {
        return [left.entries, right.entries];
      }
    }
  }
  return null;
}
