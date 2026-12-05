import { randomBytes, randomInt } from 'node:crypto'
import type { NextRequest } from 'next/server'
import { ApiError, configured, sessionCookie } from '../server'
import type { RoomView } from './online'
import { controls, createMatch, currentFen, finish, opposite, parseMove, playMove, settleClock, turn, variants, type Match, type TimeControl, type Variant } from './rules'

type Input = Record<string, unknown>
const codePattern = /^CH[A-F0-9]{10}$/
const errors: Record<string, number> = { auth: 401, missingRoom: 404, full: 409, stale: 409, collision: 409, rate: 429 }

async function rpc(session: string, op: string, args: Input): Promise<RoomView | null> {
  const response = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/chess_api`, {
    method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(7000),
    headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY!, 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret: process.env.DURAK_BRIDGE_SECRET, op, args: { ...args, session } }),
  })
  if (!response.ok) {
    const failure = await response.json().catch(() => null)
    console.error('Chess database operation failed', op, response.status, failure?.code)
    throw new ApiError('offline', 503)
  }
  const data = await response.json() as RoomView | { error: string } | null
  if (data && 'error' in data) throw new ApiError(data.error, errors[data.error] ?? 400)
  return data && { ...data, serverTime: Date.now() }
}

export function amend(room: RoomView, op: string, input: Input, now: number): Match {
  const match = settleClock(room.match, now)
  if (op === 'get' || match !== room.match) return match
  if (room.status !== 'playing' || match.result) throw new ApiError('finished', 409)
  if (input.revision !== room.revision) throw new ApiError('stale', 409)
  const { seat } = room
  const rules = variants[match.variant]
  if (op === 'resign') {
    const winner = opposite(seat)
    return finish(match, { winner: rules.canMate(currentFen(match), winner) ? winner : null, reason: 'resignation' }, now)
  }
  if (op === 'accept' && match.offer === opposite(seat)) {
    return finish(match, { winner: null, reason: 'agreement' }, now)
  }
  if (turn(match) !== seat) throw new ApiError('turn', 409)
  const move = parseMove(input.move)
  if (op === 'claim') {
    const result = input.move !== undefined && !move ? null : rules.claim(match, move ?? undefined)
    if (result) return finish(match, result, now)
  }
  if (op === 'move' && move) {
    const next = playMove(match, seat, move, now, input.offer === true)
    if (next) return next
  }
  throw new ApiError('illegal')
}

export async function chessDispatch(request: NextRequest, input: Input) {
  const session = request.cookies.get(sessionCookie)?.value
  if (!session || !/^[\w-]{43}$/.test(session)) throw new ApiError('auth', 401)
  if (!configured()) throw new ApiError('offline', 503)
  const op = String(input.op)
  if (op === 'create' || op === 'queue') {
    if (typeof input.variant !== 'string' || !Object.hasOwn(variants, input.variant) ||
        !controls.includes(input.control as TimeControl)) throw new ApiError('badRequest')
    const match = createMatch(input.variant as Variant, input.control as TimeControl, null)
    const seat = op === 'create' && (input.seat === 'w' || input.seat === 'b') ? input.seat : randomInt(2) ? 'w' : 'b'
    for (let attempt = 0; attempt < 3; attempt++) {
      const code = 'CH' + randomBytes(5).toString('hex').toUpperCase()
      try { return await rpc(session, op, { code, match, seat }) }
      catch (error) {
        if (!(error instanceof ApiError) || error.code !== 'collision') throw error
      }
    }
    throw new ApiError('offline', 503)
  }
  const code = String(input.code ?? '').trim().toUpperCase()
  if (!codePattern.test(code)) throw new ApiError('missingRoom', 404)
  if (op === 'join' || op === 'cancel') return rpc(session, op, { code })
  if (!['get', 'move', 'resign', 'accept', 'claim'].includes(op)) throw new ApiError('badRequest')
  const room = await rpc(session, 'read', { code })
  if (!room) throw new ApiError('missingRoom', 404)
  const next = amend(room, op, input, Date.now())
  if (next === room.match) return room
  try { return await rpc(session, 'save', { code, match: next, revision: room.revision }) }
  catch (error) {
    if (op === 'get' && error instanceof ApiError && error.code === 'stale') return rpc(session, 'read', { code })
    throw error
  }
}
