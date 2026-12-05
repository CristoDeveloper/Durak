'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useReducedMotion } from 'framer-motion'
import { glyph, rankOf, sameAction, suitOf, suits, type Action, type Card, type GameEvent, type View } from '../lib/game'
import type { Key, Translate } from '../lib/i18n'
import type { Member, RoomView } from '../lib/online'
import { tempo, type AnimationSpeed, type TableSound } from '../lib/presentation'
import { CardButton, CardFace, cardName, Mark } from './cards'
import { CardFlights, useTableMotion } from './table-motion'

const avatars = ['♠', '♦', '♣', '♥', '✦', '✶']
export function Avatar({ avatar = 0 }: { avatar?: number }) {
  return <span aria-hidden className={`avatar avatar-${avatar}`}>{avatars[avatar % avatars.length]}</span>
}

const labels = { lead: 'attack', defend: 'defend', throw: 'throw', pickup: 'pickup', end: 'end' } as const
function cardsFor(action: Action) { return 'cards' in action ? action.cards : 'card' in action ? [action.card] : [] }

export function Table({ view, members, t, act, restart, speed, hints, sound, goal, deadline, now, emote, busy, extras }: {
  view: View; members: Member[]; t: Translate; act: (action: Action) => void; restart: () => void
  speed: AnimationSpeed; hints: boolean; sound: (kind: TableSound) => void
  goal?: Action; deadline?: number | null; now?: number; emote?: RoomView['emote']; busy?: boolean; extras?: React.ReactNode
}) {
  const [selection, setPicked] = useState<Card[]>([])
  const [multiple, setMultiple] = useState(false)
  const [selectTransfer, setSelectTransfer] = useState(false)
  const [dragged, setDragged] = useState<Card | null>(null)
  const [warning, setWarning] = useState<{ key: Key; view: View }>()
  const table = useRef<HTMLElement>(null)
  const submitted = useRef(false)
  const hasResultSound = useRef(!!view.result)
  const reducedMotion = useReducedMotion()
  const rate = reducedMotion ? 0 : tempo[speed]
  const { flights, masked, moving, phase } = useTableMotion(table, view, rate, sound)
  const blocked = !!busy || moving
  useEffect(() => {
    if (view.result && !moving && !hasResultSound.current) {
      const { loser } = view.result
      const timer = setTimeout(() => {
        hasResultSound.current = true
        if (loser !== null) sound(loser === view.seat ? 'loss' : 'win')
      }, 65)
      return () => clearTimeout(timer)
    }
  }, [moving, sound, view.result, view.seat])
  const bout = view.lastBout
  const myTurn = view.turn === view.seat && !view.result
  const adding = view.stage === 'throw' || view.stage === 'pickup'
  const activeSeat = moving ? phase && 'seat' in phase ? phase.seat : null : view.result ? null : view.turn
  const actions = view.actions
  const batch = adding && !goal && actions.some(action => action.type === 'attack' && 'cards' in action && action.cards.length > 1)
  const picked = myTurn ? selection.filter(card => view.hand.includes(card)) : []
  const playerName = (seat: number) => members[seat].name
  const withPlayer = (key: Key, seat: number) => t(key).replace('{player}', () => playerName(seat))
  const role = (seat: number) => seat === view.defender ? t('defender')
    : seat === view.attacker || (adding && seat === view.turn) ? t('attacker') : ''
  const taking = (seat: number) => seat === view.seat ? t('youWillTake') : withPlayer('takingCards', seat)
  const animatedTitle = phase && ('seat' in phase
    ? phase.kind === 'collect' ? taking(phase.seat)
    : phase.seat === view.seat ? `${t('you')} · ${t(phase.kind === 'add' ? 'addCards' : phase.kind)}`
    : withPlayer(({ attack: 'attackEvent', add: 'addEvent', defend: 'defendEvent', transfer: 'transferMoving' } as const)[phase.kind], phase.seat)
    : t(({ discard: 'discardMoving', draw: 'drawing', deal: 'dealMoving' } as const)[phase.kind]))
  const turnTitle = animatedTitle || (view.result
    ? t(view.result.loser === null ? 'draw' : view.result.loser === view.seat ? 'loss' : 'win')
    : myTurn ? `${t('yourTurn')} — ${t(adding ? 'addCards' : labels[view.stage])}`
    : view.stage === 'pickup' ? taking(view.defender)
    : withPlayer(view.stage === 'lead' ? 'attackEvent' : view.stage === 'defend' ? 'defendEvent' : 'addEvent', view.turn))
  let turnDetail = view.result ? t('end') : myTurn ? '' : t(view.stage === 'defend' ? 'watchDefense' : 'waitTurn')
  if (myTurn && adding) {
    turnDetail = t('addRemaining').replace('{count}', String(view.limit - view.pairs.length))
    if (view.stage === 'pickup') turnDetail += ` · ${taking(view.defender)}`
    if (hints) turnDetail += ` · ${t(batch ? 'addBatchHint' : 'throwHint')}`
  }
  else if (hints && myTurn && view.stage === 'lead') turnDetail = t('leadHint')
  else if (hints && myTurn && view.stage === 'defend') turnDetail = t(view.actions.some(action => action.type === 'transfer') ? 'transferHint' : 'defendHint')
  const transferActions = actions.filter(action => action.type === 'transfer')
  const dragging = dragged ? actions.filter(action => cardsFor(action).includes(dragged)) : []
  const dropOnBoard = dragging.some(action => 'cards' in action && action.cards.length === 1)
  const playable = new Set(actions.flatMap(cardsFor))
  const highlight = goal ? new Set(cardsFor(goal)) : playable
  const pickedOptions = actions.filter(action => 'cards' in action && picked.length && (!selectTransfer || action.type === 'transfer') &&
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
    if (blocked || submitted.current) return
    submitted.current = true
    setPicked([])
    setSelectTransfer(false)
    setWarning(undefined)
    requestAnimationFrame(() => { submitted.current = false })
    act(action)
  }
  function choose(card: Card, extend = false, target?: number, fromBoardDrop = false) {
    if (blocked) return
    const options = actions.filter(a => cardsFor(a).includes(card) &&
      (!selectTransfer || a.type === 'transfer') && (!fromBoardDrop || 'cards' in a))
    if (!options.length) {
      setWarning({ view, key: !myTurn ? 'waitTurn' : selectTransfer ? 'pickTransfer' : fromBoardDrop ? 'useMarkedTarget' :
        view.stage === 'defend' ? 'cannotBeat' : view.stage === 'throw' || view.stage === 'pickup' ? 'wrongRank' : 'illegal' })
      return
    }
    setWarning(undefined)
    if (target !== undefined) {
      const defense = options.find(a => a.type === 'defend' && a.target === target)
      if (defense) return submit(defense)
      setWarning({ view, key: 'useMarkedTarget' })
      return
    }
    if (!fromBoardDrop && (batch || multiple || extend) && options.some(a => 'cards' in a)) {
      const next = picked.includes(card) ? picked.filter(c => c !== card) : [...picked, card]
      if (!next.length || actions.some(a => 'cards' in a && (!selectTransfer || a.type === 'transfer') &&
        next.every(c => a.cards.includes(c)))) setPicked(next)
      else setWarning({ view, key: adding ? 'addCapacity' : 'sameRankGroup' })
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
    setDragged(null)
    if (view.hand.includes(card)) choose(card, false, target, target === undefined)
  }

  function recap(event: GameEvent) {
    const actor = (key: Key, own: Key, seat: number) => seat === view.seat ? `${t('you')} · ${t(own)}` : withPlayer(key, seat)
    switch (event.type) {
      case 'deal': return t('dealEvent')
      case 'attack': return `${actor(event.adding ? 'addEvent' : 'attackEvent',event.adding ? 'addCards' : 'attack',event.seat)} · ${event.cards.map(card=>cardName(card,t)).join(', ')}`
      case 'defend': return `${actor('defendEvent','defend',event.seat)} · ${cardName(event.card,t)}`
      case 'transfer': return event.seat === view.seat ? `${t('you')} · ${t('transfer')} → ${playerName(event.to)}` :
        withPlayer('transferEvent', event.seat).replace('{target}', () => playerName(event.to))
      case 'take': return event.seat === view.seat ? t('youWillTake') : withPlayer('takingCards', event.seat)
      case 'pass': return actor('passEvent','pass',event.seat)
      case 'swap': return `${playerName(event.seat)} · ${t('swap')}`
      case 'forfeit': return `${playerName(event.seat)} · ${t('forfeited')}`
      case 'resolve': return event.bout.collectedBy === null ? t('defendedEvent') :
        (event.bout.collectedBy === view.seat ? t('youCollected') : withPlayer('collectedCards', event.bout.collectedBy))
          .replace('{count}', String(event.bout.cards.length))
    }
  }
  const last = view.events?.at(-1)

  return <section className="game" aria-label={t('table')} ref={table} data-your-turn={myTurn} data-moving={moving}>
    <div className="game-meta"><div><strong>{t(view.mode)}</strong><span>{t('round')} {view.round}</span></div>
      <div className="trump-label"><span>{t('trump')}</span><strong>{glyph[view.trump]} {t(view.trump)}</strong></div></div>
    <div className={`turn-line ${myTurn && !moving ? 'is-mine' : ''}`} data-motion={phase?.kind}>
      <span className={activeSeat === view.seat ? 'turn-dot active' : 'turn-dot'} aria-hidden="true" />
      <div className="turn-copy" role="status"><strong>{turnTitle}</strong>{!moving && turnDetail && <span>{turnDetail}</span>}</div>
      {clock !== null && !view.result && <span className={clock <= 5 ? 'clock urgent' : 'clock'} aria-label={t('timer')}>{clock}s</span>}
    </div>
    <div className="arena">
      <div className="opponents">{actors.map(seat => <div key={seat} className={`seat ${seat === activeSeat ? 'current' : ''}`}
        data-defender={!view.result && seat === view.defender}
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
        <div className={`battle ${dropOnBoard ? 'battle-target' : ''}`} data-card-destination="board"
          onDragOver={event => { if (dropOnBoard) event.preventDefault() }} onDrop={event => drop(event)}>
          {!view.pairs.length && <span className="empty-table">{view.result ? t('end') : t(labels[view.stage])}</span>}
          {view.pairs.map((pair, target) => {
            const defense = pendingDefense.find(a => a.type === 'defend' && a.target === target)
            const dragTarget = dragging.some(action => action.type === 'defend' && action.target === target)
            return <button type="button" className={`pair ${defense || dragTarget ? 'target' : ''}`} key={pair.attack}
              data-covered={!!pair.defense && !masked.has(`table-${pair.defense}`)}
              aria-label={cardName(pair.attack, t) + (pair.defense ? ` / ${cardName(pair.defense, t)}` : '')}
              aria-disabled={!defense || blocked}
              onDragOver={event => { if (dragTarget) { event.preventDefault(); event.stopPropagation() } }}
              onDrop={event => dragTarget && drop(event,target)}
              onClick={() => defense && submit(defense)}>
              <span className="attack-card" data-card-destination={`table-${pair.attack}`} data-masked={masked.has(`table-${pair.attack}`)}>
                <CardFace card={pair.attack} />
              </span>
              <span className={pair.defense ? 'cover' : 'defense-slot'} data-card-destination={`defense-slot-${pair.attack}`}>
                {pair.defense && <span className="defense-card" data-card-destination={`table-${pair.defense}`} data-masked={masked.has(`table-${pair.defense}`)}>
                  <CardFace card={pair.defense} />
                </span>}
              </span>
            </button>
          })}
        </div>
        <div className="pile" data-card-destination="discard">
          {view.discard.length > 0 && <div className="discard-picture"><CardFace back /></div>}
          <strong>{view.discard.length}</strong><small>{t('discard')}</small>
        </div>
      </div>
    </div>
    <div className="bout-feedback" role="status">
      {!moving && last?.type === 'transfer' && <div className="bout-events">{recap(last)}</div>}
      {!moving && last?.type === 'resolve' && bout && <div className="bout-events" key={bout.round}>
        <span className={bout.collectedBy === null ? 'event-discard' : 'event-take'}>
          {(bout.collectedBy === null ? `${t('defendedEvent')} · ${t('discardedCards')}`
            : bout.collectedBy === view.seat ? t('youCollected')
            : withPlayer('collectedCards', bout.collectedBy)).replace('{count}', String(bout.cards.length))}
        </span>
        {bout.draws.map(({ seat, count }) => <span className="event-draw" key={seat}>
          {(seat === view.seat ? t('youDrew') : withPlayer('drewCards', seat)).replace('{count}', String(count))}
        </span>)}
      </div>}
    </div>
    {view.result ? <div className="end-panel" data-outcome={view.result.loser === null ? 'draw' : view.result.loser === view.seat ? 'loss' : 'win'} data-card-destination={`seat-${view.seat}`}>
      {view.result.loser !== null && <span>{members[view.result.loser].name} · {view.result.reason === 'forfeit' ? t('forfeited') : 'Durak'}</span>}
      <button className="button gold" onClick={restart}>{t('rematch')} <span aria-hidden>↻</span></button>
    </div> : <div className="hand-area">
      <div className="hand-toolbar" data-active={activeSeat === view.seat} data-defender={view.defender === view.seat}>
        <div className="hand-title"><span>{t('hand')} <small>{view.hand.length}{role(view.seat) && ` · ${role(view.seat)}`}</small></span>
          {!adding && actions.some(a => 'cards' in a && a.cards.length > 1) &&
            <button className={`text-button ${multiple ? 'selected-text' : ''}`} aria-pressed={multiple} onClick={() => {setMultiple(!multiple);setPicked([])}}>{t('multi')}</button>}</div>
        <div className="table-actions">
          {actions.filter(action => !cardsFor(action).length).map(action => <button key={action.type} type="button" disabled={blocked || (action.type === 'pass' && !!picked.length)}
            className={`button ${goal && sameAction(action, goal) ? 'gold' : 'quiet'}`}
            onClick={() => submit(action)}>{t(action.type === 'pass' && adding ? 'doneAdding' : action.type as 'take' | 'pass' | 'swap')}</button>)}
          {!!transferActions.length && !exact.some(action => action.type === 'transfer') && <button className="button quiet" disabled={blocked}
            aria-pressed={selectTransfer} onClick={() => {
              if (transferActions.length === 1) submit(transferActions[0])
              else { setSelectTransfer(!selectTransfer);setPicked([]) }
            }}>{t('transfer')}</button>}
          {exact.map(action => <button key={action.type} className="button gold" disabled={blocked} onClick={() => submit(action)}>
            {action.type === 'attack' && adding ? t('addSelected').replace('{count}', String(picked.length))
              : t(action.type === 'transfer' ? 'transfer' : 'playSelected')}</button>)}
          {picked.length > 0 && <button className="text-button" onClick={() => setPicked([])}>{t('clear')}</button>}
          {pendingDefense.length > 0 && hints && <small>{t('chooseTarget')}</small>}
          {selectTransfer && <small>{t('pickTransfer')}</small>}
        </div>
      </div>
      <div className="hand" style={{ '--hand-count': Math.max(1, orderedHand.length) } as CSSProperties}
        data-card-destination={`seat-${view.seat}`}>{orderedHand.map(card => <CardButton key={card} card={card} t={t}
        active={picked.includes(card)} legal={highlight.has(card)} playable={playable.has(card)}
        speed={rate} locked={blocked} masked={masked.has(`hand-${card}`)} onDrag={setDragged}
        onClick={extend => choose(card, extend)} />)}</div>
      {warning?.view === view && <small className="invalid-card" role="status">{t(warning.key)}</small>}
      {multiple && !adding && myTurn && hints && <small className="multi-hint">{t('shiftSelect')}</small>}
    </div>}
    {!!view.events?.length && <details className="action-log">
      <summary>{t('actionLog')}</summary>
      <ol>{view.events.slice(-8).reverse().map(event => <li key={event.id}>{recap(event)}</li>)}</ol>
    </details>}
    {extras}
    {!!flights.length && <CardFlights flights={flights} />}
  </section>
}
