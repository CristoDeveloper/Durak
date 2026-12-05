import type { Metadata } from 'next'
import ChessClient from './client'
import './chess.css'

export const metadata: Metadata = {
  title: 'Chess',
  description: 'Play chess against Stockfish, find an online opponent, or invite a friend to a private match.',
}

export default function ChessPage() {
  return <ChessClient />
}
