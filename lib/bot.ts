import { type Action, type Card, type Game, type View, allCards, legalActions, play, rankOf, shuffle, suitOf } from './game.ts'

export const levels = ['easy', 'normal', 'hard', 'expert'] as const
export type Level = typeof levels[number]
type Random = () => number

function value(card: Card, v: View) {
  return (rankOf(card) - 5) / 3 + (suitOf(card) === v.trump ? 5 : 0)
}

function score(action: Action, v: View, hard: boolean) {
  if (action.type === 'swap') return 9
  if (action.type === 'pass') return -0.5
  if (action.type === 'take') return -(v.remaining > 9 ? 5 : 11) - v.pairs.length
  if (action.type === 'defend') {
    const opens = v.hand.some(card => card !== action.card && rankOf(card) === rankOf(action.card))
    const publicCopies = hard ? v.discard.filter(card => rankOf(card) === rankOf(action.card)).length : 0
    return -value(action.card, v) - (hard && opens ? 0.6 : 0) + publicCopies * 0.3
  }
  if ('cards' in action) {
    const emptied = v.remaining === 0 && action.cards.length === v.hand.length
    const target = action.type === 'transfer' ? (v.seat + 1) % v.counts.length : v.defender
    const pressure = hard && v.counts[target] <= 3 ? 1 : 0
    return (emptied ? 20 : 0) + (action.type === 'transfer' ? 2 : 0) + pressure +
      action.cards.reduce((total, card) => total + 3.4 - value(card, v), 0)
  }
  return 0
}

function sample(v: View, random: Random): Game {
  const { hand, seat, counts, remaining, known, actions, ...state } = v
  const hands = known.map((cards, player) => player === seat ? [...hand] : [...cards])
  const publicDeck = remaining ? [state.face] : []
  const seen = new Set([...hands.flat(), ...state.discard, ...publicDeck,
    ...state.pairs.flatMap(pair => pair.defense ? [pair.attack, pair.defense] : [pair.attack])])
  const pool = shuffle(allCards.filter(card => !seen.has(card)), size => Math.floor(random() * size))
  for (let i = 0; i < hands.length; i++) {
    while (hands[i].length < counts[i]) hands[i].push(pool.pop()!)
  }
  return { ...state, hands, deck: [...pool, ...publicDeck], swapOwner: actions.some(a => a.type === 'swap') ? seat : null }
}

function evaluate(game: Game, seat: number) {
  if (game.result) return game.result.loser === seat ? -30 : game.result.loser === null ? 3 : 24
  const hand = game.hands[seat]
  if (!hand.length && !game.deck.length && game.defender !== seat) return 20
  return -hand.length * (game.deck.length ? 0.7 : 1.8) +
    hand.filter(card => suitOf(card) === game.trump).length * 1.2 - (game.defender === seat ? 0.9 : 0)
}

function rollout(view: View, candidates: Action[], random: Random) {
  const samples = Array.from({ length: 5 }, () => sample(view, random))
  return candidates.map(action => {
    const total = samples.reduce((sum, world) => {
      let next = play(world, view.seat, action)
      for (let step = 0; step < 7 && !next.result; step++) {
        const options = legalActions(next, next.turn).filter(option => option.type !== 'swap')
        if (!options.length) break
        next = play(next, next.turn, options[Math.floor(random() * options.length)])
      }
      return sum + evaluate(next, view.seat)
    }, 0)
    return { action, score: total / samples.length + score(action, view, true) * 0.65 }
  }).sort((a, b) => b.score - a.score)[0].action
}

export function chooseMove(view: View, level: Level, random: Random = Math.random): Action | undefined {
  if (!view.actions.length) return undefined
  const choices = [...view.actions].sort((a, b) => score(b, view, level !== 'normal') - score(a, view, level !== 'normal'))
  if (level === 'easy' && random() < 0.28) return choices[Math.floor(random() * choices.length)]
  if (view.stage === 'lead' && choices.length > 1 && random() < (view.round > 30 ? 0.32 : 0.07)) {
    const attacks = choices.filter(choice => choice.type === 'attack')
    return attacks[Math.floor(random() * attacks.length)] ?? choices[0]
  }
  if (level === 'expert' && choices.length > 1) return rollout(view, choices.slice(0, 5), random)
  if (level === 'normal' && choices[0].type === 'pass') {
    const cheap = choices.find(a => a.type === 'attack' && a.cards.every(card => suitOf(card) !== view.trump))
    return cheap ?? choices[0]
  }
  return choices[0]
}
