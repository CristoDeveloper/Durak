'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { arcadeName, durakPath } from '../lib/brand'
import { languages, translate, type Locale } from '../lib/i18n'
import { CardFace } from './cards'

export default function Arcade() {
  const [locale, setLocale] = useState<Locale>('en')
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
      <label className="header-language arcade-language"><span className="sr-only">{t('language')}</span>
        <select value={locale} onChange={event => changeLanguage(event.target.value as Locale)}>
          {Object.entries(languages).map(([code,label]) => <option key={code} value={code} lang={code}>{label}</option>)}
        </select>
      </label>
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
    </main>
  </div>
}
