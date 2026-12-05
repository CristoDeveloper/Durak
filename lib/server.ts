import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto'
import { chooseMove, levels } from './bot'
import { actionPace } from './presentation'
import { allCards, createGame, forfeit, legalActions, play, publicView, shuffle, type Action, type Game } from './game'
import { emotes, timerOptions, type Listing, type Member, type Profile, type RoomSettings, type RoomView } from './online'
import type { NextRequest } from 'next/server'

const sessionCookie = 'durak_session'
const codePattern = /^[A-F0-9]{12}$/
const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
type Input = Record<string, unknown>
type Seat = Member & { id: string }
type Room = RoomSettings & {
  status: RoomView['status']; members: Seat[]; game: Game | null; matchId: string | null
  deadline: number | null; botAt: number | null; requests: string[]; emote?: RoomView['emote']
}
type Stored = { version: number; body: Room }
type Output = { data: unknown; session?: string }
export class ApiError extends Error {
  constructor(public code: string, public status = 400) { super(code) }
}

export const configured = () => Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY && process.env.DURAK_BRIDGE_SECRET)

async function db<T>(op: string, args: Input = {}): Promise<T> {
  if (!configured()) throw new ApiError('offline', 503)
  const response = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/durak_api`, {
    method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(8000),
    headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY!, 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret: process.env.DURAK_BRIDGE_SECRET, op, args }),
  })
  if (!response.ok) {
    const failure = await response.json().catch(() => null)
    if (failure?.code === '23505') throw new ApiError('nameTaken', 409)
    console.error('Durak database operation failed', op, response.status, failure?.code)
    throw new ApiError('offline', 503)
  }
  return await response.json() as T
}

async function limit(identity: string, max: number) {
  const hashed = createHash('sha256').update(identity).digest('hex')
  if (!await db<boolean>('rate', { identity: hashed, limit: max })) throw new ApiError('rate', 429)
}

function setting(input: Input): RoomSettings {
  const { mode, size, timer, visibility, level, bots } = input
  if ((mode !== 'classic' && mode !== 'transfer') || typeof size !== 'number' ||
      !Number.isInteger(size) || size < 2 || size > 6 || typeof timer !== 'number' ||
      !timerOptions.includes(timer) || (visibility !== 'private' && visibility !== 'public') ||
      typeof level !== 'string' || !levels.includes(level as RoomSettings['level']) || typeof bots !== 'boolean') {
    throw new ApiError('badRequest')
  }
  return { mode, size, timer, visibility, level: level as RoomSettings['level'], bots }
}

function redacted(code: string, version: number, room: Room, me: number): RoomView {
  if (me < 0) throw new ApiError('missingRoom', 404)
  return {
    code, version, status: room.status, seat: me, deadline: room.deadline, matchId: room.matchId,
    members: room.members.map(({ name, avatar, ready, bot }) => ({ name, avatar, ready, bot })), emote: room.emote,
    mode: room.mode, size: room.size, timer: room.timer, visibility: room.visibility, bots: room.bots, level: room.level,
    game: room.game ? publicView(room.game, me) : null,
  }
}

function move(input: unknown): Action {
  const action = input as Input | null
  if (!action || typeof action !== 'object') throw new ApiError('illegal')
  const { type, cards, card, target } = action
  if ((type === 'attack' || type === 'transfer') && Array.isArray(cards) &&
      cards.length >= 1 && cards.length <= (type === 'transfer' ? 4 : 6) &&
      cards.every(c => allCards.includes(c))) return { type, cards }
  if (type === 'defend' && typeof card === 'string' && allCards.includes(card as never) &&
      typeof target === 'number' && Number.isInteger(target) && target >= 0 && target <= 5) {
    return { type, card: card as (typeof allCards)[number], target }
  }
  if (type === 'pass' || type === 'take' || type === 'swap') return { type }
  throw new ApiError('illegal')
}

function queue(room: Room) {
  const g = room.game
  const now = Date.now()
  room.deadline = g && !g.result && room.timer ? now + room.timer * 1000 : null
  room.botAt = g && !g.result && room.members[g.turn].bot ? now + actionPace(g.events?.at(-1)) + randomInt(260, 590) : null
  if (g?.result) room.status = 'ended'
}

function openMatch(room: Room) {
  if (room.members.length > room.size || room.members.some((m, i) => i !== 0 && !m.ready)) throw new ApiError('notReady')
  if (!room.bots && room.members.length !== room.size) throw new ApiError('notReady')
  const previous = room.game?.result?.reason === 'cards' ? room.game.result.loser ?? undefined : undefined
  while (room.members.length < room.size) {
    const i = room.members.length
    room.members.push({ id: `bot${i}`, name: `Bot ${i}`, avatar: i, bot: room.level, ready: true })
  }
  room.game = createGame(room.members.length, room.mode, shuffle(allCards, randomInt), previous)
  room.status = 'playing'
  room.matchId = randomUUID()
  room.requests = []
  queue(room)
}

function advance(room: Room): Action | undefined {
  const g = room.game
  if (!g || g.result) return undefined
  const bot = room.members[g.turn].bot
  const now = Date.now()
  let action: Action | undefined
  if (bot && room.botAt !== null && room.botAt <= now) action = chooseMove(publicView(g, g.turn), bot)
  else if (room.deadline !== null && room.deadline <= now) {
    if (g.stage === 'defend') action = { type: 'take' }
    else if (g.stage === 'throw' || g.stage === 'pickup') action = { type: 'pass' }
    else action = legalActions(g, g.turn).find(a => a.type === 'attack')
  }
  if (action) {
    room.game = play(g, g.turn, action)
    queue(room)
  }
  return action
}

async function save(code: string, stored: Stored, id: string, event?: Action | { type: string }, requestId: string = randomUUID()) {
  const room = stored.body
  const args: Input = { code, version: stored.version, body: room, user: id }
  if (event) Object.assign(args, { event, requestId })
  if (room.game?.result) {
    const loser = room.game.result.loser
    args.result = {
      ranked: room.visibility === 'public' && room.members.every(member => !member.bot),
      players: room.members.flatMap((m, i) => m.bot ? [] : [{
        id: m.id,
        outcome: loser === null ? 'draw' : loser === i ? 'loss' : 'win',
      }]),
    }
  }
  return db<boolean>('save', args)
}

async function inRoom(code: string, id: string, op: string, input: Input): Promise<RoomView | null> {
  if (!codePattern.test(code)) throw new ApiError('missingRoom', 404)
  const requestId = typeof input.requestId === 'string' && uuidPattern.test(input.requestId) ? input.requestId : undefined
  for (let attempt = 0; attempt < 4; attempt++) {
    const stored = await db<Stored | null>('room', { code })
    if (!stored) throw new ApiError('missingRoom', 404)
    const room = stored.body
    let me = room.members.findIndex(member => member.id === id)
    if (op === 'join' && me < 0) {
      if (room.status !== 'lobby' || room.members.length >= room.size) throw new ApiError('full', 409)
      const profile = await db<Profile>('profile', { user: id })
      if (!profile) throw new ApiError('auth', 401)
      me = room.members.push({ id, name: profile.name, avatar: profile.avatar, ready: false }) - 1
      if (await save(code, stored, id)) return redacted(code, stored.version + 1, room, me)
      continue
    }
    if (me < 0) throw new ApiError('missingRoom', 404)
    if (requestId && room.requests.includes(requestId)) return redacted(code, stored.version, room, me)
    if (op !== 'join' && op !== 'get' && room.game && op === 'action' && input.version !== stored.version)
      throw new ApiError('stale', 409)
    let event: Action | { type: string } | undefined
    if (op === 'get' || op === 'join') {
      event = advance(room)
      if (!event) return redacted(code, stored.version, room, me)
    } else if (op === 'ready' && room.status === 'lobby') {
      room.members[me].ready = input.ready === true
    } else if ((op === 'start' && room.status === 'lobby') || (op === 'rematch' && room.status === 'ended')) {
      if (me !== 0) throw new ApiError('forbidden', 403)
      openMatch(room)
    } else if (op === 'leave') {
      if (room.status === 'playing' && room.game) {
        room.game = forfeit(room.game, me)
        queue(room)
        event = { type: 'forfeit' }
      } else {
        room.members.splice(me, 1)
        if (room.status === 'ended') {
          room.game = null
          room.matchId = null
          room.status = 'lobby'
          room.members = room.members.filter(m => !m.bot).map(m => ({ ...m, ready: false }))
        }
        if (room.members.length === 0) room.visibility = 'private'
        if (await save(code, stored, id)) return null
        continue
      }
    } else if (op === 'emote' && emotes.some(kind => kind === input.kind)) {
      if (room.emote?.seat === me && Date.now() - room.emote.at < 2800) throw new ApiError('rate', 429)
      room.emote = { seat: me, kind: String(input.kind), at: Date.now() }
    } else if (op === 'action' && room.status === 'playing' && room.game) {
      if (!requestId || input.version !== stored.version) throw new ApiError('stale', 409)
      const expired = room.deadline !== null && room.deadline <= Date.now()
      event = expired ? advance(room) : move(input.action)
      if (!expired) {
        try { room.game = play(room.game, me, event as Action) } catch { throw new ApiError('illegal') }
        if (event?.type !== 'swap') queue(room)
      }
      room.requests = [...room.requests.slice(-63), requestId]
    } else throw new ApiError('badRequest')
    if (await save(code, stored, id, event, requestId)) {
      return op === 'leave' ? null : redacted(code, stored.version + 1, room, me)
    }
  }
  throw new ApiError('stale', 409)
}

async function makeRoom(input: Input, id: string) {
  const settings = setting(input)
  const profile = await db<Profile>('profile', { user: id })
  if (!profile) throw new ApiError('auth', 401)
  const body: Room = {
    ...settings, status: 'lobby', members: [{ id, name: profile.name, avatar: profile.avatar, ready: true }],
    game: null, matchId: null, deadline: null, botAt: null, requests: [],
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    const code = randomBytes(6).toString('hex').toUpperCase()
    if (await db<boolean>('create', { code, body })) return redacted(code, 0, body, 0)
  }
  throw new ApiError('offline', 503)
}

export async function dispatch(request: NextRequest, input: Input): Promise<Output> {
  const op = String(input.op)
  const session = request.cookies.get(sessionCookie)?.value
  const ip = request.headers.get('x-vercel-forwarded-for')?.split(',')[0] || 'local'
  if (op === 'status') return { data: configured() }
  if (op === 'login' || op === 'register') {
    const { name, password } = input
    if (typeof name !== 'string' || !/^[\p{L}\p{N}_-]{2,24}$/u.test(name) ||
        typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72 ||
        password.includes('\0')) throw new ApiError('credentials')
    await limit(`auth-ip:${ip}`, 15)
    await limit(`auth-user:${name.toLowerCase()}`, 8)
    const token = randomBytes(32).toString('base64url')
    const id = await db<string | null>(op, { login: name, password, session: token })
    if (!id) throw new ApiError(op === 'register' ? 'nameTaken' : 'loginFailed', 401)
    return { data: await db('profile', { user: id }), session: token }
  }
  if (op === 'logout') {
    if (session) await db('logout', { session })
    return { data: true, session: '' }
  }
  if (op === 'rooms' || op === 'leaderboard') {
    await limit(`browse:${ip}`, 100)
    return { data: await db(op) }
  }
  const id = session && /^[\w-]{43}$/.test(session) ? await db<string | null>('user', { session }) : null
  if (op === 'profile') return { data: id ? await db('profile', { user: id }) : null }
  if (!id) throw new ApiError('auth', 401)
  if (op !== 'get') await limit(`account:${id}`, 90)
  else await limit(`poll:${id}`, 150)
  if (op === 'profile_write') {
    const { name, avatar } = input
    if (typeof name !== 'string' || !/^[\p{L}\p{N}_-]{2,24}$/u.test(name) ||
        typeof avatar !== 'number' || !Number.isInteger(avatar) || avatar < 0 || avatar > 5) throw new ApiError('badRequest')
    await db(op, { user: id, name, avatar })
    return { data: await db('profile', { user: id }) }
  }
  if (op === 'create') return { data: await makeRoom(input, id) }
  if (op === 'match') {
    const settings = setting(input)
    const rooms = await db<Listing[]>('rooms')
    for (const room of rooms.filter(candidate => candidate.mode === settings.mode && candidate.seats < candidate.size)) {
      try { return { data: await inRoom(room.code, id, 'join', {}) } } catch (error) {
        if (!(error instanceof ApiError) || !['full', 'missingRoom', 'stale'].includes(error.code)) throw error
      }
    }
    return { data: await makeRoom({ ...settings, visibility: 'public', bots: false }, id) }
  }
  if (['get', 'join', 'start', 'rematch', 'ready', 'leave', 'action', 'emote'].includes(op)) {
    return { data: await inRoom(String(input.code).toUpperCase(), id, op, input) }
  }
  throw new ApiError('badRequest')
}

export { sessionCookie }
