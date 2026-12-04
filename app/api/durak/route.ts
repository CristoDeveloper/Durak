import { NextResponse, type NextRequest } from 'next/server'
import { ApiError, dispatch, sessionCookie } from '../../../lib/server'

export const runtime = 'nodejs'
export const preferredRegion = 'fra1'

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get('origin')
    if (origin && new URL(origin).host !== request.headers.get('host')) throw new ApiError('forbidden', 403)
    if (!request.headers.get('content-type')?.startsWith('application/json')) throw new ApiError('badRequest')
    const raw = await request.text()
    if (raw.length > 4096) throw new ApiError('badRequest', 413)
    let input: unknown
    try { input = JSON.parse(raw) } catch { throw new ApiError('badRequest') }
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ApiError('badRequest')
    const { data, session } = await dispatch(request, input as Record<string, unknown>)
    const response = NextResponse.json({ data }, { headers: { 'Cache-Control': 'no-store' } })
    if (session !== undefined) response.cookies.set(sessionCookie, session, {
      httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/',
      maxAge: session ? 30 * 24 * 60 * 60 : 0,
    })
    return response
  } catch (error) {
    if (!(error instanceof ApiError)) console.error('Durak request failed', error instanceof Error ? error.name : 'unknown')
    return NextResponse.json({ error: error instanceof ApiError ? error.code : 'unknown' }, {
      status: error instanceof ApiError ? error.status : 500,
      headers: { 'Cache-Control': 'no-store' },
    })
  }
}
