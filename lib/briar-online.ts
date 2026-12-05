import type { Field, Intent, Stats } from './briar'

export type OnlineMode = 'duel' | 'coop'
export type Member = { name: string; avatar: number; ready: boolean; online: boolean }
export type RoomView = {
  code: string; revision: number; seat: number; mode: OnlineMode; status: 'lobby' | 'playing' | 'ended'
  members: Member[]; size: number; visibility: 'private' | 'public'; defender: number; match: string | null
  field: Field | null; serverTime: number; start: number; issue?: string; forfeit: number | null
}
export type Listing = { code: string; mode: OnlineMode; size: number; seats: number; host: string }
export type Result = { mode: OnlineMode; outcome: 'win' | 'loss' | 'survived'; summary: Stats & { teamWave: number }; ended_at: string }
export type Score = { name: string; avatar: number; wins: number; wave: number }
export type Account = { name: string; avatar: number }
export type Campaign = {
  at: number; level: number; best: number; completed: number; plants: string[]; raiders: string[]
  stats: Stats; field: Field | null
}
export type MovePacket = { code: string; action: Intent; request: string }

export function newCampaign(): Campaign {
  return { at: 0, level: 1, best: 0, completed: 0, plants: [], raiders: [],
    stats: { kills: 0, damage: 0, collected: 0, planted: 0, survived: 0, wave: 0 }, field: null }
}

export function recordField(save: Campaign, field: Field): Campaign {
  const updated = { ...save, at: Date.now(), plants: [...new Set([...save.plants, ...field.discoveredPlants])],
    raiders: [...new Set([...save.raiders, ...field.encountered])], field }
  if (!field.result) return updated
  const won = field.result === 'clear'
  const stats = field.players[0].stats
  return { ...updated, level: won ? field.level + 1 : field.level, best: won ? Math.max(save.best,field.level) : save.best,
    completed: save.completed + 1,
    stats: { kills: save.stats.kills + stats.kills, damage: save.stats.damage + stats.damage,
      collected: save.stats.collected + stats.collected, planted: save.stats.planted + stats.planted,
      survived: save.stats.survived + stats.survived, wave: Math.max(save.stats.wave,field.wave) },
    field: null }
}
