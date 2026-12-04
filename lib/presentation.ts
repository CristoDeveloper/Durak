import type { GameEvent } from './game.ts'

export const speeds = ['normal', 'fast', 'instant'] as const
export type AnimationSpeed = typeof speeds[number]
export const tempo: Record<AnimationSpeed, number> = { normal: 1, fast: 0.55, instant: 0 }

export function actionPace(event?: GameEvent) {
  if (event?.type === 'deal') return 420 + 168 * event.draws.length
  if (event?.type === 'resolve') return 710 + 36 * event.bout.cards.length + 28 * event.draws.reduce((sum, draw) => sum + draw.count, 0)
  return 340
}

export type TableSound = 'deal' | 'attack' | 'defend' | 'transfer' | 'take' | 'discard' | 'draw' | 'win' | 'loss'

export function soundsFor(event: GameEvent): TableSound[] {
  switch (event.type) {
    case 'deal': case 'attack': case 'defend': case 'transfer':
      return [event.type]
    case 'resolve':
      return [event.bout.collectedBy === null ? 'discard' : 'take', ...(event.draws.length ? ['draw' as const] : [])]
    default: return []
  }
}
