'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'
import { motion } from 'framer-motion'
import type { Card, Draw, GameEvent, View } from '../lib/game'
import { soundsFor, type TableSound } from '../lib/presentation'
import { CardFace } from './cards'

type Point = { x: number; y: number; width: number }
type Anchors = Map<string, Point>
type Flight = { key: string; from: Point; to: Point; start: number; duration: number; card?: Card; reveal?: string }
type Cue = { kind: TableSound; start: number }

function measure(table: HTMLElement): Anchors {
  const bounds = table.getBoundingClientRect()
  return new Map(Array.from(table.querySelectorAll<HTMLElement>('[data-card-destination]'), element => {
    const box = element.getBoundingClientRect()
    return [element.dataset.cardDestination!, {
      x: box.left + box.width / 2 - bounds.left, y: box.top + box.height / 2 - bounds.top, width: box.width,
    }]
  }))
}

function plan(events: GameEvent[], seat: number, before: Anchors, now: Anchors, rate: number) {
  const position = new Map([...before, ...now])
  const flights: Flight[] = []
  const cues: Cue[] = []
  let time = 0
  for (const event of events) {
    let end = time
    let item = 0
    function fly(from: Point | undefined, to: Point | undefined, offset: number, duration: number, card?: Card, reveal?: string) {
      if (!from || !to) return
      const start = time + offset * rate
      duration *= rate
      end = Math.max(end, start + duration)
      flights.push({ key: `${event.id}-${item++}`, from, to, start, duration, card, reveal })
    }
    const hand = (player: number, card?: Card) => (seat === player && card ? now.get(`hand-${card}`) : undefined) ?? now.get(`seat-${player}`)
    const board = now.get('board')
    const stock = now.get('stock')
    const draw = ({ seat: player, cards, count }: Draw, index: number, stride: number) => {
      for (let i = 0; i < count; i++) {
        const card = cards?.[i]
        const reveal = card && now.has(`hand-${card}`) ? `hand-${card}` : undefined
        fly(stock, hand(player, card), (index + i * stride) * 28, 380, card, reveal)
      }
    }
    const sounds = soundsFor(event)
    if (sounds[0]) cues.push({ start: time, kind: sounds[0] })
    switch (event.type) {
      case 'deal':
        event.draws.forEach((value, i) => draw(value, i, event.draws.length))
        break
      case 'attack':
      case 'transfer':
      case 'defend': {
        const cards = event.type === 'defend' ? [event.card] : event.cards
        cards.forEach((card, index) => {
          const key = `table-${card}`
          const target = event.type === 'defend' ? position.get(`defense-slot-${event.against}`) : undefined
          const to = now.get(key) ?? target ?? board
          const from = (event.seat === seat ? before.get(`hand-${card}`) : undefined) ?? position.get(`seat-${event.seat}`)
          fly(from, to, index * 75, 340, card, now.has(key) ? key : undefined)
          if (to) position.set(key, to)
        })
        break
      }
      case 'resolve': {
        const { cards, collectedBy } = event.bout
        cards.forEach((card, i) => {
          const target = collectedBy === null ? now.get('discard') : hand(collectedBy, card)
          const reveal = collectedBy === seat && now.has(`hand-${card}`) ? `hand-${card}` : undefined
          fly(position.get(`table-${card}`) ?? board, target, i * 36, 380, card, reveal)
        })
        time = end
        if (sounds[1]) cues.push({ start: time, kind: sounds[1] })
        let drew = 0
        for (const value of event.draws) {
          draw(value, drew, 1)
          drew += value.count
        }
        break
      }
    }
    time = end
  }
  return { flights, cues, elapsed: time }
}

export function useTableMotion(table: RefObject<HTMLElement | null>, view: View, rate: number, sound: (kind: TableSound) => void) {
  const [flights, setFlights] = useState<Flight[]>([])
  const [masked, setMasked] = useState<ReadonlyMap<string, string>>(new Map())
  const [moving, setMoving] = useState(false)
  const positions = useRef<Anchors>(new Map())
  const initial = view.events?.at(-1)
  const cursor = useRef(initial?.type === 'deal' ? 0 : initial?.id ?? 0)
  const pending = useRef(new Set<number>())
  const until = useRef(0)
  const events = view.events
  const seat = view.seat

  useEffect(() => {
    const handles = pending.current
    return () => {
      for (const handle of handles) window.clearTimeout(handle)
      handles.clear()
      until.current = 0
    }
  }, [])

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (!table.current) return
      const now = measure(table.current)
      const before = positions.current
      positions.current = now
      if (!events?.length) {
        cursor.current = 0
        return
      }
      const last = events.at(-1)!
      const start = cursor.current
      cursor.current = last.id
      const fresh = events.filter(event => event.id > start)
      const recent = fresh.length > 5 ? fresh.slice(-3) : fresh
      if (!recent.length) return
      if (!rate) {
        const cue = recent.flatMap(soundsFor).at(-1)
        if (cue) sound(cue)
        return
      }
      const sequence = plan(recent, seat, before, now, rate)
      const clock = performance.now()
      const offset = Math.max(0, until.current - clock)
      function later(delay: number, callback: () => void) {
        const handle = window.setTimeout(() => {
          pending.current.delete(handle)
          callback()
        }, delay)
        pending.current.add(handle)
      }
      for (const cue of sequence.cues) later(cue.start + offset, () => sound(cue.kind))
      if (!sequence.flights.length) return
      const running = sequence.flights.map(flight => ({ ...flight, start: flight.start + offset }))
      until.current = clock + offset + sequence.elapsed
      setMoving(true)
      setFlights(current => [...current, ...running])
      setMasked(current => {
        const next = new Map(current)
        for (const flight of running) if (flight.reveal) next.set(flight.reveal, flight.key)
        return next
      })
      for (const flight of running) later(flight.start + flight.duration, () => {
        setFlights(current => current.filter(card => card.key !== flight.key))
        const reveal = flight.reveal
        if (reveal) setMasked(current => {
          if (current.get(reveal) !== flight.key) return current
          const next = new Map(current)
          next.delete(reveal)
          return next
        })
      })
      later(offset + sequence.elapsed + 35, () => {
        if (performance.now() >= until.current) setMoving(false)
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [events, rate, seat, sound, table])

  return { flights, masked, moving }
}

export function CardFlights({ flights }: { flights: Flight[] }) {
  return <div className="card-flights" aria-hidden="true">
    {flights.map(({ key, from, to, start, duration, card }) => <motion.div
      key={key} className="flying-card"
      style={{ width: Math.max(28, Math.min(115, from.width, to.width)) }}
      initial={{ x: from.x, y: from.y, scale: 0.78, opacity: 0 }}
      animate={{
        x: [from.x, (from.x + to.x) / 2, to.x],
        y: [from.y, (from.y + to.y) / 2 - 18, to.y],
        scale: [0.78, 1, 0.86], opacity: [0, 1, 1, 0],
      }}
      transition={{ delay: start / 1000, duration: duration / 1000, ease: 'easeInOut' }}>
      <div><CardFace card={card} /></div>
    </motion.div>)}
  </div>
}
