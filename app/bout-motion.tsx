'use client'

import { useEffect, useState, type RefObject } from 'react'
import { motion } from 'framer-motion'
import type { Bout, Card } from '../lib/game'
import { CardFace } from './cards'

type Point = { x: number; y: number }
type Flight = { from: Point; to: Point; delay: number; duration: number; angle: number; card?: Card }

function planFlights(table: HTMLElement, bout: Bout): Flight[] {
  const bounds = table.getBoundingClientRect()
  function center(location: string): Point | undefined {
    const target = table.querySelector(`[data-card-destination="${location}"]`)?.getBoundingClientRect()
    if (target) return { x: target.left + target.width / 2 - bounds.left, y: target.top + target.height / 2 - bounds.top }
  }
  const flights: Flight[] = []
  const playArea = center('board')
  const collection = center(bout.collectedBy === null ? 'discard' : `seat-${bout.collectedBy}`)
  if (playArea && collection) {
    bout.cards.forEach((card, index) => {
      const offset = index - (bout.cards.length - 1) / 2
      flights.push({
        from: { x: playArea.x + offset * 15, y: playArea.y + Math.abs(offset) * 3 },
        to: collection, angle: offset * 8, delay: index * 0.035, duration: 0.52, card,
      })
    })
  }
  const stock = center('stock')
  if (!stock) return flights
  for (const [index, draw] of bout.draws.entries()) {
    const hand = center(`seat-${draw.seat}`)
    if (!hand) continue
    // Display the draw count in the event line even when several cards fly together.
    for (let card = 0; card < Math.min(draw.count, 3); card++) {
      flights.push({
        from: stock, to: hand, angle: (card - 1) * 9,
        delay: 0.56 + bout.cards.length * 0.035 + index * 0.11 + card * 0.08, duration: 0.48,
      })
    }
  }
  return flights
}

export function BoutMotion({ table, bout }: { table: RefObject<HTMLElement | null>; bout: Bout }) {
  const [event] = useState(bout)
  const [flights, setFlights] = useState<Flight[]>([])

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (table.current) setFlights(planFlights(table.current, event))
    })
    return () => cancelAnimationFrame(frame)
  }, [event, table])

  return <div className="card-flights" aria-hidden="true">
    {flights.map(({ from, to, delay, duration, angle, card }, index) => <motion.div
      key={index} className="flying-card"
      initial={{ x: from.x, y: from.y, scale: 0.86, rotate: angle / 2, opacity: 0 }}
      animate={{
        x: [from.x, (from.x + to.x) / 2, to.x],
        y: [from.y, (from.y + to.y) / 2 - 22, to.y],
        scale: [0.86, 1, 0.48], rotate: [angle / 2, angle, 0], opacity: [0, 1, 1, 0],
      }}
      transition={{ delay, duration, ease: 'easeInOut' }}>
      <div><CardFace card={card} /></div>
    </motion.div>)}
  </div>
}
