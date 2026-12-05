'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import type { Square } from 'chess.js'
import { arcadeName } from '../../lib/brand'
import { translate } from '../../lib/i18n'
import { chessRequest, type RoomView } from '../../lib/chess/online'
import { clocksAt, controls, createMatch, currentFen, finish, opposite, pieceNames, playMove, promotions, settleClock, turn, variants,
  type ChessMove, type Match, type Promotion, type Result, type Side, type TimeControl } from '../../lib/chess/rules'
import { createStockfish, type Difficulty } from '../../lib/chess/stockfish'
import { ArcadeAccount } from '../arcade-account'
import { Board } from './board'
import { Piece } from './piece'

const roomKey = 'eclipsar:chess-room'
const standardPreview = createMatch('standard', '10+5', null)
const english = translate('en')
const difficultyNames: Record<Difficulty, string> = { beginner: 'Beginner', casual: 'Casual', strong: 'Strong', expert: 'Expert' }
const errorMessages: Record<string, string> = {
  auth: 'Sign in or create an Eclipsar account to play online.',
  offline: 'Could not reach Chess online. Try again in a moment.',
  missingRoom: 'That room could not be found.',
  full: 'That private room is full.',
  stale: 'The position changed. Try again after it refreshes.',
  turn: 'Wait for your turn.',
  illegal: 'That move or draw claim is unavailable.',
  rate: 'Too many requests. Try again in a moment.',
  finished: 'This game has ended.',
  engine: 'Stockfish could not respond. Retry the engine to continue.',
}
const reasons: Record<Result['reason'], string> = {
  mate: 'Checkmate', stalemate: 'Stalemate', dead: 'Dead position', repetition: 'Position repeated',
  'move-limit': 'Move limit reached', agreement: 'Draw by agreement', time: 'Time expired', resignation: 'Resignation',
}
const sideName = (side: Side) => side === 'w' ? 'White' : 'Black'

function rememberRoom(code: string | null) {
  try {
    if (code) localStorage.setItem(roomKey, code)
    else localStorage.removeItem(roomKey)
  } catch { /* The current session can continue without storage. */ }
}

function Clock({ time, active, name, side }: { time: number; active: boolean; name: string; side: Side }) {
  const seconds = Math.ceil(time / 1000)
  const display = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  return <div className={`chess-player ${active ? 'clock-active' : ''}`}>
    <span className={`chess-player-mark side-${side}`} aria-hidden />
    <div><strong>{name}</strong><small>{sideName(side)}</small></div>
    <time role="timer" aria-label={`${sideName(side)} clock`} className={time <= 20_000 ? 'clock-low' : ''}>{display}</time>
  </div>
}

function PromotionDialog({ side, choose, dismiss }: { side: Side; choose: (type: Promotion) => void; dismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} className="chess-promotion" aria-labelledby="chess-promotion-title"
    onCancel={event => { event.preventDefault(); dismiss() }}>
    <h2 id="chess-promotion-title">Promote pawn</h2>
    <div>{promotions.map(type => <button key={type} type="button" aria-label={`Promote to ${pieceNames[type]}`} onClick={() => choose(type)}>
      <Piece type={type} color={side} />
    </button>)}</div>
    <button className="button quiet" onClick={dismiss}>Cancel</button>
  </dialog>
}

export default function ChessClient() {
  const [mode, setMode] = useState<'bot' | 'online'>('bot')
  const [time, setTime] = useState<TimeControl>('10+5')
  const [difficulty, setDifficulty] = useState<Difficulty>('casual')
  const [seat, setSeat] = useState<'random' | Side>('w')
  const [localSeat, setLocalSeat] = useState<Side>('w')
  const [orientation, setOrientation] = useState<Side>('w')
  const [local, setLocal] = useState<Match | null>(null)
  const [room, setRoom] = useState<RoomView | null>(null)
  const roomRef = useRef<RoomView | null>(null)
  const [input, setInput] = useState('')
  const [now, setNow] = useState(0)
  const [offset, setOffset] = useState(0)
  const [error, setError] = useState('')
  const [networkError, setNetworkError] = useState(false)
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const started = useRef(false)
  const [selected, setSelected] = useState<Square | null>(null)
  const [review, setReview] = useState<number | null>(null)
  const [promotion, setPromotion] = useState<ChessMove | null>(null)
  const [armed, setArmed] = useState<'offer' | 'claim' | null>(null)
  const [copyStatus, setCopyStatus] = useState('')
  const [confirmResign, setConfirmResign] = useState(false)
  const [engineError, setEngineError] = useState(false)
  const engine = useRef<ReturnType<typeof createStockfish> | null>(null)
  const historyList = useRef<HTMLDivElement>(null)

  const roomCode = room?.code
  const match = room?.match ?? local ?? standardPreview
  const mySide = room?.seat ?? localSeat
  const live = Boolean((room?.status === 'playing' || local) && !match.result)
  const canAct = live && turn(match) === mySide && !busy
  const cursor = review ?? match.history.length
  const rules = variants[match.variant]
  const currentClaim = canAct && rules.claim(match)
  const displayedClock = clocksAt(match, room ? now - offset : now)
  const botTurn = Boolean(local && !local.result && turn(local) !== localSeat)

  const applyRoom = useCallback((incoming: RoomView, entering = false) => {
    const current = roomRef.current
    if (!entering && (current?.code !== incoming.code || current.revision > incoming.revision)) return
    const received = Date.now()
    roomRef.current = incoming
    setRoom(incoming)
    setNow(received)
    setOffset(received - incoming.serverTime)
    setNetworkError(false)
    if (entering) {
      rememberRoom(incoming.code)
      setMode('online')
      setOrientation(incoming.seat)
      setReview(null)
    }
  }, [])

  useEffect(() => {
    const abort = new AbortController()
    const invite = new URLSearchParams(location.search).get('room')
    const timer = setTimeout(() => {
      if (invite) {
        setMode('online')
        setInput(invite.toUpperCase().slice(0, 12))
        return
      }
      let previous: string | null = null
      try { previous = localStorage.getItem(roomKey) } catch { /* Storage is optional. */ }
      if (!previous || started.current || lock.current) return
      void chessRequest<RoomView>('get', { code: previous }, abort.signal)
        .then(incoming => { if (!abort.signal.aborted && !started.current && !lock.current && !roomRef.current) applyRoom(incoming, true) })
        .catch(issue => { if (!abort.signal.aborted && !lock.current && !roomRef.current &&
          (issue.message === 'missingRoom' || issue.message === 'auth')) rememberRoom(null) })
    }, 0)
    return () => { abort.abort(); clearTimeout(timer) }
  }, [applyRoom])

  useEffect(() => {
    if (!roomCode || room?.status === 'ended') return
    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function poll() {
      try {
        const incoming = await chessRequest<RoomView>('get', { code: roomCode }, abort.signal)
        if (!abort.signal.aborted) applyRoom(incoming)
      } catch (issue) {
        if (abort.signal.aborted) return
        const code = issue instanceof Error ? issue.message : 'offline'
        if ((code === 'auth' || code === 'missingRoom') && !lock.current && roomRef.current?.code === roomCode) {
          roomRef.current = null
          setRoom(null)
          rememberRoom(null)
          setError(code)
          return
        }
        setNetworkError(true)
      }
      if (!abort.signal.aborted) timer = setTimeout(poll, 1100)
    }
    timer = setTimeout(poll, 650)
    return () => { abort.abort(); clearTimeout(timer) }
  }, [roomCode, room?.status, applyRoom])

  useEffect(() => {
    if (!live) return
    const timer = setInterval(() => {
      const current = Date.now()
      setNow(current)
      setLocal(previous => previous && settleClock(previous, current))
    }, 125)
    return () => clearInterval(timer)
  }, [live])

  useEffect(() => () => engine.current?.close(), [])

  useEffect(() => {
    if (!local || !botTurn || engineError) return
    const abort = new AbortController()
    const timer = setTimeout(() => {
      const doMove = async () => {
        const activeRules = variants[local.variant]
        const claim = activeRules.claim(local)
        if (claim) {
          setLocal(current => current === local ? finish(local, claim, Date.now()) : current)
          return
        }
        engine.current ??= createStockfish()
        const move = await engine.current.search(local, difficulty, abort.signal)
        const next = playMove(local, opposite(localSeat), move, Date.now())
        if (!next) throw new Error('engine')
        if (!abort.signal.aborted) setLocal(current => current === local ? next : current)
      }
      void doMove().catch(() => {
        if (!abort.signal.aborted) {
          engine.current?.close()
          engine.current = null
          setEngineError(true)
        }
      })
    }, 230)
    return () => {
      clearTimeout(timer)
      // Cancel only an outstanding search. A completed worker can be reused.
      abort.abort()
      if (engine.current?.closed) {
        engine.current.close()
        engine.current = null
      }
    }
  }, [botTurn, difficulty, engineError, local, localSeat])

  useEffect(() => {
    if (review === null && historyList.current) historyList.current.scrollTop = historyList.current.scrollHeight
  }, [match.history.length, review])

  function resetBoard() {
    setSelected(null)
    setPromotion(null)
    setReview(null)
    setArmed(null)
    setConfirmResign(false)
    setCopyStatus('')
  }

  function startComputer() {
    started.current = true
    const side = seat === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : seat
    const at = Date.now()
    resetBoard()
    setNow(at)
    setError('')
    setEngineError(false)
    setLocalSeat(side)
    setOrientation(side)
    setLocal(createMatch('standard', time, at))
  }

  async function online(op: string, extra = {}) {
    if (lock.current) return
    lock.current = true
    started.current = true
    setBusy(true)
    setError('')
    try {
      const previous = roomRef.current
      const result = await chessRequest<RoomView | null>(op, { code: previous?.code ?? input.trim(), revision: previous?.revision,
        control: time, variant: 'standard', seat, ...extra })
      if (result) {
        if (!previous) resetBoard()
        applyRoom(result, !previous)
      } else {
        roomRef.current = null
        setRoom(null)
        rememberRoom(null)
        setNetworkError(false)
      }
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'offline')
    } finally { lock.current = false; setBusy(false) }
  }

  function commitMove(move: ChessMove) {
    setSelected(null)
    setPromotion(null)
    const intent = armed
    setArmed(null)
    if (room) void online(intent === 'claim' ? 'claim' : 'move', { move, offer: intent === 'offer' })
    else if (local) {
      const now = Date.now()
      const current = settleClock(local, now)
      if (current.result) { setLocal(current); return }
      if (intent === 'claim') {
        const result = rules.claim(current, move)
        if (result) setLocal(finish(current, result, now))
        else setError('illegal')
      } else {
        const next = playMove(current, localSeat, move, now)
        if (next) setLocal(next)
      }
    }
  }

  function movePiece(from: Square, to: Square) {
    if (!canAct || cursor !== match.history.length) return
    setError('')
    const legal = rules.legal(currentFen(match), from).filter(candidate => candidate.to === to)
    if (legal.some(candidate => candidate.promotion)) setPromotion({ from, to })
    else if (legal.length) commitMove({ from, to })
  }

  function claimDraw() {
    setError('')
    if (room) void online('claim')
    else if (local && currentClaim) {
      const now = Date.now()
      const timed = settleClock(local, now)
      setLocal(timed.result ? timed : finish(local, currentClaim, now))
    }
  }

  function resign() {
    setConfirmResign(false)
    if (room) void online('resign')
    else if (local) {
      const winner = opposite(localSeat)
      const now = Date.now()
      const settled = settleClock(local, now)
      setLocal(settled.result ? settled : finish(local, { winner: rules.canMate(currentFen(local), winner) ? winner : null, reason: 'resignation' }, now))
    }
  }

  function toLobby() {
    resetBoard()
    setError('')
    setLocal(null)
    roomRef.current = null
    setRoom(null)
    rememberRoom(null)
  }

  async function copyInvite() {
    if (!room) return
    try {
      await navigator.clipboard.writeText(new URL('/chess?room=' + room.code, location.href).href)
      setCopyStatus('Invite copied')
    } catch { setCopyStatus('Share the room code shown above.') }
  }

  function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void online('join')
  }

  function player(side: Side) {
    if (room) return room.players[side] ?? 'Waiting for opponent'
    if (local) return side === localSeat ? 'You' : 'Stockfish'
    return sideName(side)
  }

  const otherSide = opposite(orientation)
  const issue = errorMessages[engineError && botTurn ? 'engine' : error] ?? (error ? errorMessages.offline : '')
  const status = match.result ? `${match.result.winner ? sideName(match.result.winner) + ' wins' : 'Draw'} · ${reasons[match.result.reason]}`
    : room?.status === 'waiting' ? (room.visibility === 'public' ? 'Searching for an opponent…' : 'Waiting for a friend…')
      : botTurn ? 'Stockfish is thinking…' : live ? `${sideName(turn(match))} to move` : 'New game'

  return <div className="shell chess-shell">
    <header className="site-header"><div className="header-inner chess-header">
      <Link className="brand arcade-brand" aria-label="Home" href="/"><i aria-hidden />{arcadeName}</Link>
      <ArcadeAccount t={english} />
    </div></header>
    <main className="chess-main">
      <div className="chess-title"><h1>Chess</h1>
        <nav className="chess-title-links" aria-label="Chess links">
          <Link href="/rankings/chess" className="chess-back">Elo rankings</Link>
          <Link href="/" className="chess-back">Game room</Link>
        </nav>
      </div>
      <div className="chess-layout">
        <section className="chess-table" aria-label="Match">
          <Clock time={displayedClock[otherSide]} active={live && turn(match) === otherSide} name={player(otherSide)} side={otherSide} />
          <div className="chess-frame">
            <Board match={match} cursor={cursor} side={orientation} enabled={canAct} selected={selected} select={setSelected} move={movePiece} />
          </div>
          <Clock time={displayedClock[orientation]} active={live && turn(match) === orientation} name={player(orientation)} side={orientation} />
        </section>

        <aside className="chess-sidebar" aria-label="Game controls">
          <section className="chess-panel">
            <h2 aria-live="polite">{status}</h2>
            {!(local || room) ? <>
              <div className="chess-tabs" role="group" aria-label="Game mode">
                <button aria-pressed={mode === 'bot'} onClick={() => { setMode('bot'); setError('') }}>Computer</button>
                <button aria-pressed={mode === 'online'} onClick={() => { setMode('online'); setError('') }}>Online</button>
              </div>
              <div className="chess-settings">
                {mode === 'bot' && <label>Difficulty<select value={difficulty} onChange={event => setDifficulty(event.target.value as Difficulty)}>
                  {Object.entries(difficultyNames).map(([id, name]) => <option value={id} key={id}>{name}</option>)}
                </select></label>}
                <label>Time control<select value={time} onChange={event => setTime(event.target.value as TimeControl)}>
                  {controls.map(value => <option key={value}>{value}</option>)}
                </select></label>
                <label>Play as<select value={seat} onChange={event => setSeat(event.target.value as Side | 'random')}>
                  <option value="w">White</option><option value="b">Black</option><option value="random">Random</option>
                </select></label>
              </div>
              {mode === 'bot' ? <button className="button gold chess-wide" onClick={startComputer}>Play Stockfish</button> : <>
                <button className="button gold chess-wide" disabled={busy} onClick={() => void online('queue')}>Find opponent</button>
                <p className="chess-detail">Public games affect Elo.</p>
                <button className="button quiet chess-wide" disabled={busy} onClick={() => void online('create')}>Create private room</button>
                <form className="chess-join" onSubmit={join}>
                  <label htmlFor="chess-room-code">Private room code</label>
                  <div><input id="chess-room-code" autoComplete="off" value={input} maxLength={12}
                    onChange={event => setInput(event.target.value.toUpperCase())} placeholder="CH…" required />
                  <button className="button quiet" disabled={busy}>Join room</button></div>
                </form>
              </>}
            </> : room?.status === 'waiting' ? <>
              <p className="chess-detail">{match.control} · {sideName(room.seat)}</p>
              {room.visibility === 'private' && <div className="chess-invite"><code>{room.code}</code>
                <button className="button quiet" onClick={() => void copyInvite()}>Copy invite</button>
                <small aria-live="polite">{copyStatus}</small>
              </div>}
              <button className="button quiet chess-wide" disabled={busy} onClick={() => void online('cancel')}>Cancel</button>
            </> : <>
              <p className="chess-detail">{match.control} · {room ? sideName(mySide) : difficultyNames[difficulty]}</p>
              {match.result ? <button className="button gold chess-wide" onClick={toLobby}>New game</button> : <>
                {engineError && botTurn && <button className="button gold chess-wide" onClick={() => setEngineError(false)}>Retry Stockfish</button>}
                {currentClaim && <button className="button quiet chess-wide" onClick={claimDraw}>Claim draw</button>}
                {room && match.offer === opposite(mySide) && <button className="button quiet chess-wide" disabled={busy} onClick={() => void online('accept')}>Accept draw</button>}
                <div className="chess-actions">
                  {room && <button className="button quiet" aria-pressed={armed === 'offer'} disabled={!canAct}
                    onClick={() => setArmed(armed === 'offer' ? null : 'offer')}>Offer draw</button>}
                  <button className="button quiet" aria-pressed={armed === 'claim'} disabled={!canAct}
                    onClick={() => setArmed(armed === 'claim' ? null : 'claim')}>Claim with move</button>
                  <button className="button quiet" disabled={busy} onClick={() => setConfirmResign(!confirmResign)}>Resign</button>
                </div>
                {armed && <p className="chess-detail">{armed === 'offer' ? 'Play a move to send the draw offer.' : 'Select the move that completes a valid draw claim.'}</p>}
                {confirmResign && <div className="chess-actions"><button className="button gold" disabled={busy} onClick={resign}>Confirm resignation</button>
                  <button className="button quiet" onClick={() => setConfirmResign(false)}>Cancel</button></div>}
              </>}
            </>}
            {networkError && <p className="chess-detail" role="status">Reconnecting…</p>}
            {issue && <p className="chess-error" role="alert">{issue}</p>}
          </section>

          <section className="chess-panel chess-history">
            <div className="chess-history-title"><h2>Moves</h2><button className="button quiet" onClick={() => setOrientation(opposite(orientation))}>Flip board</button></div>
            <div className="chess-moves" ref={historyList}>
              {match.history.length === 0 ? <p className="chess-detail">Your moves will appear here.</p> :
                Array.from({ length: Math.ceil(match.history.length / 2) }, (_, index) =>
                  <div className="chess-move-row" key={index}><span>{index + 1}.</span>
                    {match.history.slice(index * 2, index * 2 + 2).map((ply, side) => {
                      const at = index * 2 + side + 1
                      return <button key={at} aria-current={cursor === at ? 'step' : undefined}
                        onClick={() => { setReview(at === match.history.length ? null : at); setSelected(null) }}>{ply.san}</button>
                    })}
                  </div>)}
            </div>
            <div className="chess-review">
              <button aria-label="First position" disabled={!cursor} onClick={() => { setReview(0); setSelected(null) }}>«</button>
              <button aria-label="Previous move" disabled={!cursor} onClick={() => { setReview(cursor - 1); setSelected(null) }}>‹</button>
              <button aria-label="Next move" disabled={cursor >= match.history.length} onClick={() => setReview(cursor + 1 === match.history.length ? null : cursor + 1)}>›</button>
              <button aria-label="Latest position" disabled={cursor >= match.history.length} onClick={() => setReview(null)}>»</button>
            </div>
          </section>
          <div className="chess-credits"><a href="/chess-engine/SOURCE.txt">Stockfish source</a><a href="/chess-engine/LICENSE.txt">GPLv3</a></div>
        </aside>
      </div>
    </main>
    {promotion && canAct && <PromotionDialog side={mySide} dismiss={() => setPromotion(null)}
      choose={type => commitMove({ ...promotion, promotion: type })} />}
  </div>
}
