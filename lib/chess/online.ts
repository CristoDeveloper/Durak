import type { Match, Side } from './rules'

export type RoomView = {
  code: string
  revision: number
  visibility: 'public' | 'private'
  status: 'waiting' | 'playing' | 'ended'
  seat: Side
  players: Partial<Record<Side, string>>
  match: Match
  serverTime: number
}

export async function chessRequest<T>(op: string, data = {}, signal?: AbortSignal): Promise<T> {
  const timeout = AbortSignal.timeout(11_000)
  const response = await fetch('/api/chess', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...data, op }),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  const body = await response.json() as { data: T; error?: string }
  if (!response.ok) throw new Error(body.error ?? 'offline')
  return body.data
}
