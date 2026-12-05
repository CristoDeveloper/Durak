'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { arcadeName, durakPath } from '../lib/brand'
import { languages, translate, type Locale } from '../lib/i18n'
import { CardFace } from './cards'
import { ArcadeAccount } from './arcade-account'
import { arcadeGames } from '../lib/arcade-games'
import { rankingPath } from '../lib/rankings'
import { Piece } from './chess/piece'
import { savedGameArt } from '../lib/briar-pack'

export default function Arcade() {
  const [locale, setLocale] = useState<Locale>('en')
  const [briarArt, setBriarArt] = useState<{ name?: string; logo?: string; cover?: string }>()
  const t = translate(locale)

  useEffect(() => {
    if (location.hash || new URLSearchParams(location.search).has('room')) {
      location.replace(durakPath + location.search + location.hash)
      return
    }
    const timer = window.setTimeout(() => {
      try {
        const previous = JSON.parse(localStorage.getItem('durak:preferences') ?? '{}')
        if (previous.locale && Object.hasOwn(languages,previous.locale)) {
          setLocale(previous.locale)
          document.documentElement.lang = previous.locale
        }
      } catch { /* The arcade also works without storage. */ }
    }, 0)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    let active = true
    const urls: string[] = []
    const localUrl = (file?: Blob) => {
      if (!file) return
      const url = URL.createObjectURL(file)
      urls.push(url)
      return url
    }
    void savedGameArt().then(art => {
      if (active && art) setBriarArt({ name: art.name, logo: localUrl(art.logo), cover: localUrl(art.cover) })
    }).catch(() => undefined)
    return () => { active = false; urls.forEach(url => URL.revokeObjectURL(url)) }
  }, [])

  function changeLanguage(value: Locale) {
    setLocale(value)
    document.documentElement.lang = value
    try {
      const previous = JSON.parse(localStorage.getItem('durak:preferences') ?? '{}')
      localStorage.setItem('durak:preferences', JSON.stringify({ ...previous, locale: value }))
    } catch { /* Keep the language for this visit. */ }
  }

  return <div className="shell">
    <header className="site-header"><div className="header-inner">
      <Link className="brand arcade-brand" href="/"><i aria-hidden="true" />{arcadeName}</Link>
      <div className="header-tools portal-header-tools">
        <ArcadeAccount t={t} />
        <label className="header-language arcade-language"><span className="sr-only">{t('language')}</span>
          <select value={locale} onChange={event => changeLanguage(event.target.value as Locale)}>
            {Object.entries(languages).map(([code,label]) => <option key={code} value={code} lang={code}>{label}</option>)}
          </select>
        </label>
      </div>
    </div></header>
    <main className="wrap arcade-main">
      <div className="arcade-title">
        <h1>{t('arcade')}</h1>
        <Link className="button quiet" href={rankingPath('global')}>{locale === 'it' ? 'Classifiche Elo' : 'Elo rankings'}</Link>
      </div>
      <div className="arcade-grid">
        {arcadeGames.map(game => {
          const garden = game.id === 'briarwatch'
          const cards = game.id === 'durak'
          const name = garden ? briarArt?.name ?? game.name : game.name
          const play = cards ? t('start') : garden ? (locale === 'it' ? 'Entra nelle serre' : 'Enter greenhouse')
            : (locale === 'it' ? 'Gioca a Chess' : 'Play Chess')
          return <article className="arcade-game" key={game.id}>
            <Link href={game.href} className={`arcade-cover cover-${game.id}`} aria-hidden="true" tabIndex={-1}
              style={garden ? { backgroundImage: `url(${briarArt?.cover ?? game.cover})` } : undefined}>
              {cards && <><div className="arcade-card"><CardFace card="h12" /></div>
                <div className="arcade-card"><CardFace card="s14" /></div></>}
              {game.id === 'chess' && <><span className="arcade-chess-pattern" />
                <span className="arcade-chess-piece"><Piece type="n" color="w" /></span></>}
            </Link>
            <div className="arcade-game-copy">
              <h2>{garden && briarArt?.logo && <span className="arcade-pack-logo" aria-hidden
                style={{ backgroundImage: `url(${briarArt.logo})` }} />}{name}</h2>
              <p>{cards ? `${t('classic')} · ${t('transfer')}` : garden
                ? (locale === 'it' ? 'Campagna · Duello · Cooperativa' : 'Campaign · Duel · Co-op')
                : (locale === 'it' ? 'Stockfish · Multiplayer online' : 'Stockfish · Online multiplayer')}</p>
              <div className="actions">
                <Link className="button gold" href={game.href}>{play}</Link>
                <Link className="button quiet" href={rankingPath(game.id)} aria-label={'Elo · ' + name}>Elo</Link>
                {cards && <Link className="button quiet" href={durakPath + '#tutorial'}>{t('tutorial')}</Link>}
              </div>
            </div>
          </article>
        })}
      </div>
    </main>
  </div>
}
