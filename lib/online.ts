import type { Level } from './bot'
import type { Mode, View } from './game'

export type Member = { name: string; avatar: number; ready: boolean; bot?: Level }
export type RoomSettings = { mode: Mode; size: number; timer: number; visibility: 'public' | 'private'; bots: boolean; level: Level }
export type RoomView = RoomSettings & {
  code: string; status: 'lobby' | 'playing' | 'ended'; version: number
  members: Member[]; seat: number; deadline: number | null
  game: View | null; matchId: string | null; emote?: { seat: number; kind: string; at: number }
}
export type Listing = { code: string; mode: Mode; size: number; seats: number; host: string; timer: number }
export type Stats = { matches: number; wins: number; losses: number }
export type Profile = {
  name: string; avatar: number; rating: number; classic: Stats; transfer: Stats; streak: number
  history: { mode: Mode; outcome: 'win' | 'loss' | 'draw'; ended_at: string; ranked: boolean; rating_delta: number }[]
}
export type Leader = { name: string; avatar: number; rating: number; wins: number }
export const timerOptions = [0, 15, 30, 45, 60, 90]
export const emotes = ['hello', 'nice', 'think', 'gg'] as const
