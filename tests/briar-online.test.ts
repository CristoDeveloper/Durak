import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'
import { expect,test,vi } from 'vitest'
import { POST as online } from '../app/api/briar/route'
import { POST as durak } from '../app/api/durak/route'
import type { RoomView } from '../lib/briar-online'

const enabled = process.env.BRIAR_TEST_ONLINE === '1'
function player() {
  let token = ''
  return async function call<T>(op:string,fields:object={},shared=false) {
    const handler = shared ? durak : online
    const response = await handler(new NextRequest('https://briar.test/api',{
      method:'POST',headers:{ 'Content-Type':'application/json',Cookie:token },body:JSON.stringify({ ...fields,op }),
    }))
    const body = await response.json() as { data:T;error?:string }
    expect(response.ok,`${op} returned ${response.status} ${body.error ?? ''}`).toBe(true)
    const cookie = response.cookies.get('durak_session')
    if (cookie) token = 'durak_session=' + cookie.value
    return body.data
  }
}

for (const mode of ['duel','coop'] as const) {
  for (const size of mode==='coop' ? [2,3] : [2]) {
    test.skipIf(!enabled)(`authoritative ${mode} room with ${size} sessions`,async () => {
      const users = Array.from({ length:size },player)
      const prefix = 'BriarQA'+randomUUID().slice(0,8)
      for (let seat=0;seat<size;seat++) await users[seat]('register',{ name:prefix+seat,password:randomUUID() },true)
      const created = await users[0]<RoomView>(mode==='coop' && size===2 ? 'match' : 'create',{ mode,size,role:'defender' })
      const { code } = created
      expect(created.members).toHaveLength(1)
      for (const member of users.slice(1)) {
        await member('join',{ code })
        await member('ready',{ code,ready:true })
      }
      let virtualTime = Date.now()
      const clock = vi.spyOn(Date,'now').mockImplementation(() => virtualTime)
      try {
        const started = await users[0]<RoomView>('start',{ code })
        expect(started.field?.rows).toBe(mode==='duel' ? 5 : size*3)
        const snapshot = await users[size-1]<RoomView>('get',{ code })
        expect(snapshot.match).toBe(started.match)
        const card = started.field!.players[0].deck[0]
        const packet = { code,request:randomUUID(),action:{ kind:'plant',type:card,row:0,col:1 } }
        const denied = await users[1]<RoomView>('act',packet)
        expect(denied.issue).toMatch(/belongs/)
        const planted = await users[0]<RoomView>('act',packet)
        expect(planted.field?.plants).toHaveLength(1)
        expect(planted.field?.players[0].amber).toBeLessThan(started.field!.players[0].amber)
        const repeated = await users[0]<RoomView>('act',packet)
        expect(repeated.revision).toBe(planted.revision)
        virtualTime += 12500
        if (mode==='duel') {
          const raider = await users[1]<RoomView>('get',{ code })
          const red = raider.field!.lights.find(light => light.red)!
          await users[1]('act',{ code,request:randomUUID(),action:{ kind:'collect',uid:red.uid } })
          const deployed = await users[1]<RoomView>('act',{ code,request:randomUUID(),action:{ kind:'spawn',type:'rust',row:0 } })
          expect(deployed.field?.raiders.some(enemy => enemy.row===0)).toBe(true)
          await users[1]('leave',{ code })
          expect((await users[0]<RoomView>('get',{ code })).field?.result).toBe('clear')
          expect((await users[0]<unknown[]>('stats'))).toHaveLength(1)
          const lobby = await users[0]<RoomView>('rematch',{ code })
          expect(lobby.defender).toBe(1)
        } else {
          const active = await users[0]<RoomView>('get',{ code })
          expect(active.field?.wave).toBe(1)
          const reconnected = await users[size-1]<RoomView>('join',{ code })
          expect(reconnected.field?.plants).toEqual(active.field?.plants)
          for (const member of users.slice(1)) await member('leave',{ code })
          const remaining = await users[0]<RoomView>('get',{ code })
          expect(remaining.field?.players.map(player => player.alive)).toEqual([true,...Array(size-1).fill(false)])
          await users[0]('leave',{ code })
          expect((await users[0]<RoomView>('get',{ code })).field?.result).toBe('eliminated')
        }
      } finally { clock.mockRestore() }
    },90000)
  }
}
