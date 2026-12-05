export const suits = ['s', 'h', 'c', 'd'] as const
export const ranks = [6, 7, 8, 9, 10, 11, 12, 13, 14] as const
export type Suit = typeof suits[number]
export type Card = `${Suit}${typeof ranks[number]}`
export type Mode = 'classic' | 'transfer'
export type Pair = { attack: Card; defense?: Card }
export type Action =
  | { type: 'attack' | 'transfer'; cards: Card[] }
  | { type: 'defend'; card: Card; target: number }
  | { type: 'pass' | 'take' | 'swap' }
export type Stage = 'lead' | 'defend' | 'throw' | 'pickup' | 'end'
export type Result = { loser: number | null; reason: 'cards' | 'forfeit' }
export type Bout = {
  round: number
  collectedBy: number | null
  cards: Card[]
  draws: { seat: number; count: number }[]
}
export type Draw = { seat: number; count: number; cards?: Card[] }
type TableEvent =
  | { type: 'deal'; draws: Draw[] }
  | { type: 'attack'; seat: number; cards: Card[]; adding?: true }
  | { type: 'defend'; seat: number; card: Card; against: Card }
  | { type: 'transfer'; seat: number; cards: Card[]; to: number }
  | { type: 'take' | 'pass' | 'swap' | 'forfeit'; seat: number }
  | { type: 'resolve'; bout: Bout; draws: Draw[] }
export type GameEvent = TableEvent & { id: number }
export type Game = {
  mode: Mode; hands: Card[][]; deck: Card[]; face: Card; trump: Suit; discard: Card[]
  pairs: Pair[]; attacker: number; original: number; defender: number; turn: number
  dealer: number; stage: Stage; limit: number; round: number; passed: number[]
  swapOwner: number | null; faceOwner: number | null; result: Result | null; lastBout?: Bout
  events?: GameEvent[]
}
export type View = Omit<Game, 'hands' | 'deck' | 'swapOwner'> & {
  hand: Card[]; counts: number[]; remaining: number; seat: number
  known: Card[][]; actions: Action[]
}

export const allCards: Card[] = suits.flatMap(suit => ranks.map(rank => `${suit}${rank}` as Card))
export const suitOf = (card: Card) => card[0] as Suit
export const rankOf = (card: Card) => Number(card.slice(1))
const courtLabels: Record<number, string> = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' }
export const rankLabel = (card: Card) => courtLabels[rankOf(card)] ?? String(rankOf(card))
export const glyph: Record<Suit, string> = { s: '♠', h: '♥', c: '♣', d: '♦' }
const capacity = (hand: Card[]) => Math.min(6, hand.length)
const lowTrump = (g: Game): Card => `${g.trump}6`

function record(game: Game, event: TableEvent) {
  const id = (game.events?.at(-1)?.id ?? 0) + 1
  game.events = [...(game.events ?? []).slice(-23), { ...event, id }]
}

export function shuffle<T>(values: readonly T[], index: (size: number) => number): T[] {
  const shuffled = [...values]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = index(i + 1)
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  return shuffled
}

export function createGame(seats: number, mode: Mode, pack: Card[], lastLoser?: number): Game {
  if (!Number.isInteger(seats) || seats < 2 || seats > 6 || new Set(pack).size !== 36 ||
      pack.length !== 36 || pack.some(card => !allCards.includes(card))) {
    throw new Error('Invalid seats or deck')
  }
  const dealer = lastLoser ?? seats - 1
  const hands: Card[][] = Array.from({ length: seats }, () => [])
  for (let i = 0; i < seats * 6; i++) hands[(dealer + 1 + i) % seats].push(pack[i])
  const face = pack[seats === 6 ? 35 : seats * 6]
  const trump = suitOf(face)
  let attacker = (dealer + 1) % seats
  let lowest = Infinity
  if (lastLoser === undefined) {
    hands.forEach((hand, seat) => hand.forEach(card => {
      if (suitOf(card) === trump && rankOf(card) < lowest) {
        lowest = rankOf(card)
        attacker = seat
      }
    }))
  }
  const defender = (attacker + 1) % seats
  const swap = hands.findIndex(hand => hand.includes(`${trump}6`))
  const deck = seats === 6 ? [] : [...pack.slice(seats * 6 + 1), face]
  const game: Game = {
    mode, hands, deck, face, trump, discard: [], pairs: [], attacker, defender,
    original: attacker, turn: attacker, dealer, stage: 'lead', limit: 6, round: 1,
    passed: [], swapOwner: deck.length && swap >= 0 ? swap : null,
    faceOwner: seats === 6 ? dealer : null, result: null,
  }
  record(game, {
    type: 'deal', draws: clockwise(game, (dealer + 1) % seats).map(seat => ({ seat, count: 6, cards: [...hands[seat]] })),
  })
  return game
}

export function beats(attack: Card, defense: Card, trump: Suit): boolean {
  return suitOf(attack) === suitOf(defense)
    ? rankOf(defense) > rankOf(attack)
    : suitOf(defense) === trump
}

function clockwise(g: Game, start: number) {
  return g.hands.map((_, offset) => (start + offset) % g.hands.length)
}

function nextHolding(g: Game, seat: number) {
  return clockwise(g, (seat + 1) % g.hands.length).find(player => g.hands[player].length > 0)
}

function attackers(g: Game) {
  const around = clockwise(g, g.attacker).filter(seat => seat !== g.defender && g.hands[seat].length)
  if (g.hands.length < 5) return around
  const neighbor = nextHolding(g, g.defender)
  return around.filter(seat => seat === g.attacker || seat === neighbor)
}

function combinations(hand: Card[], limit: number) {
  const sets: Card[][] = [[]]
  for (const card of hand) sets.push(...sets.filter(set => set.length < limit).map(set => [...set, card]))
  return sets.slice(1)
}

function groups(hand: Card[], limit: number) {
  return ranks.flatMap(rank => combinations(hand.filter(card => rankOf(card) === rank), limit))
}

function attacks(g: Game, seat: number): Action[] {
  const available = g.limit - g.pairs.length
  if (available < 1) return []
  if (g.stage === 'lead') return groups(g.hands[seat], available).map(cards => ({ type: 'attack', cards }))
  const present = new Set(g.pairs.flatMap(pair => pair.defense ? [rankOf(pair.attack), rankOf(pair.defense)] : [rankOf(pair.attack)]))
  const matching = g.hands[seat].filter(card => present.has(rankOf(card)))
  return combinations(matching, available).map(cards => ({ type: 'attack', cards }))
}

function maySwap(g: Game, seat: number) {
  return g.swapOwner === seat && g.hands[seat].includes(lowTrump(g)) &&
    (g.deck.length > 0 ? g.face !== lowTrump(g) : g.stage === 'lead' && g.faceOwner !== null && g.face !== lowTrump(g))
}

export function legalActions(g: Game, seat: number): Action[] {
  if (g.result || !g.hands[seat]) return []
  const options: Action[] = maySwap(g, seat) ? [{ type: 'swap' }] : []
  if (seat !== g.turn) return options
  if (g.stage === 'lead') return [...options, ...attacks(g, seat)]
  if (g.stage === 'throw' || g.stage === 'pickup') return [...options, ...attacks(g, seat), { type: 'pass' }]
  if (g.stage !== 'defend') return options
  const hand = g.hands[seat]
  const defenses: Action[] = g.pairs.flatMap(({ attack, defense }, target) =>
    defense ? [] : hand.filter(card => beats(attack, card, g.trump)).map(card => ({ type: 'defend', card, target })))
  const next = nextHolding(g, seat)
  if (g.mode === 'transfer' && next !== undefined && next !== seat && g.pairs.every(pair => !pair.defense)) {
    const max = capacity(g.hands[next]) - g.pairs.length
    const matching = hand.filter(card => rankOf(card) === rankOf(g.pairs[0].attack))
    if (max > 0) options.push(...groups(matching, max).map<Action>(cards => ({ type: 'transfer', cards })))
  }
  return [...options, ...defenses, { type: 'take' }]
}

export function sameAction(a: Action, b: Action): boolean {
  if (a.type !== b.type) return false
  if ('cards' in a && 'cards' in b) return a.cards.length === b.cards.length &&
    new Set(b.cards).size === b.cards.length && a.cards.every(card => b.cards.includes(card))
  if ('card' in a && 'card' in b) return a.card === b.card && a.target === b.target
  return true
}

function finishBout(g: Game, taking: boolean) {
  const table = g.pairs.flatMap(({ attack, defense }) => defense ? [attack, defense] : [attack])
  if (taking) g.hands[g.defender].push(...table)
  else g.discard.push(...table)
  const order = [...clockwise(g, g.original).filter(seat => seat !== g.defender), g.defender]
  const draws: Draw[] = []
  for (const seat of order) {
    const cards: Card[] = []
    while (g.hands[seat].length < 6 && g.deck.length) {
      const card = g.deck.shift()!
      g.hands[seat].push(card)
      cards.push(card)
      if (card === lowTrump(g) && card !== g.face) g.swapOwner = seat
      if (card === g.face) g.faceOwner = seat
    }
    if (cards.length) draws.push({ seat, count: cards.length, cards })
  }
  g.lastBout = {
    round: g.round, collectedBy: taking ? g.defender : null, cards: table,
    draws: draws.map(({ seat, count }) => ({ seat, count })),
  }
  record(g, { type: 'resolve', bout: g.lastBout, draws })
  const holding = g.hands.flatMap((hand, seat) => hand.length ? [seat] : [])
  g.pairs = []
  g.passed = []
  if (!g.deck.length && holding.length < 2) {
    g.stage = 'end'
    g.result = { loser: holding[0] ?? null, reason: 'cards' }
    return
  }
  g.attacker = !taking && g.hands[g.defender].length ? g.defender : nextHolding(g, g.defender)!
  g.original = g.attacker
  g.defender = nextHolding(g, g.attacker)!
  g.turn = g.attacker
  g.limit = capacity(g.hands[g.defender])
  g.stage = 'lead'
  g.round++
}

function offerThrow(g: Game, taking: boolean) {
  if (g.pairs.length >= g.limit) return finishBout(g, taking)
  g.stage = taking ? 'pickup' : 'throw'
  const seat = attackers(g).find(player => !g.passed.includes(player) && attacks(g, player).length > 0)
  if (seat === undefined) return finishBout(g, taking)
  g.turn = seat
}

function remove(g: Game, seat: number, card: Card) {
  g.hands[seat].splice(g.hands[seat].indexOf(card), 1)
  if (card === g.face) g.faceOwner = null
  if (card === lowTrump(g)) g.swapOwner = null
}

export function play(g: Game, seat: number, requested: Action): Game {
  const action = legalActions(g, seat).find(a => sameAction(a, requested))
  if (!action) throw new Error('Illegal move')
  const next = { ...structuredClone({ ...g, events: undefined }), events: g.events }
  switch (action.type) {
    case 'swap': {
      const face = next.face
      const low = lowTrump(next)
      const owner = next.faceOwner
      remove(next, seat, low)
      if (next.deck.length) next.deck[next.deck.length - 1] = low
      else if (owner !== null) next.hands[owner][next.hands[owner].indexOf(face)] = low
      next.hands[seat].push(face)
      next.face = low
      next.faceOwner = next.deck.length ? null : owner
      record(next, { type: 'swap', seat })
      break
    }
    case 'attack':
    case 'transfer': {
      const adding = next.stage === 'throw' || next.stage === 'pickup'
      if (next.stage === 'lead' && !next.deck.length) next.swapOwner = null
      for (const card of action.cards) {
        remove(next, seat, card)
        next.pairs.push({ attack: card })
      }
      if (next.stage !== 'pickup') next.passed = []
      if (action.type === 'transfer') {
        next.attacker = seat
        next.defender = nextHolding(next, seat)!
        next.limit = capacity(next.hands[next.defender])
        record(next, { type: 'transfer', seat, cards: action.cards, to: next.defender })
      } else {
        record(next, { type: 'attack', seat, cards: action.cards, ...(adding ? { adding: true } : {}) })
      }
      if (next.stage === 'pickup') offerThrow(next, true)
      else if (adding && attacks(next, seat).length > 0) break
      else {
        next.stage = 'defend'
        next.turn = next.defender
      }
      break
    }
    case 'defend':
      remove(next, seat, action.card)
      record(next, { type: 'defend', seat, card: action.card, against: next.pairs[action.target].attack })
      next.pairs[action.target].defense = action.card
      if (next.pairs.every(pair => pair.defense)) offerThrow(next, false)
      break
    case 'take':
      record(next, { type: 'take', seat })
      next.passed = []
      offerThrow(next, true)
      break
    case 'pass':
      record(next, { type: 'pass', seat })
      if (next.stage === 'throw' && next.pairs.some(pair => !pair.defense)) {
        next.stage = 'defend'
        next.turn = next.defender
      } else {
        next.passed.push(seat)
        offerThrow(next, next.stage === 'pickup')
      }
      break
  }
  return next
}

export function publicView(g: Game, seat: number): View {
  const { mode, face, trump, discard, pairs, attacker, original, defender, turn,
    dealer, stage, limit, round, passed, faceOwner, result, lastBout, hands, deck, events } = g
  return {
    mode, face, trump, discard, pairs, attacker, original, defender, turn,
    dealer, stage, limit, round, passed, faceOwner, result, lastBout,
    hand: hands[seat], counts: hands.map(hand => hand.length),
    remaining: deck.length, seat, actions: legalActions(g, seat),
    known: hands.map((_, player) => g.faceOwner === player ? [g.face] : []),
    events: events?.map(event => 'draws' in event ? {
      ...event, draws: event.draws.map(draw => draw.seat === seat ? draw : { seat: draw.seat, count: draw.count }),
    } : event),
  }
}

export function forfeit(game: Game, seat: number): Game {
  if (game.result) return game
  const next: Game = { ...game, stage: 'end', result: { loser: seat, reason: 'forfeit' } }
  record(next, { type: 'forfeit', seat })
  return next
}
