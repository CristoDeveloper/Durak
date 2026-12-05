import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { arcadeGames } from '../../../lib/arcade-games'
import { isRankedGame } from '../../../lib/rankings'
import { RankingsBoard } from '../board'
import { readRankings } from '../data'
import '../rankings.css'

type Props = { params: Promise<{ game: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { game } = await params
  const title = arcadeGames.find(entry => entry.id === game)?.name
  return { title: title ? title + ' Elo rankings' : 'Elo rankings' }
}

export default async function GameRankingsPage({ params }: Props) {
  const { game } = await params
  if (!isRankedGame(game)) notFound()
  return <RankingsBoard scope={game} data={await readRankings(game)} />
}
