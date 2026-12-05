import { useId } from 'react'
import type { PieceSymbol } from 'chess.js'
import type { Side } from '../../lib/chess/rules'

const silhouettes: Record<PieceSymbol, string> = {
  p: 'M50 20c-10 0-17 7-17 16 0 7 3 12 9 15-1 10-6 17-13 22h42c-7-5-12-12-13-22 6-3 9-8 9-15 0-9-7-16-17-16Z',
  r: 'M24 24h12v10h8V24h12v10h8V24h12v21l-10 9 1 11 8 8H25l8-8 1-11-10-9Z',
  n: 'M25 73c6-11 13-16 21-27l-10 3-10 8-9-7 12-19 10-9 2-11 11 9c18 0 31 16 30 32l-1 21Z',
  b: 'M50 20c-7 7-22 18-22 31 0 9 6 13 13 15l-9 7h36l-9-7c7-2 13-6 13-15 0-6-3-12-8-17L52 48l-4-4 12-14c-3-3-7-7-10-10Z',
  q: 'M16 33l20 12 6-22 8 19 8-19 6 22 20-12-13 36 4 4H25l4-4Z',
  k: 'M45 31V21H34V13h11V4h10v9h11v8H55v10c16-12 30-3 30 11 0 12-12 15-16 23l4 8H27l4-8c-4-8-16-11-16-23 0-14 14-23 30-11Z',
}
const seams: Record<PieceSymbol, string> = {
  p: 'M35 64h30', r: 'M31 46h38M33 62h34', n: 'M53 22c18 10 20 24 16 43M31 41l5-3',
  b: 'M32 57c10 6 26 6 36 0', q: 'M29 61c11-4 31-4 42 0', k: 'M50 34v23M29 59c13-4 29-4 42 0',
}

export function Piece({ type, color }: { type: PieceSymbol; color: Side }) {
  const id = useId()
  const light = color === 'w'
  const outline = light ? '#614b31' : '#15121c'
  return <svg className="chess-piece" aria-hidden="true" focusable="false" viewBox="0 0 100 100">
    <defs>
      <linearGradient id={id} x1="0%" y1="0%" x2="95%" y2="100%">
        <stop stopColor={light ? '#fff8e4' : '#797287'} />
        <stop offset={light ? '.52' : '.46'} stopColor={light ? '#e9d8b8' : '#3f394e'} />
        <stop offset="1" stopColor={light ? '#b29368' : '#231f30'} />
      </linearGradient>
    </defs>
    <g fill={`url(#${id})`} stroke={outline} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round">
      <path d={silhouettes[type]} />
      {type === 'b' && <circle cx="50" cy="17" r="6" />}
      {type === 'q' && <><circle cx="15" cy="31" r="4.7" /><circle cx="41" cy="22" r="4.7" /><circle cx="59" cy="22" r="4.7" /><circle cx="85" cy="31" r="4.7" /></>}
      <path d={seams[type]} fill="none" stroke={light ? '#96794f' : '#a599b7'} strokeOpacity=".78" />
      <path d="M27 72h46l7 6v8H20v-8Zm-7 11h60l5 4v5H15v-5Z" />
      <path d="M25 78h50m-54 9h58" fill="none" stroke={light ? '#fff6db' : '#867d98'} strokeOpacity=".78" />
    </g>
  </svg>
}
