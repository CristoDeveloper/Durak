import { cookies } from 'next/headers'
import { configured, sessionCookie } from '../../lib/server'
import type { Rankings, RankingScope } from '../../lib/rankings'

export async function readRankings(scope: RankingScope): Promise<Rankings | null> {
  if (!configured()) return null
  const token = (await cookies()).get(sessionCookie)?.value
  try {
    const response = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/elo_board`, {
      method: 'POST',
      cache: 'no-store',
      signal: AbortSignal.timeout(7000),
      headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY!, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secret: process.env.DURAK_BRIDGE_SECRET,
        scope,
        session: token && /^[\w-]{43}$/.test(token) ? token : null,
      }),
    })
    if (!response.ok) {
      console.error('Eclipsar rankings could not load', scope, response.status)
      return null
    }
    return await response.json() as Rankings
  } catch {
    return null
  }
}
