'use client'

import { useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import type { Square } from 'chess.js'
import { currentFen, isBoardSquare, pieceNames, turn, variants, type ChessMove, type Match, type Side } from '../../lib/chess/rules'
import { Piece } from './piece'

const files = 'abcdefgh'
const ranks = '87654321'

export function Board({ match, cursor, side, enabled, selected, select, move }: {
  match: Match; cursor: number; side: Side; enabled: boolean; selected: Square | null
  select: (square: Square | null) => void; move: (from: Square, to: Square) => void
}) {
  const board = useRef<HTMLDivElement>(null)
  const pointer = useRef<{ id: number; square: Square; x: number; y: number; moved: boolean } | null>(null)
  const suppressClick = useRef(false)
  const [drag, setDrag] = useState<{ square: Square; x: number; y: number } | null>(null)
  const fen = cursor === match.history.length ? currentFen(match) : match.history[cursor - 1]?.fen ?? match.initial
  const rules = variants[match.variant]
  const position = useMemo(() => rules.position(fen), [rules, fen])
  const cells = position.board().flat()
  const check = position.isCheck()
  const last = match.history[cursor - 1]
  const live = cursor === match.history.length
  const canPlay = enabled && live
  const legal = useMemo(() => canPlay && selected ? rules.legal(fen, selected) : [], [canPlay, selected, rules, fen])
  const visible = side === 'w' ? cells : cells.toReversed()
  const ghost = drag && canPlay ? position.get(drag.square) : null

  function click(square: Square) {
    if (suppressClick.current) { suppressClick.current = false; return }
    if (!canPlay) return
    if (selected === square) select(null)
    else if (position.get(square)?.color === turn(match)) select(square)
    else if (selected && legal.some(entry => entry.to === square)) move(selected, square)
    else select(null)
  }

  function pointerDown(event: PointerEvent<HTMLButtonElement>, square: Square) {
    suppressClick.current = false
    if (!canPlay || !event.isPrimary || event.button !== 0 || position.get(square)?.color !== turn(match)) return
    pointer.current = { id: event.pointerId, square, x: event.clientX, y: event.clientY, moved: false }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const start = pointer.current
    if (!start || start.id !== event.pointerId || !canPlay) return
    if (!start.moved && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 6) return
    if (!start.moved) select(start.square)
    start.moved = true
    const bounds = board.current?.getBoundingClientRect()
    if (bounds) setDrag({ square: start.square, x: event.clientX - bounds.left, y: event.clientY - bounds.top })
  }

  function pointerEnd(event: PointerEvent<HTMLDivElement>, cancelled = false) {
    const start = pointer.current
    if (!start || start.id !== event.pointerId) return
    pointer.current = null
    if (!start.moved) return
    setDrag(null)
    suppressClick.current = !cancelled
    if (cancelled || !canPlay) return
    const square = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-square]')?.getAttribute('data-square')
    if (isBoardSquare(square) && rules.legal(fen, start.square).some(entry => entry.to === square)) move(start.square, square)
  }

  return <div ref={board} className="chess-board" aria-label="Chessboard" role="group"
    onPointerMove={pointerMove} onPointerUp={pointerEnd} onPointerCancel={event => pointerEnd(event, true)}>
    {visible.map((piece, index) => {
      const row = Math.floor(index / 8)
      const col = index % 8
      const square = (side === 'w' ? files[col] + ranks[row] : files[7 - col] + ranks[7 - row]) as Square
      const dark = (row + col) % 2 !== 0
      const isLast = last?.from === square || last?.to === square
      const target = legal.some(entry => entry.to === square)
      const inCheck = check && piece?.type === 'k' && piece.color === position.turn()
      const castle = last && last.san.startsWith('O-O') && piece?.type === 'r' && square[1] === last.to[1]
      const rookFrom = castle && (last.to[0] === 'g' && square[0] === 'f' ? 'h' : last.to[0] === 'c' && square[0] === 'd' ? 'a' : null)
      const from = last?.to === square ? last.from : rookFrom ? rookFrom + square[1] : null
      const direction = side === 'w' ? 100 : -100
      const travel = from ? { '--travel-x': (from.charCodeAt(0) - square.charCodeAt(0)) * direction + '%',
        '--travel-y': (Number(square[1]) - Number(from[1])) * direction + '%' } as CSSProperties : undefined
      return <button type="button" key={square} data-square={square}
        className={['chess-square', dark && 'is-dark', isLast && 'was-move', selected === square && 'is-selected', inCheck && 'in-check',
          target && (piece ? 'capture-target' : 'move-target')].filter(Boolean).join(' ')}
        aria-label={square + (piece ? ` ${piece.color === 'w' ? 'white' : 'black'} ${pieceNames[piece.type]}` : '')}
        aria-pressed={selected === square} onClick={() => click(square)} onPointerDown={event => pointerDown(event, square)}>
        {col === 0 && <span className="chess-rank" aria-hidden>{square[1]}</span>}
        {row === 7 && <span className="chess-file" aria-hidden>{square[0]}</span>}
        {piece && !(ghost && drag?.square === square) && <span className={travel ? 'chess-man chess-travel' : 'chess-man'}
          key={travel ? cursor + ':' + side : 'piece'} style={travel}><Piece type={piece.type} color={piece.color} /></span>}
      </button>
    })}
    {ghost && drag && <span className="chess-ghost" style={{ left: drag.x, top: drag.y }}><Piece type={ghost.type} color={ghost.color} /></span>}
  </div>
}
