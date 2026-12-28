export type Region = "eu" | "na" | "asia";
export interface Player { readonly id: string; readonly name: string; readonly rating: number; readonly region: Region }
export interface Party { readonly id: string; readonly leader: string; readonly members: readonly string[] }
export interface QueueEntry { readonly partyId: string; readonly players: readonly string[]; readonly rating: number; readonly region: Region; readonly joinedAt: number }
export interface Match { readonly id: string; readonly teamA: readonly string[]; readonly teamB: readonly string[]; readonly region: Region; readonly status: "ready" | "active" | "finished" | "cancelled"; readonly ready: readonly string[]; readonly winner?: "A" | "B" | "draw" }
export interface Standing { readonly playerId: string; readonly played: number; readonly wins: number; readonly draws: number; readonly losses: number }
export interface Lobby { readonly players: readonly Player[]; readonly parties: readonly Party[]; readonly queue: readonly QueueEntry[]; readonly matches: readonly Match[]; readonly standings: readonly Standing[] }
export interface LocalStore { read(): string | null; write(value: string): void }
