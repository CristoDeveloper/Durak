'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { errorText, type Translate } from '../lib/i18n'
import type { Profile } from '../lib/online'

type Mode = 'login' | 'register'
type Account = Pick<Profile, 'name'>

async function accountRequest<T>(op: string, input = {}, signal = AbortSignal.timeout(10000)): Promise<T> {
  const response = await fetch('/api/durak', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...input, op }),
    signal,
  })
  const body = await response.json() as { data: T; error?: string }
  if (!response.ok) throw new Error(body.error ?? 'unknown')
  return body.data
}

export function ArcadeAccount({ t }: { t: Translate }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [account, setAccount] = useState<Account | null | undefined>(undefined)
  const [mode, setMode] = useState<Mode>('login')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    void accountRequest<Account | null>('profile', {}, AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]))
      .then(profile => { if (!controller.signal.aborted) setAccount(profile) })
      .catch(() => { if (!controller.signal.aborted) setAccount(null) })
    return () => controller.abort()
  }, [])

  function open(next: Mode) {
    setMode(next)
    setError('')
    setPassword('')
    if (!dialog.current?.open) dialog.current?.showModal()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      setAccount(await accountRequest<Account>(mode, { name, password }))
      setName('')
      setPassword('')
      dialog.current?.close()
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'unknown')
    } finally { setBusy(false) }
  }

  async function signOut() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await accountRequest('logout')
      setAccount(null)
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'unknown')
    } finally { setBusy(false) }
  }

  const title = t(mode === 'register' ? 'register' : 'signIn')

  return <div className="portal-account">
    <div className="portal-account-actions">
      {account ? <>
        <strong className="portal-account-name" title={account.name}>{account.name}</strong>
        <button type="button" className="button quiet" disabled={busy} onClick={() => void signOut()}>{t('logout')}</button>
      </> : <>
        <button type="button" className="button quiet" disabled={account === undefined} onClick={() => open('login')}>{t('signIn')}</button>
        <button type="button" className="button gold" disabled={account === undefined} onClick={() => open('register')}>{t('register')}</button>
      </>}
    </div>
    {account && error && <p className="portal-account-error" role="alert">{errorText(t, error)}</p>}
    <dialog ref={dialog} className="portal-account-dialog panel" aria-labelledby="portal-account-title"
      onCancel={event => { if (busy) event.preventDefault() }}
      onClose={() => { setPassword(''); setError('') }}>
      <header className="portal-account-heading">
        <h2 id="portal-account-title">{title}</h2>
        <button type="button" className="button quiet" aria-label={t('back')} disabled={busy} onClick={() => dialog.current?.close()}>×</button>
      </header>
      <form className="portal-account-form" onSubmit={submit}>
        <label>{t('name')}<input name="username" autoComplete="username" required minLength={2} maxLength={24}
          value={name} onChange={event => setName(event.target.value)} disabled={busy} /></label>
        <label>{t('password')}<input name="password" type="password" required minLength={8} maxLength={72}
          autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
          value={password} onChange={event => setPassword(event.target.value)} disabled={busy} /></label>
        {mode === 'register' && <p className="muted">{t('signUpHint')}</p>}
        {error && <p role="alert" className="portal-account-error">{errorText(t, error)}</p>}
        <button type="submit" className="button gold" disabled={busy}>{title}</button>
      </form>
      <button type="button" className="text-button" disabled={busy} onClick={() => open(mode === 'register' ? 'login' : 'register')}>
        {t(mode === 'register' ? 'signIn' : 'register')}
      </button>
    </dialog>
  </div>
}
