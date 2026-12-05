import { parseMove, type ChessMove, type Match } from './rules'

export const difficulties = {
  beginner: { skill: 0, time: 160 },
  casual: { skill: 5, time: 260 },
  strong: { skill: 12, time: 600 },
  expert: { skill: 20, time: 1100 },
} as const
export type Difficulty = keyof typeof difficulties

export function createStockfish() {
  const worker = new Worker('/chess-engine/stockfish-19-lite-single.js')
  let ready = false
  let closed = false
  let busy = false
  return {
    get closed() { return closed },
    close() {
      closed = true
      worker.terminate()
    },
    search(match: Match, difficulty: Difficulty, signal: AbortSignal) {
      return new Promise<ChessMove>((resolve, reject) => {
        if (closed || busy || signal.aborted) { reject(new Error('engine')); return }
        busy = true
        const options = difficulties[difficulty]
        function dispose() {
          clearTimeout(timeout)
          signal.removeEventListener('abort', failed)
          worker.removeEventListener('error', failed)
          worker.removeEventListener('message', receive)
          busy = false
        }
        function failed() {
          dispose()
          worker.terminate()
          closed = true
          reject(new Error('engine'))
        }
        function go() {
          const moves = match.history.map(ply => ply.from + ply.to + (ply.promotion ?? '')).join(' ')
          worker.postMessage('setoption name Skill Level value ' + options.skill)
          worker.postMessage('position fen ' + match.initial + (moves ? ' moves ' + moves : ''))
          worker.postMessage('go movetime ' + options.time)
        }
        function receive(event: MessageEvent<string>) {
          for (const raw of String(event.data).split('\n')) {
            const line = raw.trim()
            if (line === 'uciok') worker.postMessage('isready')
            else if (line === 'readyok') {
              ready = true
              go()
            } else if (line.startsWith('bestmove ')) {
              const uci = line.split(' ')[1]
              const move = parseMove({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
              if (!move) { failed(); return }
              dispose()
              resolve(move)
            }
          }
        }
        const timeout = setTimeout(failed, 15_000)
        signal.addEventListener('abort', failed, { once: true })
        worker.addEventListener('error', failed)
        worker.addEventListener('message', receive)
        if (ready) go()
        else worker.postMessage('uci')
      })
    },
  }
}
