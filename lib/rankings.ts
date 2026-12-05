import { arcadeGames } from './arcade-games'

export const rankingGames = arcadeGames.map(game => game.id)
export type RankedGame = typeof rankingGames[number]
export type RankingScope = 'global' | RankedGame
export const placementGames = 5
export const globalGames = 2
export const baseElo = 1200

export type TitleScore = { rating: number; games: number }
export type RankingRow = TitleScore & {
  rank: number | null
  name: string
  avatar: number
  wins?: number
  draws?: number
  losses?: number
  qualified?: number
  titles?: Partial<Record<RankedGame, TitleScore>>
}
export type Rankings = {
  rows: RankingRow[]
  me: RankingRow | null
  signedIn: boolean
  recent: { score: number; delta: number; rating: number; ended_at: string }[]
}

export function rankingPath(scope: RankingScope) {
  return scope === 'global' ? '/rankings' : '/rankings/' + scope
}

export function isRankedGame(value: string): value is RankedGame {
  return rankingGames.some(game => game === value)
}
