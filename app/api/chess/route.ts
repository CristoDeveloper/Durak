import { NextResponse, type NextRequest } from 'next/server'
import { chessDispatch } from '../../../lib/chess/server'
import { ApiError } from '../../../lib/server'

export const runtime = 'nodejs'
const headers = { 'Cache-Control': 'no-store' }

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get('origin')
    if (origin && new URL(origin).host !== request.headers.get('host')) throw new ApiError('forbidden', 403)
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new ApiError('badRequest')
    if (Number(request.headers.get('content-length')) > 4096) throw new ApiError('badRequest', 413)
    const raw = await request.text()
    if (raw.length > 4096) throw new ApiError('badRequest', 413)
    const input: unknown = JSON.parse(raw)
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ApiError('badRequest')
    return NextResponse.json({ data: await chessDispatch(request, input as Record<string, unknown>) }, { headers })
  } catch (error) {
    const known = error instanceof ApiError
    if (!known && !(error instanceof SyntaxError)) console.error('Chess API', error instanceof Error ? error.name : 'unknown')
    return NextResponse.json({ error: known ? error.code : error instanceof SyntaxError ? 'badRequest' : 'offline' },
      { headers, status: known ? error.status : error instanceof SyntaxError ? 400 : 503 })
  }
}
