import assert from 'node:assert/strict'
import { advance,command,createField,owner,pvpTicks,step,type Field,type Intent } from '../lib/briar.ts'
import { plants,raiders,type PlantId } from '../lib/briar-roster.ts'

export function briarCases() {
  const solo = createField('campaign',11)
  const saved = structuredClone(solo)
  advance(solo,290)
  assert.deepEqual(solo,advance(saved,290))
  assert.equal(solo.rows,5)
  assert.equal(solo.width,9)
  const different = new Set(Array.from({ length:36 },(_,seed) => createField('campaign',seed*9999).players[0].deck.join(' ')))
  assert.ok(different.size>20)
  assert.ok([...different].some(deck => !deck.includes('lamp') && !deck.includes('lantern')))
  const far = createField('campaign',11643,10000000)
  advance(far,140)
  assert.equal(far.wave,1)
  assert.ok(far.spawns.length>15)

  const training = createField('tutorial',12)
  assert.match(command(training,0,{ kind:'plant',type:'needle',row:2,col:3 })!,/tutorial/)
  const light = training.lights[0]
  assert.equal(command(training,0,{ kind:'collect',uid:light.uid }),null)
  assert.notEqual(command(training,0,{ kind:'collect',uid:light.uid }),null)
  assert.equal(command(training,0,{ kind:'plant',type:'needle',row:2,col:3 }),null)
  assert.equal(command(training,0,{ kind:'plant',type:'lamp',row:1,col:2 }),null)
  const before = training.players[0].amber
  assert.notEqual(command(training,0,{ kind:'plant',type:'lamp',row:0,col:1 }),null)
  assert.equal(training.players[0].amber,before)
  advance(training,90)
  assert.ok(training.players[0].stats.damage>0)
  assert.equal(training.tutorial,4)
  assert.equal(command(training,0,{ kind:'remove',row:1,col:2 }),null)
  advance(training,350)
  assert.equal(training.result,'clear')
  assert.equal(training.players[0].stats.kills,1)

  const duel = createField('duel',602,1,2,1)
  const scout: Intent = { kind:'spawn',type:'rust',row:0 }
  assert.notEqual(command(duel,0,scout),null)
  advance(duel,115)
  assert.equal(command(duel,1,scout)!,'Only the raider commander can deploy this unit.')
  const red = duel.lights.find(item => item.red)!
  assert.notEqual(command(duel,1,{ kind:'collect',uid:red.uid }),null)
  assert.equal(command(duel,0,{ kind:'collect',uid:red.uid }),null)
  const redBefore = duel.players[0].red
  assert.equal(command(duel,0,scout),null)
  assert.equal(duel.players[0].red,redBefore-raiders.rust.cost)
  assert.notEqual(command(duel,0,scout),null)
  assert.ok(duel.raiders[0].x>=9)
  advance(duel,1250)
  assert.equal(duel.result,null)
  assert.ok(!duel.sweeps.some(value => value.row===0))
  assert.equal(command(duel,0,scout),null)
  // A second breach in a depleted lane wins the duel for the raider.
  advance(duel,pvpTicks-1)
  assert.equal(duel.result,'breach')
  assert.equal(advance(createField('duel',7),pvpTicks).result,'clear')

  for (const seats of [2,3]) {
    const coop = createField('coop',34,1,seats)
    assert.equal(coop.rows,seats*3)
    for (let seat=0;seat<seats;seat++) {
      const card = coop.players[seat].deck[0]
      assert.equal(owner(coop,seat*3+2),seat)
      assert.notEqual(command(coop,seat,{ kind:'plant',type:card,row:(seat+1)%seats*3,col:1 }),null)
      assert.equal(command(coop,seat,{ kind:'plant',type:card,row:seat*3,col:1 }),null)
    }
    advance(coop,105)
    assert.ok(coop.spawns.some(spawn => owner(coop,spawn.row)===seats-1))
    for (const light of coop.lights) {
      assert.equal(owner(coop,light.row),light.owner)
      assert.notEqual(command(coop,(light.owner+1)%seats,{ kind:'collect',uid:light.uid }),null)
    }
    coop.sweeps = []
    coop.raiders[0].x = -.4
    const eliminated = owner(coop,coop.raiders[0].row)
    step(coop)
    assert.equal(coop.players[eliminated].alive,false)
    assert.equal(coop.result,null)
    assert.notEqual(command(coop,eliminated,{ kind:'remove',row:eliminated*3,col:1 }),null)
    advance(coop,1600)
    assert.equal(coop.result,'eliminated')
  }

  const damage = createField('duel',11)
  damage.players[0].deck = ['armor','needle','sling','ice','fan']
  damage.players[0].amber = 900
  damage.players[1].red = 900
  advance(damage,115)
  assert.equal(command(damage,0,{kind:'plant',type:'needle',row:1,col:2}),null)
  assert.equal(command(damage,0,{kind:'plant',type:'armor',row:1,col:2}),null)
  assert.ok(damage.plants[0].shell>0)
  assert.equal(command(damage,0,{kind:'plant',type:'ice',row:1,col:1}),null)
  assert.equal(command(damage,1,{kind:'spawn',type:'shield',row:1}),null)
  advance(damage,155)
  assert.ok(damage.raiders[0].armor<raiders.shield.armor)
  assert.ok(damage.raiders[0].slow>damage.tick)
  assert.equal(damage.raiders[0].hp,raiders.shield.hp)
}

export function winCampaign() {
  const field = createField('campaign',78)
  function gardener(g:Field) {
    for (const light of [...g.lights]) command(g,0,{kind:'collect',uid:light.uid})
    for (const threat of [...g.raiders].sort((a,b)=>a.x-b.x)) {
      const deck = g.players[0].deck
      const card = deck.find(id => ['bolt','arc','burst','frost','fan','splash'].includes(plants[id].kind) &&
        (g.players[0].cooldown[id] ?? 0)<=g.tick && plants[id].cost<=g.players[0].amber) as PlantId|undefined
      if (!card || g.plants.some(p => p.row===threat.row && p.col===3)) continue
      command(g,0,{ kind:'plant',type:card,row:threat.row,col:3 })
    }
  }
  for (let tick=0;tick<6000 && !field.result;tick++) {
    if (tick%4===0) gardener(field)
    step(field)
  }
  assert.equal(field.result,'clear')
  assert.equal(field.wave,field.totalWaves)
  assert.ok(field.players[0].stats.kills>0)
  const undefended = createField('campaign',78)
  advance(undefended,3700)
  assert.equal(undefended.result,'breach')
}
