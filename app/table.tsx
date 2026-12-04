'use client'

import { useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { glyph, rankOf, sameAction, suitOf, suits, type Action, type Card, type View } from '../lib/game'
import type { Key, Translate } from '../lib/i18n'
import type { Member, RoomView } from '../lib/online'
import { CardButton, CardFace, cardName, Mark } from './cards'
import { BoutMotion } from './bout-motion'

const avatars = ['♠', '♦', '♣', '♥', '✦', '✶']
export function Avatar({ avatar = 0 }: { avatar?: number }) {
  return <span aria-hidden className={`avatar avatar-${avatar}`}>{avatars[avatar % avatars.length]}</span>
}

const labels = { lead: 'attack', defend: 'defend', throw: 'throw', pickup: 'pickup', end: 'end' } as const
function cardsFor(action: Action) { return 'cards' in action ? action.cards : 'card' in action ? [action.card] : [] }

export function Table({ view, members, t, act, restart, motionOn, goal, deadline, now, emote, busy, extras }: {
  view: View; members: Member[]; t: Translate; act: (action: Action) => void; restart: () => void; motionOn: boolean
  goal?: Action; deadline?: number | null; now?: number; emote?: RoomView['emote']; busy?: boolean; extras?: React.ReactNode
}) {
  const [picked, setPicked] = useState<Card[]>([])
  const [multiple, setMultiple] = useState(false)
  const table = useRef<HTMLElement>(null)
  const [initialBout] = useState(view.lastBout?.round)
  const reducedMotion = useReducedMotion()
  const animations = motionOn && !reducedMotion
  const bout = view.lastBout
  const myTurn = view.turn === view.seat && !view.result
  const playerName = (seat: number) => members[seat].name
  const withPlayer = (key: Key, seat: number) => t(key).replace('{player}', () => playerName(seat))
  const role = (seat: number) => seat === view.defender ? t('defender') : seat === view.attacker ? t('attacker') : ''
  const turnTitle = view.result
    ? t(view.result.loser === null ? 'draw' : view.result.loser === view.seat ? 'loss' : 'win')
    : myTurn ? t('yourTurn') : withPlayer('turnOf', view.turn)
  let turnDetail = view.result ? t('end') : t(labels[view.stage])
  if (view.stage === 'pickup') turnDetail = view.defender === view.seat ? t('youWillTake') : withPlayer('takingCards', view.defender)
  else if (myTurn && view.stage === 'lead') turnDetail = t('leadHint')
  else if (myTurn && view.stage === 'defend') turnDetail = t(view.actions.some(action => action.type === 'transfer') ? 'transferHint' : 'defendHint')
  else if (myTurn && view.stage === 'throw') turnDetail = t('throwHint')
  const actions = view.actions
  const highlight = goal ? cardsFor(goal) : actions.flatMap(cardsFor)
  const pickedOptions = actions.filter(action => 'cards' in action && picked.length &&
    picked.every(card => action.cards.includes(card)))
  const exact = pickedOptions.filter(action => 'cards' in action && action.cards.length === picked.length)
  const pendingDefense = picked.length === 1 ? actions.filter(a => a.type === 'defend' && a.card === picked[0]) : []
  const clock = deadline && now ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null
  const actors = Array.from({ length: view.counts.length - 1 }, (_, offset) => (view.seat + offset + 1) % view.counts.length)
  const orderedHand = [...view.hand].sort((a,b) => {
    const position = (card: Card) => suitOf(card) === view.trump ? 4 : suits.indexOf(suitOf(card))
    return position(a) - position(b) || rankOf(a) - rankOf(b)
  })

  function submit(action: Action) {
    if (busy) return
    setPicked([])
    act(action)
  }
  function choose(card: Card, extend = false, target?: number) {
    if (busy) return
    const options = actions.filter(a => cardsFor(a).includes(card))
    if (!options.length) return
    if (target !== undefined) {
      const defense = options.find(a => a.type === 'defend' && a.target === target)
      if (defense) return submit(defense)
      return
    }
    if (multiple || extend) {
      setPicked(current => current.includes(card) ? current.filter(c => c !== card) :
        current.length && rankOf(current[0]) !== rankOf(card) ? [card] : [...current, card])
      return
    }
    const singles = options.filter(a => cardsFor(a).length === 1)
    if (singles.length === 1) return submit(singles[0])
    setPicked([card])
  }
  function drop(event: React.DragEvent, target?: number) {
    event.preventDefault()
    event.stopPropagation()
    const card = event.dataTransfer.getData('text/plain') as Card
    if (view.hand.includes(card)) choose(card, false, target)
  }

  return <section className="game" aria-label={t('table')} ref={table} data-your-turn={myTurn}>
    <div className="game-meta"><div><strong>{t(view.mode)}</strong><span>{t('round')} {view.round}</span></div>
      <div className="trump-label"><span>{t('trump')}</span><strong>{glyph[view.trump]} {t(view.trump)}</strong></div></div>
    <div className={`turn-line ${myTurn ? 'is-mine' : ''}`}>
      <span className={myTurn ? 'turn-dot active' : 'turn-dot'} aria-hidden="true" />
      <div className="turn-copy" role="status"><strong>{turnTitle}</strong><span>{turnDetail}</span></div>
      {clock !== null && !view.result && <span className={clock <= 5 ? 'clock urgent' : 'clock'} aria-label={t('timer')}>{clock}s</span>}
    </div>
    <div className="arena" onDragOver={event => event.preventDefault()} onDrop={event => drop(event)}>
      <div className="opponents">{actors.map(seat => <div key={seat} className={`seat ${seat === view.turn && !view.result ? 'current' : ''}`}
        data-card-destination={`seat-${seat}`}>
        <Avatar avatar={members[seat].avatar} />
        <div><strong>{members[seat].name}</strong><small>{view.counts[seat]}{!view.result && role(seat) && ` · ${role(seat)}`}</small></div>
        <span className="mini-cards" aria-hidden>{Array.from({ length: Math.min(view.counts[seat], 3) }, (_, index) => <i key={index} />)}</span>
        {emote?.seat === seat && now && now - emote.at < 2800 && <span className="emote-bubble">{t(emote.kind as Key)}</span>}
      </div>)}</div>
      <div className="arena-watermark"><Mark /></div>
      <div className="arena-center">
        <div className="stack" data-card-destination="stock" aria-label={`${t('deck')} ${view.remaining}`}>
          {view.remaining > 0 && <div className="deck-picture"><span className="trump-card"><CardFace card={view.face} /></span>{view.remaining > 1 && <CardFace back />}</div>}
          <strong>{view.remaining}</strong><small>{t('deck')}</small>
        </div>
        <div className="battle" data-card-destination="board">
          {!view.pairs.length && <span className="empty-table">{view.result ? t('end') : t(labels[view.stage])}</span>}
          {view.pairs.map((pair, target) => {
            const defense = pendingDefense.find(a => a.type === 'defend' && a.target === target)
            return <motion.button type="button" className={`pair ${defense ? 'target' : ''}`} key={pair.attack}
              initial={animations ? { opacity: 0, scale: 0.72, rotate: -9, y: 24 } : false}
              animate={{ opacity: 1, scale: 1, rotate: 0, y: 0 }} transition={{ duration: animations ? 0.34 : 0 }}
              aria-label={cardName(pair.attack, t) + (pair.defense ? ` / ${cardName(pair.defense, t)}` : '')}
              aria-disabled={!defense} onDragOver={event => event.preventDefault()} onDrop={event => drop(event,target)}
              onClick={() => defense && submit(defense)}>
              <CardFace card={pair.attack} />
              {pair.defense && <motion.span className="cover" initial={animations ? { opacity: 0, x: 20, y: 23, scale: 0.84 } : false}
                animate={{ opacity: 1, x: 0, y: 0, scale: 1 }} transition={{ duration: animations ? 0.34 : 0 }}><CardFace card={pair.defense} /></motion.span>}
            </motion.button>
          })}
        </div>
        <div className="pile" data-card-destination="discard">
          {view.discard.length > 0 && <div className="discard-picture"><CardFace back /></div>}
          <strong>{view.discard.length}</strong><small>{t('discard')}</small>
        </div>
      </div>
    </div>
    <div className="bout-feedback" role="status">
      {bout && <div className="bout-events" key={bout.round}>
        <span className={bout.collectedBy === null ? 'event-discard' : 'event-take'}>
          {(bout.collectedBy === null ? t('discardedCards')
            : bout.collectedBy === view.seat ? t('youCollected')
            : withPlayer('collectedCards', bout.collectedBy)).replace('{count}', String(bout.cards.length))}
        </span>
        {bout.draws.map(({ seat, count }) => <span className="event-draw" key={seat}>
          {(seat === view.seat ? t('youDrew') : withPlayer('drewCards', seat)).replace('{count}', String(count))}
        </span>)}
      </div>}
    </div>
    {view.result ? <div className="end-panel" data-card-destination={`seat-${view.seat}`}>
      {view.result.loser !== null && <span>{members[view.result.loser].name} · {view.result.reason === 'forfeit' ? t('forfeited') : 'Durak'}</span>}
      <button className="button gold" onClick={restart}>{t('rematch')} <span aria-hidden>↻</span></button>
    </div> : <div className="hand-area">
      <div className="hand-toolbar">
        <div className="hand-title"><span>{t('hand')} <small>{view.hand.length}{role(view.seat) && ` · ${role(view.seat)}`}</small></span>
          <button className={`text-button ${multiple ? 'selected-text' : ''}`} aria-pressed={multiple} onClick={() => {setMultiple(!multiple);setPicked([])}}>{t('multi')}</button></div>
        <div className="table-actions">
          {actions.filter(action => !cardsFor(action).length).map(action => <button key={action.type} type="button" disabled={busy}
            className={`button ${goal && sameAction(action, goal) ? 'gold' : 'quiet'}`}
            onClick={() => submit(action)}>{t(action.type as 'take' | 'pass' | 'swap')}</button>)}
          {exact.map(action => <button key={action.type} className="button gold" disabled={busy} onClick={() => submit(action)}>
            {t(action.type === 'transfer' ? 'transfer' : 'playSelected')}</button>)}
          {picked.length > 0 && <button className="text-button" onClick={() => setPicked([])}>{t('clear')}</button>}
          {pendingDefense.length > 0 && <small>{t('chooseTarget')}</small>}
        </div>
      </div>
      <div className="hand" data-card-destination={`seat-${view.seat}`}>{orderedHand.map((card, index) => <CardButton key={card} card={card} t={t}
        active={picked.includes(card)} legal={highlight.includes(card)} index={index} motionOn={animations}
        onClick={extend => choose(card, extend)} />)}</div>
      {multiple && <small className="multi-hint">{t('shiftSelect')}</small>}
    </div>}
    {extras}
    {!!bout && bout.round !== initialBout && animations && <BoutMotion key={bout.round} table={table} bout={bout} />}
  </section>
}
