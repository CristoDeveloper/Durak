import { Chess, DEFAULT_POSITION, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'

export type Side = Color
export type Promotion = 'q' | 'r' | 'b' | 'n'
export type ChessMove = { from: Square; to: Square; promotion?: Promotion }
export type Ply = ChessMove & { san: string; fen: string }
export type Result = { winner: Side | null; reason: 'mate' | 'stalemate' | 'dead' | 'repetition' | 'move-limit' | 'agreement' | 'time' | 'resignation' }
export type TimeControl = (typeof controls)[number]
export const controls = ['3+2', '5+0', '10+5', '15+10'] as const
export const promotions: readonly Promotion[] = ['q', 'r', 'b', 'n']

// Variant adapters own the legal position, its replay format, and adjudication.
export interface Ruleset {
  initial: string
  play(fen: string, move: ChessMove): Ply | null
  legal(fen: string, square?: Square): Move[]
  position(fen: string): Chess
  result(match: Match): Result | null
  claim(match: Match, move?: ChessMove): Result | null
  canMate(fen: string, side: Side): boolean
}

export type Match = {
  variant: Variant
  initial: string
  history: Ply[]
  control: TimeControl
  clocks: Record<Side, number>
  since: number | null
  result: Result | null
  offer: Side | null
}

export function opposite(side: Side): Side { return side === 'w' ? 'b' : 'w' }
export function currentFen(match: Match) { return match.history.at(-1)?.fen ?? match.initial }
export function turn(match: Match): Side { return currentFen(match).split(' ')[1] === 'w' ? 'w' : 'b' }

function canMate(fen: string, side: Side) {
  const pieces = new Chess(fen).board().flat().filter(piece => piece !== null && piece.type !== 'k')
  const own = pieces.filter(piece => piece.color === side)
  const other = pieces.filter(piece => piece.color !== side)
  if (own.length === 0) return false
  if (own.some(piece => piece.type === 'p' || piece.type === 'r' || piece.type === 'q')) return true
  if (own.length === 1 && own[0].type === 'n') {
    return other.some(piece => piece.type !== 'q')
  }
  if (own.some(piece => piece.type === 'n')) return true
  const squareColor = (square: Square) => (square.charCodeAt(0) + square.charCodeAt(1)) % 2
  return pieces.some(piece => piece.type !== 'b' || squareColor(piece.square) !== squareColor(own[0].square))
}

const repetitionKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ')

function drawByCount(match: Match, fen: string, repetitions: number, plies: number): Result | null {
  const key = repetitionKey(fen)
  const seen = [match.initial, ...match.history.map(move => move.fen)]
    .reduce((count, position) => count + Number(repetitionKey(position) === key), 0)
  if (seen >= repetitions) return { winner: null, reason: 'repetition' }
  if (Number(fen.split(' ')[4]) >= plies) return { winner: null, reason: 'move-limit' }
  return null
}

const standard: Ruleset = {
  initial: DEFAULT_POSITION,
  position: fen => new Chess(fen),
  legal: (fen, square) => new Chess(fen).moves({ verbose: true, ...(square && { square }) }),
  play(fen, move) {
    const position = new Chess(fen)
    // An explicit choice is required for every promotion.
    if (!this.legal(fen, move.from).some(legal =>
      legal.to === move.to && legal.promotion === move.promotion)) return null
    const played = position.move(move)
    return { ...move, san: played.san, fen: position.fen() }
  },
  result(match) {
    const fen = currentFen(match)
    const position = this.position(fen)
    if (position.isCheckmate()) return { winner: opposite(position.turn()), reason: 'mate' }
    if (position.isStalemate()) return { winner: null, reason: 'stalemate' }
    if (!canMate(fen, 'w') && !canMate(fen, 'b')) return { winner: null, reason: 'dead' }
    return drawByCount(match, fen, 5, 150)
  },
  claim(match, move) {
    if (!move) return drawByCount(match, currentFen(match), 3, 100)
    const candidate = this.play(currentFen(match), move)
    if (!candidate) return null
    return drawByCount({ ...match, history: [...match.history, candidate] }, candidate.fen, 3, 100)
  },
  canMate,
}

export const variants = { standard } satisfies Record<string, Ruleset>
export type Variant = keyof typeof variants

export function createMatch(variant: Variant, control: TimeControl, since: number | null): Match {
  const initialMs = Number(control.split('+')[0]) * 60_000
  return { variant, initial: variants[variant].initial, history: [], control, clocks: { w: initialMs, b: initialMs }, since, result: null, offer: null }
}

export function clocksAt(match: Match, now: number) {
  const active = turn(match)
  return { ...match.clocks, [active]: Math.max(0, match.clocks[active] - (match.since === null ? 0 : Math.max(0, now - match.since))) }
}

export function finish(match: Match, result: Result, now: number): Match {
  return { ...match, clocks: clocksAt(match, now), since: null, offer: null, result }
}

export function settleClock(match: Match, now: number): Match {
  const active = turn(match)
  if (match.result || match.since === null || clocksAt(match, now)[active] > 0) return match
  const opponent = opposite(active)
  const winner = variants[match.variant].canMate(currentFen(match), opponent) ? opponent : null
  return finish(match, { winner, reason: 'time' }, now)
}

export function playMove(match: Match, side: Side, move: ChessMove, now: number, offer = false): Match | null {
  if (match.result || match.since === null || turn(match) !== side) return null
  const timed = settleClock(match, now)
  if (timed.result) return timed
  const rules = variants[match.variant]
  const ply = rules.play(currentFen(match), move)
  if (!ply) return null
  const clocks = clocksAt(match, now)
  clocks[side] += Number(match.control.split('+')[1]) * 1000
  const next = { ...match, history: [...match.history, ply], clocks, since: Math.max(now, match.since), offer: offer ? side : null }
  const result = rules.result(next)
  return result ? finish(next, result, now) : next
}

export function isBoardSquare(value: unknown): value is Square {
  return typeof value === 'string' && /^[a-h][1-8]$/.test(value)
}

export function parseMove(value: unknown): ChessMove | null {
  if (!value || typeof value !== 'object') return null
  const { from, to, promotion } = value as Record<string, unknown>
  if (!isBoardSquare(from) || !isBoardSquare(to)) return null
  if (promotion === undefined) return { from, to }
  return promotions.includes(promotion as Promotion) ? { from, to, promotion: promotion as Promotion } : null
}

export const pieceNames: Record<PieceSymbol, string> = { p: 'pawn', r: 'rook', n: 'knight', b: 'bishop', q: 'queen', k: 'king' }
