import assert from 'node:assert/strict'
import { allCards, beats, createGame, forfeit, legalActions, play, publicView, sameAction, shuffle, type Card, type Game } from '../lib/game.ts'
import { chooseMove, type Level } from '../lib/bot.ts'
import { goals, lessonGame } from '../lib/tutorial.ts'

export function randomSeed(seed: number) {
  return () => {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function assertCards(game: Game) {
  const cards = [...game.hands.flat(), ...game.deck, ...game.discard,
    ...game.pairs.flatMap(pair => pair.defense ? [pair.attack,pair.defense] : [pair.attack])]
  assert.equal(cards.length,36)
  assert.equal(new Set(cards).size,36)
}

export function simulate(total: number, expertEvery: number) {
  for (let i=0;i<total;i++) {
    const rng = randomSeed(i+61)
    const level: Level = i % expertEvery === 0 ? 'expert' : i % 3 === 0 ? 'easy' : i % 3 === 1 ? 'normal' : 'hard'
    let game = createGame(2 + i%5,i%2 ? 'classic' : 'transfer',shuffle(allCards,n => Math.floor(rng()*n)))
    let n=0
    for (;n<1400&&!game.result;n++) {
      const view = publicView(game,game.turn)
      const next = chooseMove(view,level,rng)
      assert.ok(next, `Missing action in stage ${game.stage}`)
      assert.ok(legalActions(game,game.turn).some(known => sameAction(known,next)))
      game = play(game,game.turn,next)
      assertCards(game)
    }
    assert.ok(game.result, `Game ${i} did not finish in ${n} actions`)
    assert.ok(game.hands.filter(hand=>hand.length).length < 2)
    assert.equal(game.deck.length,0)
  }
}

export function rulesCases() {
  assert.ok(beats('s6','s7','h'))
  assert.ok(beats('s14','h6','h'))
  assert.ok(!beats('h6','s14','h'))
  assert.ok(!beats('c6','s14','h'))
  for (let seats=2;seats<=6;seats++) {
    const g=createGame(seats,'classic',allCards)
    assert.deepEqual(g.hands.map(h=>h.length),Array(seats).fill(6))
    assert.equal(g.deck.length,36-seats*6)
    assert.equal(g.deck.at(-1),seats===6?undefined:g.face)
    assertCards(g)
    const view=publicView(g,0)
    assert.ok(!('hands' in view)&&!('deck' in view)&&!('swapOwner' in view))
    assert.deepEqual(view.hand,g.hands[0])
    const deal = view.events?.[0]
    assert.ok(deal?.type === 'deal')
    assert.deepEqual(deal.draws.find(draw=>draw.seat===0)?.cards,g.hands[0])
    assert.ok(deal.draws.every(draw=>draw.seat===0||!('cards' in draw)))
    assert.throws(()=>play(g,g.defender,{type:'attack',cards:[g.hands[g.defender][0]]}))
    const illegal = allCards.find(card=>!g.hands[g.turn].includes(card))!
    assert.throws(()=>play(g,g.turn,{type:'attack',cards:[illegal]}))
    assert.throws(()=>play(g,g.turn,{type:'attack',cards:[g.hands[g.turn][0],g.hands[g.turn][0]]}))
    assert.equal(forfeit(g,1).result?.reason,'forfeit')
  }
  goals.forEach((action,i)=>{
    const game=lessonGame(i)
    const after=play(game,0,action)
    assertCards(after)
    if(i===0 || i===5) {
      const bout = publicView(after,0).lastBout
      assert.ok(bout)
      assert.equal(bout.round,game.round)
      assert.equal(bout.collectedBy,i===5 ? 0 : null)
      assert.deepEqual(bout.cards,i===5 ? ['h14'] : ['c6','c8'])
      assert.equal(bout.draws.reduce((sum,draw)=>sum+draw.count,0),game.deck.length-after.deck.length)
      assert.ok(bout.draws.every(draw=>Object.keys(draw).length===2 && draw.count>0))
      const events = publicView(after,0).events
      const resolution = events?.at(-1)
      assert.ok(resolution?.type==='resolve')
      assert.ok(resolution.draws.every(draw=>draw.seat===0||!('cards' in draw)))
      assert.equal(events?.at(-2)?.type,i===5 ? 'take' : 'defend')
    }
    if(i===5) assert.ok(after.hands[0].includes('h14'))
    if(i===7) {
      assert.equal(after.attacker,0)
      assert.equal(after.defender,1)
      assert.equal(after.pairs.length,2)
      const transfer = after.events?.at(-1)
      assert.ok(transfer?.type==='transfer')
      assert.equal(transfer.to,1)
      const short = {...game,hands:[game.hands[0],[game.hands[1][0]]] }
      assert.ok(!legalActions(short,0).some(a=>a.type==='transfer'))
      const beaten: Game = {...game,pairs:[{ attack:'s9',defense:'s10' }]}
      assert.ok(!legalActions(beaten,0).some(a=>a.type==='transfer'))
    }
    if(i===8) {
      assert.equal(after.result?.loser,1)
      assert.equal(after.lastBout?.collectedBy,null)
      assert.deepEqual(after.lastBout?.draws,[])
    }
  })
  const hand: Card[][] = [['s6'],['s7']]
  const end: Game = { ...lessonGame(8), hands:hand, defender:1, attacker:0, original:0, stage:'lead', turn:0, pairs:[], limit:1 }
  const drawn = play(play(end,0,{type:'attack',cards:['s6']}),1,{type:'defend',card:'s7',target:0})
  assert.equal(drawn.result?.loser,null)

  for (const mode of ['classic', 'transfer'] as const) {
    const hands: Card[][] = [['h7','s8','d7','h8','d9'], ['c9','s9','s10','h10','d10','c11']]
    const pairs = [{ attack: 'c7', defense: 'c8' }] as Game['pairs']
    const used = [...hands.flat(),'c7','c8']
    const deck = allCards.filter(card => !used.includes(card))
    const game: Game = { ...createGame(2,mode,allCards), hands, pairs, deck, face: deck.at(-1)!,
      swapOwner: null, stage: 'throw', attacker: 0, original: 0, defender: 1, turn: 0, limit: 6 }
    assert.throws(() => play(game,0,{ type:'attack',cards:['s8','d9'] }))
    assert.throws(() => play(game,0,{ type:'attack',cards:['s8','s8'] }))
    assert.throws(() => play({ ...game, limit: 2 },0,{ type:'attack',cards:['s8','h7'] }))
    const batch = play(game,0,{ type:'attack',cards:['s8','h7'] })
    assert.equal(batch.turn,0)
    assert.equal(batch.stage,'throw')
    assert.equal(batch.pairs.length,3)
    assert.throws(() => play(batch,1,{ type:'take' }))
    const continued = play(JSON.parse(JSON.stringify(batch)) as Game,0,{ type:'attack',cards:['d7'] })
    assert.equal(continued.turn,0)
    const finished = play(continued,0,{ type:'pass' })
    assert.equal(finished.stage,'defend')
    assert.equal(finished.turn,1)
    assert.equal(finished.pairs.length,4)
    const pickup = play(finished,1,{ type:'take' })
    assert.equal(pickup.stage,'pickup')
    const resolved = play(pickup,0,{ type:'attack',cards:['h8'] })
    assert.equal(resolved.lastBout?.collectedBy,1)
    assert.equal(resolved.lastBout?.cards.length,6)
    assertCards(resolved)
    const atCapacity = play({ ...game,limit: 3 },0,{ type:'attack',cards:['s8','d7'] })
    assert.equal(atCapacity.stage,'defend')
    assert.equal(atCapacity.turn,1)
  }
}
