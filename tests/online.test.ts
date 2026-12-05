import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import { expect, test, vi } from 'vitest'
import { POST } from '../app/api/durak/route'
import { chooseMove } from '../lib/bot'
import type { RoomView } from '../lib/online'

const enabled = process.env.DURAK_TEST_ONLINE === '1'
const tag = process.env.DURAK_TEST_TAG ?? 'LocalCheck'

function player() {
  let cookie = ''
  return async function call<T>(op: string, fields: object = {}): Promise<T> {
    const response = await POST(new NextRequest('https://durak.test/api/durak', {
      method:'POST', headers:{ 'Content-Type':'application/json', Cookie:cookie },
      body:JSON.stringify({ ...fields, op }),
    }))
    const body = await response.json() as { data: T; error?: string }
    expect(response.ok, `${op}: ${response.status} ${body.error ?? ''}`).toBe(true)
    const session = response.cookies.get('durak_session')
    if (session) cookie = `durak_session=${session.value}`
    return body.data
  }
}

for (const mode of ['classic', 'transfer'] as const) {
  for (const bots of [false, true]) {
    test.skipIf(!enabled)(`complete ${mode} match against ${bots ? 'a bot' : 'another player'}`, async () => {
      const users = bots ? [player()] : [player(),player()]
      const name = `${tag}${randomUUID().slice(0,7)}`
      await Promise.all(users.map((call,seat)=>call('register',{ name:name+seat,password:randomUUID() })))
      const { code } = await users[0]<RoomView>('create',{mode,size:2,timer:0,visibility:'private',bots,level:'normal'})
      if (!bots) {
        await users[1]('join',{code})
        await users[1]('ready',{code,ready:true})
      }
      let virtualTime = Date.now()
      const clock = vi.spyOn(Date,'now').mockImplementation(()=>virtualTime)
      try {
        let room = await users[0]<RoomView>('start',{code})
        for (let step=0; step<180&&!room.game?.result; step++) {
          expect(room.game).not.toBeNull()
          const seat = room.game!.turn
          if (bots && seat===1) {
            virtualTime += 5000
            room = await users[0]<RoomView>('get',{code})
            continue
          }
          const call = users[seat]
          if (room.seat!==seat) room = await call<RoomView>('get',{code})
          for (const event of room.game!.events ?? []) if ('draws' in event)
            expect(event.draws.every(draw=>draw.seat===seat || !('cards' in draw))).toBe(true)
          const before = room.game!
          const adding = before.stage === 'throw' || before.stage === 'pickup'
          const batch = adding ? before.actions.find(move => move.type === 'attack' && move.cards.length > 1) : undefined
          const action = batch ?? chooseMove(before,'normal')
          expect(action).toBeDefined()
          room = await call<RoomView>('action',{code,action,version:room.version,requestId:randomUUID()})
          if (batch && batch.type === 'attack') {
            const refreshed = await call<RoomView>('get',{code})
            expect(refreshed.version).toBe(room.version)
            expect(refreshed.game?.pairs).toEqual(room.game?.pairs)
            expect(refreshed.game?.actions).toEqual(room.game?.actions)
            expect(refreshed.game?.events).toContainEqual(expect.objectContaining({
              type:'attack', adding:true, seat, cards:batch.cards,
            }))
          }
        }
        expect(room.game?.result?.reason).toBe('cards')
        expect(room.status).toBe('ended')
      } finally { clock.mockRestore() }
    }, 190_000)
  }
}
