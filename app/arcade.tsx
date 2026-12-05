'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { arcadeName, durakPath } from '../lib/brand'
import { languages, translate, type Locale } from '../lib/i18n'
import { CardFace } from './cards'
import { ArcadeAccount } from './arcade-account'
import { briarwatch } from '../lib/arcade-games'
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
      <h1>{t('arcade')}</h1>
      <article className="arcade-game">
        <div className="arcade-game-copy">
          <h2>Durak</h2>
          <p>{t('intro')}</p>
          <p className="muted">{t('classic')} · {t('transfer')} · 2–6 {t('seats').toLocaleLowerCase(locale)}</p>
          <div className="actions">
            <Link className="button gold" href={durakPath}>{t('start')} <span aria-hidden="true">→</span></Link>
            <Link className="button quiet" href={durakPath + '#tutorial'}>{t('tutorial')}</Link>
          </div>
        </div>
        <div className="arcade-art" aria-hidden="true">
          <div className="arcade-card"><CardFace card="h12" /></div>
          <div className="arcade-card"><CardFace card="s14" /></div>
        </div>
      </article>
      <article className="arcade-game" style={{ marginTop: 24, backgroundSize:'cover', backgroundPosition:'center',
        backgroundImage: `linear-gradient(90deg,#0b1719 4%,#0b1719de 33%,#0b17191c 100%),url(${briarArt?.cover ?? briarwatch.cover})` }}>
        <div className="arcade-game-copy">
          <h2>{briarArt?.logo && <span className="arcade-pack-logo" aria-hidden style={{ backgroundImage: `url(${briarArt.logo})` }} />}{briarArt?.name ?? briarwatch.name}</h2>
          <p>{locale === 'it' ? 'Proteggi le serre dalle macchine predatrici.' : 'Defend a solarpunk greenhouse from clockwork raiders.'}</p>
          <p className="muted">{locale === 'it' ? 'Campagna infinita · Duello · Cooperativa' : 'Infinite campaign · Duel · Co-op survival'}</p>
          <div className="actions"><Link className="button gold" href={briarwatch.href}>{locale === 'it' ? 'Entra nelle serre' : 'Enter greenhouse'} <span aria-hidden>→</span></Link></div>
        </div>
      </article>
    </main>
  </div>
}
