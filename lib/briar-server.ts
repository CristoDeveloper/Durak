import { randomBytes, randomInt, randomUUID } from 'node:crypto'
import { advance, command, createField, tickMs, type Field, type Intent } from './briar'
import { plants, raiders } from './briar-roster'
import type { Account, Campaign, Listing, OnlineMode, Result, RoomView } from './briar-online'
import { ApiError, configured, sessionCookie } from './server'
import type { NextRequest } from 'next/server'

type Input = Record<string, unknown>
type Person = Account & { id: string }
type Participant = Person & { ready: boolean }
type Logged = { tick: number; seat: number; action: Intent; request: string }
type RoomBody = {
  mode: OnlineMode; size: number; visibility: RoomView['visibility']; status: RoomView['status']
  members: Participant[]; defender: number; start: number; match: string | null; checkpoint: Field | null
  trail: Logged[]; requests: string[]; forfeit: number | null
}
type Stored = { revision: number; body: RoomBody; seen: Record<string, number> }
const roomCode = /^BW[A-F0-9]{10}$/
const requestId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const grace = 65000

async function rpc<T>(op: string, args: Input = {}): Promise<T> {
  if (!configured()) throw new ApiError('offline', 503)
  const reply = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/briar_api`, {
    method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(7000),
    headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY!, 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret: process.env.DURAK_BRIDGE_SECRET, op, args }),
  })
  if (!reply.ok) throw new ApiError('offline', 503)
  return await reply.json() as T
}

function readIntent(raw: unknown): Intent {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new ApiError('badRequest')
  const { kind, row, col, type, uid } = raw as Input
  if (kind === 'collect' && typeof uid === 'number' && Number.isSafeInteger(uid) && uid > 0) return { kind, uid }
  if (typeof row !== 'number' || !Number.isInteger(row)) throw new ApiError('badRequest')
  if (kind === 'spawn' && typeof type === 'string' && Object.hasOwn(raiders,type)) return { kind, row, type: type as keyof typeof raiders }
  if (typeof col !== 'number' || !Number.isInteger(col)) throw new ApiError('badRequest')
  if (kind === 'remove') return { kind, row, col }
  if (kind === 'plant' && typeof type === 'string' && Object.hasOwn(plants,type)) return { kind, row, col, type: type as keyof typeof plants }
  throw new ApiError('badRequest')
}

function fieldAt(body: RoomBody, now: number) {
  if (!body.checkpoint) return null
  const field = structuredClone(body.checkpoint)
  for (const move of body.trail) {
    advance(field, move.tick)
    if (command(field,move.seat,move.action)) throw new Error('Divergent match history')
  }
  return advance(field, Math.min(field.tick + 720, Math.max(field.tick, Math.floor((now - body.start) / tickMs))))
}

function view(code: string, stored: Stored, seat: number, now: number, field: Field | null, issue?: string): RoomView {
  const { mode, status, size, visibility, defender, members, match, start, forfeit } = stored.body
  return { code, revision: stored.revision, seat, mode, status, size, visibility, defender, match, start,
    members: members.map(({ name, avatar, ready, id }, index) => ({ name, avatar, ready,
      online: index === seat || now - (stored.seen[id] ?? start) < 28000 })),
    field, serverTime: now, issue, forfeit }
}

function start(body: RoomBody, now: number) {
  body.start = now
  body.match = randomUUID()
  body.checkpoint = createField(body.mode,randomInt(0x100000000),1,body.members.length,body.defender)
  body.status = 'playing'
  body.trail = []
  body.requests = []
  body.forfeit = null
}

function archive(body: RoomBody, field: Field) {
  body.checkpoint = field
  body.trail = []
  body.status = 'ended'
  return body.members.map(({ id }, index) => {
    const outcome: Result['outcome'] = body.mode === 'coop' ? 'survived' :
      ((field.result === 'clear') === (index === body.defender)) ? 'win' : 'loss'
    return { id, outcome, summary: { ...field.players[index].stats, teamWave: field.wave } }
  })
}

async function inRoom(code: string, person: Person, op: string, input: Input): Promise<RoomView | null> {
  if (!roomCode.test(code)) throw new ApiError('missingRoom',404)
  for (let replay = 0; replay < 5; replay++) {
    const stored = await rpc<Stored | null>('room',{ code })
    if (!stored) throw new ApiError('missingRoom',404)
    const { body } = stored
    const now = Date.now()
    let seat = body.members.findIndex(member => member.id === person.id)
    if (op === 'join' && seat < 0 && body.status === 'lobby' && body.members.length < body.size) {
      seat = body.members.push({ ...person, ready: false }) - 1
    } else if (seat < 0) throw new ApiError(op === 'join' ? 'full' : 'missingRoom',404)
    else if (op === 'join') return view(code,stored,seat,now,fieldAt(body,body.status === 'ended' ? 0 : now))
    if (op === 'presence') {
      await rpc('presence',{ code, user: person.id })
      return null
    }
    let field = fieldAt(body,body.status === 'ended' ? 0 : now)
    let results: ReturnType<typeof archive> | undefined
    const nonce = typeof input.request === 'string' ? input.request : ''
    if (op === 'act' && body.requests.includes(nonce)) return view(code,stored,seat,now,field)
    if (body.status === 'playing' && field) {
      if (!field.result) {
        const absent = body.members.flatMap((member,index) =>
          index !== seat && now - Math.max(body.start,stored.seen[member.id] ?? 0) >= grace ? [index] : [])
        if (op === 'leave') absent.push(seat)
        if (body.mode === 'duel' && absent.length) {
          body.forfeit = absent[0]
          field.result = absent[0] === body.defender ? 'breach' : 'clear'
        } else if (body.mode === 'coop') {
          for (const index of absent) field.players[index].alive = false
          if (field.players.every(player => !player.alive)) field.result = 'eliminated'
        }
      }
      if (field.result) results = archive(body,field)
      else if (op === 'act') {
        if (!requestId.test(nonce)) throw new ApiError('badRequest')
        const action = readIntent(input.action)
        const issue = command(field,seat,action)
        if (issue) return view(code,stored,seat,now,field,issue)
        body.trail.push({ tick: field.tick, seat, action, request: nonce })
        body.requests = [...body.requests.slice(-127),nonce]
      } else if (op !== 'get' && op !== 'leave') throw new ApiError('badRequest')
      if (op === 'leave' || body.trail.length >= 16 || field.tick - body.checkpoint!.tick >= 200 ||
          body.checkpoint!.players.some((player,index) => player.alive && !field!.players[index].alive)) {
        body.checkpoint = field
        body.trail = []
      } else if (op === 'get' && !results) return view(code,stored,seat,now,field)
    } else if (op === 'get' || op === 'act') return view(code,stored,seat,now,field)
    else if (op === 'ready' && body.status === 'lobby') body.members[seat].ready = input.ready === true
    else if (op === 'start' && body.status === 'lobby' && seat === 0) {
      if (body.members.length !== body.size || body.members.some(member => !member.ready)) throw new ApiError('notReady')
      start(body,now)
      field = body.checkpoint
    } else if (op === 'rematch' && body.status === 'ended' && seat === 0) {
      body.defender = body.mode === 'duel' ? 1 - body.defender : 0
      body.status = 'lobby'
      body.members.forEach((member,index) => { member.ready = index === 0 })
      body.checkpoint = null
      body.trail = []
      body.forfeit = null
      field = null
    } else if (op === 'leave') {
      body.members.splice(seat,1)
      if (body.members[0]) body.members[0].ready = true
      if (!body.members.length) body.visibility = 'private'
      if (body.status === 'ended') {
        body.status = 'lobby'
        body.checkpoint = null
        body.trail = []
      }
    } else if (op !== 'join') throw new ApiError('badRequest')
    if (await rpc<boolean>('save',{ code, revision: stored.revision, body, ...(results ? { results } : {}) })) {
      if (op === 'leave') return null
      if (op === 'join') await rpc('presence',{ code, user: person.id })
      return view(code,{ ...stored, revision: stored.revision + 1 },seat,now,field)
    }
  }
  throw new ApiError('stale',409)
}

async function makeRoom(person: Person, input: Input, visibility: RoomView['visibility']) {
  const mode = input.mode
  if (mode !== 'duel' && mode !== 'coop') throw new ApiError('badRequest')
  const size = mode === 'duel' ? 2 : input.size === 3 ? 3 : 2
  const defender = mode === 'duel' ? visibility === 'public' ? randomInt(2) : input.role === 'raider' ? 1 : 0 : 0
  const body: RoomBody = { mode, size, visibility, status: 'lobby', members: [{ ...person, ready: true }],
    defender, match: null, start: 0, checkpoint: null, trail: [], requests: [], forfeit: null }
  for (let i = 0; i < 4; i++) {
    const code = 'BW' + randomBytes(5).toString('hex').toUpperCase()
    if (await rpc<boolean>('create',{ code, body })) {
      await rpc('presence',{ code, user: person.id })
      return view(code,{ body, revision: 0, seen: {} },0,Date.now(),null)
    }
  }
  throw new ApiError('offline',503)
}

export async function briarDispatch(request: NextRequest, input: Input) {
  const op = String(input.op)
  if (op === 'board') return rpc('board')
  const session = request.cookies.get(sessionCookie)?.value
  const person = session && /^[\w-]{43}$/.test(session) ? await rpc<Person | null>('who',{ session }) : null
  if (op === 'who') return person ? { name: person.name, avatar: person.avatar } : null
  if (!person) throw new ApiError('auth',401)
  if (op === 'stats') return rpc('stats',{ user: person.id })
  if (op === 'open') return rpc('open')
  if (op === 'campaign_read') return rpc('campaign_read',{ user: person.id })
  if (op !== 'get' && !await rpc<boolean>('rate',{ identity: `briar:${person.id}`, limit: 115 })) {
    throw new ApiError('rate',429)
  }
  if (op === 'campaign_write') {
    const save = input.save as Campaign | undefined
    if (!save || typeof save.at !== 'number' || !Number.isSafeInteger(save.at) || Math.abs(Date.now() - save.at) > 86400000 ||
        typeof save.level !== 'number' || !Number.isSafeInteger(save.level) || save.level < 1 ||
        (save.field !== null && (save.field?.mode !== 'campaign' || save.field.schema !== 1))) throw new ApiError('badRequest')
    return rpc('campaign_write',{ user: person.id, save })
  }
  if (op === 'create') return makeRoom(person,input,'private')
  if (op === 'match') {
    const size = input.mode === 'coop' && input.size === 3 ? 3 : 2
    const open = await rpc<Listing[]>('open')
    for (const row of open.filter(item => item.mode === input.mode && item.size === size && item.seats < size)) {
      try { return await inRoom(row.code,person,'join',{}) }
      catch (error) {
        if (!(error instanceof ApiError) || !['full','missingRoom','stale'].includes(error.code)) throw error
      }
    }
    return makeRoom(person,input,'public')
  }
  if (['get','join','ready','start','presence','act','rematch','leave'].includes(op)) {
    return inRoom(String(input.code).trim().toUpperCase(),person,op,input)
  }
  throw new ApiError('badRequest')
}
