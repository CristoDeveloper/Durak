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

export function CardButton({ card, t, legal, active, onClick, index, motionOn }: {
  card: Card; t: Translate; legal: boolean; active: boolean; index: number; motionOn: boolean; onClick: (extend: boolean) => void
}) {
  return <motion.button type="button" className={`card-button ${legal ? 'is-legal' : ''} ${active ? 'is-selected' : ''}`}
    initial={motionOn ? { opacity: 0, y: 16 } : false} animate={{ opacity: 1, y: 0 }}
    transition={{ delay: Math.min(index, 6) * 0.035, duration: motionOn ? 0.22 : 0 }}
    aria-label={cardName(card, t)} aria-pressed={active} draggable={legal}
    onDragStartCapture={event => event.dataTransfer.setData('text/plain', card)}
    onClick={event => onClick(event.shiftKey)}><CardFace card={card} /></motion.button>
}
