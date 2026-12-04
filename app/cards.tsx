'use client'

import { motion } from 'framer-motion'
import { glyph, rankLabel, rankOf, suitOf, type Card } from '../lib/game'
import type { Translate } from '../lib/i18n'

export function Mark({ className = '' }: { className?: string }) {
  return <span aria-hidden className={`mark ${className}`}><i /><b>♠</b></span>
}

export function CardFace({ card, back = false }: { card?: Card; back?: boolean }) {
  if (back || !card) return <span aria-hidden className="card card-back"><span className="back-frame"><Mark /></span></span>
  const suit = suitOf(card), rank = rankLabel(card), face = rankOf(card) > 10
  return <span aria-hidden className={`card ${suit === 'h' || suit === 'd' ? 'red' : ''} ${face ? 'royal' : ''}`}>
    <span className="corner"><b>{rank}</b><i>{glyph[suit]}</i></span>
    <span className="card-art">
      {face ? <span className={`court court-${rank.toLowerCase()}`}><i /><b>{glyph[suit]}</b><i /></span>
        : <span className={`pips pips-${rank}`}>{Array.from({ length: Number(rank) }, (_, index) => <i key={index}>{glyph[suit]}</i>)}</span>}
    </span>
    <span className="corner bottom"><b>{rank}</b><i>{glyph[suit]}</i></span>
  </span>
}

export const cardName = (card: Card, t: Translate) => `${rankLabel(card)} ${t(suitOf(card))}`

export function CardButton({ card, t, legal, playable, active, onClick, speed, locked, masked, onDrag }: {
  card: Card; t: Translate; legal: boolean; playable: boolean; active: boolean; speed: number; locked: boolean
  masked: boolean; onClick: (extend: boolean) => void; onDrag: (card: Card | null) => void
}) {
  return <motion.button type="button" className={`card-button ${legal ? 'is-legal' : ''} ${active ? 'is-selected' : ''}`}
    layout={speed > 0 ? 'position' : false} transition={{ layout: { duration: 0.19 * speed } }}
    data-card-destination={`hand-${card}`} data-masked={masked} disabled={locked}
    aria-label={cardName(card, t)} aria-pressed={active} draggable={playable && !locked}
    onDragStartCapture={event => {
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData('text/plain', card)
      onDrag(card)
    }}
    onDragEndCapture={() => onDrag(null)}
    onClick={event => onClick(event.shiftKey)}><CardFace card={card} /></motion.button>
}
