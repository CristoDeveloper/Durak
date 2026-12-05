import { describe, expect, it } from 'vitest'
import { amend } from '../lib/chess/server'
import { createMatch, playMove, settleClock, turn, variants, type ChessMove, type Match } from '../lib/chess/rules'
import type { RoomView } from '../lib/chess/online'

const rules = variants.standard

function position(initial?: string): Match {
  const match = createMatch('standard', '3+2', 1000)
  return initial ? { ...match, initial } : match
}

function play(match: Match, moves: ChessMove[]) {
  return moves.reduce((previous, move, index) => {
    const next = playMove(previous, turn(previous), move, 1500 + index * 500)
    expect(next).not.toBeNull()
    return next!
  }, match)
}

describe('standard rules', () => {
  it('updates clocks and rejects out-of-turn and illegal play', () => {
    const match = position()
    expect(playMove(match, 'b', { from: 'e7', to: 'e5' }, 1200)).toBeNull()
    expect(playMove(match, 'w', { from: 'e2', to: 'e5' }, 1200)).toBeNull()
    const next = play(match, [{ from: 'e2', to: 'e4' }])
    expect(next.clocks).toEqual({ w: 181500, b: 180000 })
    expect(turn(next)).toBe('b')
    expect(next.history[0].san).toBe('e4')
    expect(settleClock(next, 181500).result).toEqual({ winner: 'w', reason: 'time' })
  })

  it('rejects castling through check and legalizes castling when clear', () => {
    const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'
    expect(rules.play(fen, { from: 'e1', to: 'g1' })?.san).toBe('O-O')
    expect(rules.play('r3k2r/8/8/8/2b5/8/8/R3K2R w KQkq - 0 1', { from: 'e1', to: 'g1' })).toBeNull()
  })

  it('allows en passant for one move and requires an explicit promotion piece', () => {
    let match = play(position(), [
      { from: 'e2', to: 'e4' }, { from: 'a7', to: 'a6' }, { from: 'e4', to: 'e5' }, { from: 'd7', to: 'd5' },
    ])
    expect(rules.play(match.history.at(-1)!.fen, { from: 'e5', to: 'd6' })?.san).toBe('exd6')
    match = play(match, [{ from: 'h2', to: 'h3' }, { from: 'a6', to: 'a5' }])
    expect(rules.play(match.history.at(-1)!.fen, { from: 'e5', to: 'd6' })).toBeNull()
    const fen = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1'
    expect(rules.play(fen, { from: 'a7', to: 'a8' })).toBeNull()
    expect(rules.legal(fen, 'a7').map(move => move.promotion).sort()).toEqual(['b', 'n', 'q', 'r'])
  })

  it('distinguishes drawn positions, mate, and a flag with insufficient mating material', () => {
    const mate = play(position(), [
      { from: 'f2', to: 'f3' }, { from: 'e7', to: 'e5' }, { from: 'g2', to: 'g4' }, { from: 'd8', to: 'h4' },
    ])
    expect(mate.result).toEqual({ winner: 'b', reason: 'mate' })
    expect(rules.result(position('k7/8/1QK5/8/8/8/8/8 b - - 0 1'))?.reason).toBe('stalemate')
    expect(rules.result(position('4k3/8/8/8/8/8/8/2B1K3 w - - 0 1'))?.reason).toBe('dead')
    expect(settleClock(position('4k3/8/8/8/8/8/8/2R1K3 w - - 0 1'), 181000).result).toEqual({
      winner: null, reason: 'time',
    })
    expect(rules.canMate('4k3/8/8/8/8/8/8/1NN1K3 w - - 0 1', 'w')).toBe(true)
  })

  it('proves a dead position when the kings cannot break a pawn wall', () => {
    const sealed = '7k/8/8/p1p1p1p1/P1P1P1P1/8/8/7K w - - 0 1'
    const open = '7k/8/8/p1p1p3/P1P1P1P1/8/8/7K w - - 0 1'
    expect(rules.result(position(sealed))).toEqual({ winner: null, reason: 'dead' })
    expect(rules.result(position(open))).toBeNull()
  })

  it('separates threefold and 50-move claims from fivefold and 75-move draws', () => {
    const cycle: ChessMove[] = [
      { from: 'g1', to: 'f3' }, { from: 'g8', to: 'f6' }, { from: 'f3', to: 'g1' }, { from: 'f6', to: 'g8' },
    ]
    const prior = play(position(), [...cycle, ...cycle.slice(0, 3)])
    expect(rules.claim(prior, cycle[3])?.reason).toBe('repetition')
    const third = play(position(), [...cycle, ...cycle])
    expect(third.result).toBeNull()
    expect(rules.claim(third)?.reason).toBe('repetition')
    expect(play(position(), [...cycle, ...cycle, ...cycle, ...cycle]).result?.reason).toBe('repetition')
    const fen = '4k3/8/8/8/8/8/8/R3K3 w - -'
    const move = { from: 'a1', to: 'a2' } as const
    expect(rules.claim(position(fen + ' 99 50'), move)?.reason).toBe('move-limit')
    expect(play(position(fen + ' 99 50'), [move]).result).toBeNull()
    expect(play(position(fen + ' 149 75'), [move]).result?.reason).toBe('move-limit')
    expect(play(position('7k/8/5KQ1/8/8/8/8/8 w - - 149 75'), [{ from: 'g6', to: 'g7' }]).result?.reason).toBe('mate')
  })
})

describe('online match authorization', () => {
  const room: RoomView = { code: 'CH1234567890', revision: 3, visibility: 'private', status: 'playing', seat: 'w',
    players: { w: 'White player', b: 'Black player' }, match: position(), serverTime: 1000 }
  const input = { revision: 3, move: { from: 'e2', to: 'e4' }, offer: true }
  it('guards the revision, checks turn, and transmits draw offers with moves', () => {
    expect(() => amend(room, 'move', { ...input, revision: 2 }, 1500)).toThrow('stale')
    expect(() => amend({ ...room, seat: 'b' }, 'move', input, 1500)).toThrow('turn')
    const offered = amend(room, 'move', input, 1500)
    expect(offered.offer).toBe('w')
    const agreed = amend({ ...room, match: offered, seat: 'b' }, 'accept', { revision: 3 }, 1800)
    expect(agreed.result).toEqual({ winner: null, reason: 'agreement' })
  })
})
