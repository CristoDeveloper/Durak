'use client'

import Link from 'next/link'
import { useSyncExternalStore } from 'react'
import { arcadeGames } from '../../lib/arcade-games'
import { arcadeName } from '../../lib/brand'
import { baseElo, globalGames, placementGames, rankingGames, rankingPath, type Rankings, type RankingScope } from '../../lib/rankings'

const strings = {
  it: {
    title: 'Classifiche', home: 'Sala giochi', global: 'Globale', rank: 'Pos.', name: 'Giocatore', played: 'Partite',
    wins: 'Vinte', draws: 'Patte', losses: 'Perse', average: 'Elo medio', profile: 'Il tuo Elo',
    recent: 'Ultime variazioni', rules: 'Come funziona l’Elo', noGame: 'La classifica si apre con la prima partita pubblica valida.',
    noGlobal: 'Per entrare in classifica servono cinque partite classificate in almeno due giochi.',
    offline: 'La classifica è temporaneamente indisponibile.', signIn: 'Accedi dalla sala giochi per vedere il tuo punteggio e le ultime variazioni.',
    openGame: 'Apri gioco', provisional: 'Piazzamento', qualified: 'Giochi qualificati', win: 'Vittoria', draw: 'Patta', loss: 'Sconfitta',
    base: 'Valore di partenza', formula: 'Il punteggio parte da 1200. Una vittoria contro un avversario più forte vale di più. Le prime cinque partite muovono di più il punteggio. Dopo due incontri con la stessa persona in 24 ore, la variazione si riduce.',
    eligibility: 'Contano le partite pubbliche tra persone. Bot, stanze private, cooperativa e abbandoni a partita appena iniziata sono fuori classifica.',
    mean: 'Durak, Chess e Briarwatch pesano un terzo ciascuno. Un gioco intatto vale 1200 e, durante il piazzamento, lo scarto da 1200 cresce in proporzione alle partite completate.',
    modes: { durak: 'Partite pubbliche, classiche e con trasferimento.', chess: 'Partite pubbliche a scacchi standard.', briarwatch: 'Duelli pubblici tra difensore e incursore.' },
  },
  en: {
    title: 'Rankings', home: 'Game room', global: 'Global', rank: 'Rank', name: 'Player', played: 'Played',
    wins: 'Wins', draws: 'Draws', losses: 'Losses', average: 'Average Elo', profile: 'Your Elo',
    recent: 'Recent changes', rules: 'How Elo works', noGame: 'The first eligible public match will appear here.',
    noGlobal: 'Play five rated matches in at least two games to appear on this board.',
    offline: 'The rankings are temporarily unavailable.', signIn: 'Sign in from the game room to see your rating and recent results.',
    openGame: 'Open game', provisional: 'Placement', qualified: 'Qualified games', win: 'Win', draw: 'Draw', loss: 'Loss',
    base: 'Starting value', formula: 'Everyone starts at 1200. Beating a stronger opponent earns more points. Your first five matches move the rating faster. After two meetings with the same opponent in 24 hours, rating changes get smaller.',
    eligibility: 'Public matches between people count. Bots, private rooms, co-op and very early abandonments are unrated.',
    mean: 'Durak, Chess and Briarwatch each count for one third. Unplayed games use 1200. During placements, a title’s difference from 1200 counts in proportion to matches played.',
    modes: { durak: 'Public Classic and Transfer matches.', chess: 'Public standard chess matches.', briarwatch: 'Public duels between growers and raiders.' },
  },
} as const

function localeSnapshot() {
  let pref: unknown
  try { pref = JSON.parse(localStorage.getItem('durak:preferences') ?? '{}').locale } catch { /* Use the browser language. */ }
  return (pref === 'it' || (!pref && navigator.language.toLowerCase().startsWith('it'))) ? 'it' : 'en'
}
function observeLocale(callback: () => void) {
  window.addEventListener('storage', callback)
  return () => window.removeEventListener('storage', callback)
}
const english = () => 'en' as const

export function RankingsBoard({ scope, data }: { scope: RankingScope; data: Rankings | null }) {
  const language = useSyncExternalStore(observeLocale, localeSnapshot, english)
  const t = strings[language]
  const global = scope === 'global'
  const selected = arcadeGames.find(game => game.id === scope)
  const number = new Intl.NumberFormat(language)
  const delta = new Intl.NumberFormat(language, { signDisplay: 'exceptZero', maximumFractionDigits: 1 })
  const day = new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short' })
  const own = data?.me
  const placement = (games: number) => t.provisional + ' ' + Math.min(games, placementGames) + '/' + placementGames

  return <div className="shell elo-shell" lang={language}>
    <header className="site-header"><div className="header-inner elo-header">
      <Link className="brand arcade-brand" href="/"><i aria-hidden />{arcadeName}</Link>
      <Link href="/" className="nav-link">{t.home}</Link>
    </div></header>
    <main className="elo-main">
      <div className="elo-title">
        <h1>{t.title}</h1>
        {selected && <Link className="button quiet" href={selected.href}>{t.openGame} <span aria-hidden>↗</span></Link>}
      </div>
      <nav className="elo-tabs" aria-label={t.title}>
        <Link aria-current={global ? 'page' : undefined} href={rankingPath('global')}>{t.global}</Link>
        {arcadeGames.map(game => <Link key={game.id} aria-current={scope === game.id ? 'page' : undefined}
          href={rankingPath(game.id)}>{game.name}</Link>)}
      </nav>
      <div className="elo-grid">
        <section className="elo-board" aria-label={global ? t.global : selected?.name}>
          <div className="elo-board-heading">
            <h2>{global ? t.global : selected?.name}</h2>
            <p>{scope === 'global' ? t.mean : t.modes[scope]}</p>
          </div>
          {data?.rows.length ? <div className="elo-table-wrap">
            <table className="elo-table">
              <thead><tr><th scope="col">{t.rank}</th><th scope="col">{t.name}</th>
                {global ? <><th scope="col">{t.average}</th>{arcadeGames.map(game => <th scope="col" key={game.id}>{game.name}</th>)}</>
                  : <><th scope="col">Elo</th><th scope="col">{t.played}</th><th scope="col">{t.wins}</th>
                    <th scope="col">{t.draws}</th><th scope="col">{t.losses}</th></>}
              </tr></thead>
              <tbody>{data.rows.map(row => <tr key={row.name} className={row.name === own?.name ? 'elo-is-me' : undefined}>
                <td>{row.rank}</td>
                <th scope="row">{row.name}{!global && row.games < placementGames && <small>{placement(row.games)}</small>}</th>
                <td className="elo-rating">{number.format(row.rating)}</td>
                {global ? rankingGames.map(game => {
                  const value = row.titles?.[game]
                  return <td key={game} className={!value ? 'elo-baseline' : undefined}
                    title={!value ? t.base : value.games < placementGames ? placement(value.games) : undefined}>
                    {number.format(value?.rating ?? baseElo)}
                  </td>
                }) : <><td>{row.games}</td><td>{row.wins}</td><td>{row.draws}</td><td>{row.losses}</td></>}
              </tr>)}</tbody>
            </table>
          </div> : <p className="elo-empty" role={data === null ? 'status' : undefined}>
            {data === null ? t.offline : global ? t.noGlobal : t.noGame}
          </p>}
        </section>

        <aside className="elo-aside">
          {data && <section className="elo-personal">
            <h2>{t.profile}</h2>
            {data.signedIn ? <>
              <div className="elo-personal-score"><strong>{number.format(own?.rating ?? baseElo)}</strong>
                {own?.rank && <span>#{own.rank}</span>}</div>
              {global ? <p>{t.qualified} {Math.min(own?.qualified ?? 0, globalGames)}/{globalGames}</p>
                : <p>{own && own.games >= placementGames ? own.games + ' ' + t.played.toLocaleLowerCase(language) : placement(own?.games ?? 0)}</p>}
              {data.recent.length > 0 && <><h3>{t.recent}</h3>
                <ul className="elo-recent">{data.recent.map((entry, index) =>
                  <li key={entry.ended_at + index}>
                    <span>{entry.score === 1 ? t.win : entry.score === 0 ? t.loss : t.draw}</span>
                    <time dateTime={entry.ended_at}>{day.format(new Date(entry.ended_at))}</time>
                    <strong className={entry.delta > 0 ? 'elo-gain' : entry.delta < 0 ? 'elo-drop' : undefined}>{delta.format(entry.delta)}</strong>
                  </li>)}
                </ul></>}
            </> : <p>{t.signIn}</p>}
          </section>}
          <details className="elo-explainer"><summary>{t.rules}</summary>
            <p>{t.formula}</p><p>{t.eligibility}</p>{!global && <p>{t.mean}</p>}
          </details>
        </aside>
      </div>
    </main>
  </div>
}
