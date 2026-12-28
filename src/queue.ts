import { validateParties } from "./parties.ts";
import type { Region, Player, Party, QueueEntry, Match, Standing, Lobby, LocalStore } from "./types.ts";
export function createEntry(party: Party, players: readonly Player[], joinedAt: number): QueueEntry { if (!Number.isSafeInteger(joinedAt) || joinedAt < 0 || !validateParties([party], players)) throw new RangeError("Invalid party or timestamp");
  const members = party.members.map(id => players.find(p => p.id === id)!);
  return {partyId:party.id, players:[...party.members], rating:Math.round(members.reduce((sum,p)=>sum+p.rating,0)/members.length), region:members[0].region, joinedAt}; }
export function enqueue(queue: readonly QueueEntry[], entry: QueueEntry): readonly QueueEntry[] { if (queue.some(q => q.partyId === entry.partyId || q.players.some(p => entry.players.includes(p)))) throw new RangeError("Overlapping entry"); return [...queue, entry].sort((a,b) => a.joinedAt-b.joinedAt || (a.partyId < b.partyId ? -1 : a.partyId > b.partyId ? 1 : 0)); }
export function dequeue(queue: readonly QueueEntry[], partyId: string): readonly QueueEntry[] { return queue.filter(q => q.partyId !== partyId); }
export function eligible(queue: readonly QueueEntry[], region: Region, rating: number, maxGap: number): readonly QueueEntry[] { if (!Number.isInteger(maxGap) || maxGap < 0 || !Number.isInteger(rating) || rating < 0 || rating > 3000) throw new RangeError("Invalid gap or rating"); return queue.filter(q => q.region === region && Math.abs(q.rating-rating) <= maxGap); }
export function selectTeams(queue: readonly QueueEntry[], teamSize: number, maxGap: number): readonly [readonly QueueEntry[], readonly QueueEntry[]] | null { if (!Number.isInteger(teamSize) || teamSize < 1 || teamSize > 4 || !Number.isInteger(maxGap) || maxGap < 0) throw new RangeError("Invalid team size or gap");
  type Team = {entries: readonly QueueEntry[]; players: ReadonlySet<string>; parties: ReadonlySet<string>; region: Region; total: number};
  function* teams(start: number, entries: readonly QueueEntry[], players: ReadonlySet<string>, parties: ReadonlySet<string>, total: number): Generator<Team> {
    if (players.size === teamSize) {
      yield {entries, players, parties, region:entries[0].region, total};
      return;
    }
    for (let i=start;i<queue.length;i++) {
      const q=queue[i];
      if (!q.players.length || players.size+q.players.length>teamSize || parties.has(q.partyId) || (entries.length && q.region!==entries[0].region) || new Set(q.players).size !== q.players.length || q.players.some(p=>players.has(p))) continue;
      yield* teams(i+1, [...entries,q], new Set([...players,...q.players]), new Set([...parties,q.partyId]), total+q.rating*q.players.length);
    }
  }
  for (const a of teams(0,[],new Set(),new Set(),0)) {
    for (const b of teams(0,[],new Set(),new Set(),0)) {
      if (a.region===b.region && Math.abs(a.total-b.total)<=maxGap*teamSize && ![...b.players].some(p=>a.players.has(p)) && ![...b.parties].some(p=>a.parties.has(p))) return [a.entries,b.entries];
    }
  }
  return null; }
