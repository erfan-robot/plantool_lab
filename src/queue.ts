import type { Region, Player, Party, QueueEntry, Match, Standing, Lobby, LocalStore } from "./types.ts";
export function createEntry(party: Party, players: readonly Player[], joinedAt: number): QueueEntry { throw new Error("not implemented"); }
export function enqueue(queue: readonly QueueEntry[], entry: QueueEntry): readonly QueueEntry[] { throw new Error("not implemented"); }
export function dequeue(queue: readonly QueueEntry[], partyId: string): readonly QueueEntry[] { throw new Error("not implemented"); }
export function eligible(queue: readonly QueueEntry[], region: Region, rating: number, maxGap: number): readonly QueueEntry[] { throw new Error("not implemented"); }
export function selectTeams(queue: readonly QueueEntry[], teamSize: number, maxGap: number): readonly [readonly QueueEntry[], readonly QueueEntry[]] | null { throw new Error("not implemented"); }
