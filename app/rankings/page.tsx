import type { Metadata } from 'next'
import { readRankings } from './data'
import { RankingsBoard } from './board'
import './rankings.css'

export const metadata: Metadata = {
  title: 'Elo rankings',
  description: 'Track your Elo across Durak, Chess and Briarwatch.',
}

export default async function GlobalRankingsPage() {
  return <RankingsBoard scope="global" data={await readRankings('global')} />
}
