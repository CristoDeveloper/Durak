'use client'

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import Link from 'next/link'
import { chooseMove, levels, type Level } from '../lib/bot'
import { allCards, createGame, play, publicView, sameAction, shuffle, type Action, type Game, type Mode } from '../lib/game'
import { errorText, languages, translate, type Key, type Locale, type Translate } from '../lib/i18n'
import { emotes, timerOptions, type Leader, type Listing, type Member, type Profile, type RoomSettings, type RoomView } from '../lib/online'
import { copy, goals, lessonGame } from '../lib/tutorial'
import { durakPath } from '../lib/brand'
import { actionPace, speeds, tempo, type AnimationSpeed, type TableSound } from '../lib/presentation'
import { CardFace, Mark } from './cards'
import { Avatar, Table } from './table'

type Screen = 'home' | 'bots' | 'online' | 'tutorial' | 'rules' | 'leaderboard' | 'profile' | 'settings' | 'auth' | 'lobby' | 'game'
type Preferences = { locale: Locale; sound: boolean; speed: AnimationSpeed; hints: boolean }
const initialPrefs: Preferences = { locale: 'en', sound: true, speed: 'normal', hints: true }
const initialSettings: RoomSettings = { mode: 'classic', size: 2, timer: 45, visibility: 'private', bots: false, level: 'normal' }
const screens: Screen[] = ['home','bots','online','tutorial','rules','leaderboard','profile','settings','auth','lobby','game']

async function api<T>(op: string, input: object = {}): Promise<T> {
  const response = await fetch('/api/durak', {
    method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ ...input, op }),
    signal: AbortSignal.timeout(10000),
  })
  const body = await response.json()
  if (!response.ok) throw new Error(body.error)
  return body.data as T
}

function random(size: number) {
  const pool = new Uint32Array(1)
  const ceiling = Math.floor(4294967296 / size) * size
  do { crypto.getRandomValues(pool) } while (pool[0] >= ceiling)
  return pool[0] % size
}

function formatTime(seconds: number, t: Translate) { return seconds ? `${seconds}s` : t('none') }

function Button({ children, onClick, gold = false, disabled = false }: {
  children: ReactNode; onClick: () => void; gold?: boolean; disabled?: boolean
}) {
  return <button className={`button ${gold ? 'gold' : 'quiet'}`} disabled={disabled} onClick={onClick}>{children}</button>
}

function Field({ name, children }: { name: string; children: ReactNode }) {
  return <label className="field"><span>{name}</span>{children}</label>
}

function Options({ t, config, set, online }: { t: Translate; config: RoomSettings; set: (config: RoomSettings) => void; online?: boolean }) {
  const edit = <K extends keyof RoomSettings>(key: K, value: RoomSettings[K]) => set({ ...config, [key]:value })
  return <div className="option-grid">
    <Field name={t('mode')}><select value={config.mode} onChange={e => edit('mode', e.target.value as Mode)}>
      <option value="classic">{t('classic')}</option><option value="transfer">{t('transfer')}</option></select></Field>
    <Field name={t('seats')}><select value={config.size} onChange={e => edit('size', Number(e.target.value))}>
      {[2,3,4,5,6].map(size => <option key={size}>{size}</option>)}</select></Field>
    {online && <><Field name={t('visibility')}><select value={config.visibility} onChange={e => edit('visibility',e.target.value as RoomSettings['visibility'])}>
      <option value="private">{t('private')}</option><option value="public">{t('public')}</option></select></Field>
      <Field name={t('timer')}><select value={config.timer} onChange={e => edit('timer',Number(e.target.value))}>
        {timerOptions.map(seconds => <option value={seconds} key={seconds}>{formatTime(seconds,t)}</option>)}</select></Field>
      <label className="check"><input type="checkbox" checked={config.bots} onChange={e => edit('bots',e.target.checked)} />{t('fillBots')}</label></>}
    {(!online || config.bots) && <Field name={t('difficulty')}><select value={config.level} onChange={e => edit('level',e.target.value as Level)}>
      {levels.map(level => <option key={level} value={level}>{t(level)}</option>)}</select></Field>}
  </div>
}

function Hero({ t, go }: { t: Translate; go: (screen: Screen) => void }) {
  return <>
    <section className="hero">
      <div className="hero-copy"><span className="eyebrow">{t('cardGame')}</span>
        <h1>{t('hero').split('\n').map((line,i) => <span key={line} className={i ? 'accent-text' : ''}>{line}</span>)}</h1>
        <p>{t('intro')}</p>
        <div className="actions"><Button gold onClick={() => go('online')}>{t('online')} <span aria-hidden>→</span></Button>
          <Button onClick={() => go('bots')}>{t('bots')}</Button></div>
      </div>
      <div className="hero-art" aria-hidden>
        <div className="art-ring ring-one" /><div className="art-ring ring-two" /><div className="art-ring ring-three" />
        <span className="hero-ornament ornament-left">✧</span><span className="hero-ornament ornament-right">✧</span>
        <div className="hero-card far"><CardFace card="d12" /></div>
        <div className="hero-card middle"><CardFace back /></div>
        <div className="hero-card front"><CardFace card="s14" /></div>
        <div className="hero-shadow" /><div className="art-stamp"><Mark /></div>
      </div>
    </section>
    <div className="home-links">
      {([
        ['bots','♠','practice','practiceText'],['online','♣','friends','friendsText'],['tutorial','♦','learn','learnText'],
      ] as const).map(([screen,icon,title,description]) => <button key={screen} className="home-link" onClick={() => go(screen)}>
        <span className="home-icon" aria-hidden>{icon}</span><span><strong>{t(title)}</strong><small>{t(description)}</small></span><i aria-hidden>↗</i>
      </button>)}
    </div>
  </>
}

const ruleCopies: Record<Locale, [string,string,string,string]> = {
  en:['A 36-card deck runs from six through ace. Deal six cards per player. The exposed card sets trump and is drawn last. With six players the dealer’s last card sets trump. The lowest dealt trump opens the first game.',
    'Match the suit with a higher rank or beat a non-trump with any trump. Add a rank already on the table, up to six attacks or the defender’s hand size at the start of the bout. With five or six players only the primary attacker and the player after the defender may throw in.',
    'A defender who takes collects the whole table, including legal throw-ins. A successful defender attacks next. Otherwise play skips them. Refill clockwise from the original attacker, with the final defender last. Once the deck is empty, the last player holding cards loses.',
    'Before any attack card is covered, the defender may play matching cards and transfer to the next active player. The next defender must have enough cards to cover every attack.'],
  it:['Il mazzo da 36 carte va dal sei all’asso. Ogni giocatore riceve sei carte. La carta scoperta indica la briscola e viene pescata per ultima. In sei si scopre l’ultima carta del mazziere. La briscola più bassa distribuita apre la prima partita.',
    'Batti una carta con una superiore dello stesso seme. Una briscola batte ogni altro seme. Aggiungi un valore sul tavolo, fino a sei attacchi o al numero iniziale di carte del difensore. In cinque o sei aggiungono soltanto l’attaccante principale e il giocatore dopo il difensore.',
    'Chi raccoglie prende tutto il tavolo, comprese le carte aggiunte. Chi si difende con successo attacca nella mano successiva. Altrimenti il turno lo salta. Si pesca in senso orario dall’attaccante originario, con il difensore finale per ultimo. Finito il mazzo, perde chi rimane con carte.',
    'Prima di coprire una carta puoi aggiungerne una dello stesso valore e trasferire l’attacco al prossimo giocatore attivo. Deve avere abbastanza carte per coprire tutte le carte di attacco.'],
  ru:['Колода из 36 карт, от шестёрки до туза. У каждого по шесть карт. Открытая карта задаёт козырь и берётся последней. При шести игроках козырь задаёт последняя карта сдающего. Первый ход у младшего козыря.',
    'Карту бьёт старшая той же масти или козырь. Подкидывать можно карты достоинств на столе. Атакующих карт не больше шести и не больше исходной руки защитника. При 5–6 игроках подкидывают основной атакующий и следующий за защитником.',
    'Защитник, который берёт, забирает весь стол. Успешный защитник ходит следующим, иначе его пропускают. Добирают от первого атакующего по часовой стрелке, защитник последним. После окончания колоды проигрывает последний игрок с картами.',
    'До первой защиты можно добавить равную карту и перевести атаку на следующего игрока. У него должно хватать карт для защиты.'],
  uk:['Колода з 36 карт, від шістки до туза. Кожен отримує шість карт. Відкрита карта визначає козир і береться останньою. Для шести гравців козир визначає остання карта того, хто роздає. Першим ходить власник наймолодшого козиря.',
    'Карту б’є старша тієї самої масті або козир. Підкидають карти рангу, який є на столі. Атак не більше шести й не більше кількості карт захисника на початку. Для 5–6 гравців підкидають головний нападник і гравець після захисника.',
    'Захисник, який бере, забирає весь стіл. Після успішного захисту він ходить наступним, інакше його пропускають. Карти добирають від першого нападника за годинниковою стрілкою, захисник останнім. Після вичерпання колоди програє останній гравець із картами.',
    'До першого захисту можна додати рівну карту й перевести атаку на наступного гравця. У нього має бути достатньо карт для захисту.'],
  es: [
    'El mazo de 36 cartas va del seis al as. Cada jugador recibe seis cartas. La carta que queda boca arriba determina el triunfo y se roba al final. Con seis jugadores, la última carta de quien reparte marca el triunfo. El jugador que recibe el triunfo más bajo inicia la primera partida.',
    'Cubre el ataque con una carta más alta del mismo palo o usa un triunfo para vencer a una carta de otro palo. Puedes añadir cartas de cualquier valor presente en la mesa, hasta seis ataques o tantas cartas como tenía el defensor al inicio de la ronda, lo que sea menor. Con cinco o seis jugadores, solo pueden añadir cartas el atacante principal y el jugador situado después del defensor.',
    'Si el defensor recoge, se lleva todas las cartas de la mesa, incluidas las que se hayan añadido. Si la defensa tiene éxito, el defensor inicia el siguiente ataque. Si falla, se salta su turno. Se roba en sentido horario desde el atacante inicial, con el defensor final en último lugar. Una vez agotado el mazo, pierde el último jugador que se queda con cartas.',
    'Antes de cubrir una carta, el defensor puede añadir cartas del mismo valor y transferir el ataque al siguiente jugador activo. El nuevo defensor debe tener suficientes cartas en la mano para cubrir todos los ataques.',
  ],
}

export default function Durak() {
  const [screen,setScreen] = useState<Screen>('home')
  const [prefs,setPrefs] = useState(initialPrefs)
  const [boot,setBoot] = useState(false)
  const [config,setConfig] = useState(initialSettings)
  const [game,setGame] = useState<Game | null>(null)
  const [localTable,setLocalTable] = useState(0)
  const [botLevel,setBotLevel] = useState<Level>('normal')
  const [lesson,setLesson] = useState(0)
  const [lessonState,setLessonState] = useState<'play' | 'bot' | 'done'>('play')
  const [lessonGameState,setLessonGameState] = useState(() => lessonGame(0))
  const [lessonError,setLessonError] = useState(false)
  const [profile,setProfile] = useState<Profile | null>(null)
  const [room,setRoom] = useState<RoomView | null>(null)
  const [rooms,setRooms] = useState<Listing[] | null>(null)
  const [board,setBoard] = useState<Leader[] | null>(null)
  const [invite,setInvite] = useState('')
  const [code,setCode] = useState('')
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  const [now,setNow] = useState(0)
  const [register,setRegister] = useState(false)
  const [form,setForm] = useState({ name:'', password:'', avatar:0 })
  const [reconnecting,setReconnecting] = useState(false)
  const audio = useRef<AudioContext | null>(null)
  const busyRef = useRef(false)
  const roomCode = useRef('')
  const t = translate(prefs.locale)

  const go = useCallback((target: Screen) => {
    setScreen(target); setError(''); setNotice('')
    if (target !== 'lobby' && target !== 'game') {
      const base = location.pathname + (target === 'home' ? '' : `#${target}`)
      if (location.pathname + location.search + location.hash !== base) history.pushState(null,'',base)
    }
  },[])

  const sound = useCallback((kind?: TableSound) => {
    if (!prefs.sound) return
    try {
      const ctx = audio.current ??= new AudioContext()
      if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined)
      if (!kind) return
      const pitch: Record<TableSound, number> = { deal: 215, attack: 158, defend: 195, transfer: 280, take: 122, discard: 105, draw: 241, win: 440, loss: 185 }
      const ending = kind === 'win' || kind === 'loss'
      const duration = ending ? 0.24 : 0.095
      const oscillator = ctx.createOscillator(), gain = ctx.createGain(), now = ctx.currentTime
      oscillator.type = ending ? 'sine' : 'triangle'
      oscillator.frequency.setValueAtTime(pitch[kind],now)
      oscillator.frequency.exponentialRampToValueAtTime(pitch[kind] * (kind === 'win' ? 1.5 : 0.65),now+duration*0.8)
      gain.gain.setValueAtTime(0.025,now)
      gain.gain.exponentialRampToValueAtTime(0.001,now+duration)
      oscillator.connect(gain); gain.connect(ctx.destination)
      oscillator.start(now); oscillator.stop(now+duration)
    } catch { /* Audio is optional. */ }
  }, [prefs.sound])

  function prefsUpdate(next: Preferences) {
    setPrefs(next)
    document.documentElement.lang = next.locale
    localStorage.setItem('durak:preferences',JSON.stringify(next))
  }

  useEffect(() => {
    function initialRoute() {
      const requested = new URLSearchParams(location.search).get('room')
      if (requested) { setInvite(requested.toUpperCase()); setCode(requested.toUpperCase()); setScreen('online'); return }
      const hash = location.hash.slice(1) as Screen
      setScreen(screens.includes(hash) && hash !== 'lobby' && hash !== 'game' ? hash : 'home')
    }
    const setup = window.setTimeout(() => {
      initialRoute()
      try {
        const local = JSON.parse(localStorage.getItem('durak:preferences') ?? 'null') as (Partial<Preferences> & { animation?: boolean }) | null
        if (local?.locale && Object.hasOwn(languages,local.locale)) {
          setPrefs({ ...initialPrefs, ...local, speed: local.speed && speeds.includes(local.speed) ? local.speed : local.animation === false ? 'instant' : 'normal' })
          document.documentElement.lang = local.locale
        }
      } catch { /* Use defaults if storage is unavailable or corrupt. */ }
      setBoot(true)
    }, 0)
    api<Profile | null>('profile').then(p => { if(p) { setProfile(p);setForm({ name:p.name,password:'',avatar:p.avatar }) } }).catch(() => undefined)
    window.addEventListener('popstate',initialRoute)
    return () => { window.clearTimeout(setup);window.removeEventListener('popstate',initialRoute) }
  },[])

  const acceptRoom = useCallback((next: RoomView) => {
    roomCode.current = next.code
    setRoom(current => current?.code === next.code && current.version >= next.version ? current : next)
    setScreen(next.status === 'lobby' ? 'lobby' : 'game')
    setInvite('')
    const url = `${location.pathname}?room=${next.code}`
    if (location.pathname + location.search !== url || location.hash) history.pushState(null,'',url)
  },[])

  const perform = useCallback(async (fn: () => Promise<void>) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true);setError('');setNotice('')
    try { await fn() } catch (failure) { setError(failure instanceof Error ? failure.message : 'unknown') }
    finally { busyRef.current = false; setBusy(false) }
  },[])

  const enter = useCallback((op: string, input: object) => perform(async () => acceptRoom(await api<RoomView>(op,input))),[acceptRoom,perform])

  useEffect(() => {
    if (!boot || !invite || !profile || room) return
    const timer = window.setTimeout(() => void enter('join',{ code:invite }), 0)
    return () => window.clearTimeout(timer)
  },[boot,enter,invite,profile,room])

  useEffect(() => {
    if (screen !== 'online' || !boot) return
    let active = true
    const refresh = () => api<Listing[]>('rooms').then(result => { if (active) setRooms(result) }).catch(e => { if (active) setError(e.message) })
    void refresh()
    const timer = setInterval(refresh,4500)
    return () => { active = false;clearInterval(timer) }
  },[screen,boot])

  useEffect(() => {
    if (screen !== 'leaderboard') return
    let active = true
    api<Leader[]>('leaderboard').then(result => { if (active) setBoard(result) }).catch(e => { if (active) setError(e.message) })
    return () => { active = false }
  },[screen])

  const activeCode = (screen === 'lobby' || screen === 'game') ? room?.code : undefined
  useEffect(() => {
    if (!activeCode) return
    let active = true
    let timer: ReturnType<typeof setTimeout>
    async function poll() {
      if (!active) return
      try {
        const next = await api<RoomView>('get',{ code:activeCode })
        if (active && roomCode.current === next.code) {
          acceptRoom(next);setReconnecting(false)
        }
      } catch (failure) {
        if (active) {
          setReconnecting(true)
          if (failure instanceof Error && ['auth','missingRoom'].includes(failure.message)) {
            go('online');setError(failure.message);roomCode.current='';setRoom(null);return
          }
        }
      }
      if (active) timer = setTimeout(poll,document.hidden ? 4000 : 950)
    }
    timer = setTimeout(poll,400)
    const clock = setInterval(() => setNow(Date.now()),250)
    return () => { active = false;clearTimeout(timer);clearInterval(clock) }
  },[activeCode,acceptRoom,go])

  useEffect(() => {
    if (screen !== 'game' || room || !game || game.result || game.turn === 0) return
    const timer = setTimeout(() => {
      const next = chooseMove(publicView(game,game.turn),botLevel)
      if (next) setGame(old => old === game ? play(game,game.turn,next) : old)
    },Math.max(300,actionPace(game.events?.at(-1))*tempo[prefs.speed])+180+Math.random()*340)
    return () => clearTimeout(timer)
  },[botLevel,game,prefs.speed,room,screen])

  useEffect(() => {
    if (screen !== 'tutorial' || lessonState !== 'bot') return
    const timer = setTimeout(() => {
      const next = chooseMove(publicView(lessonGameState,1),'normal',() => 0.3)
      if (next) setLessonGameState(play(lessonGameState,1,next))
      setLessonState('done')
    },Math.max(420,actionPace(lessonGameState.events?.at(-1))*tempo[prefs.speed]+160))
    return () => clearTimeout(timer)
  },[lessonGameState,lessonState,prefs.speed,screen])

  function practice() {
    sound()
    setRoom(null);roomCode.current=''
    setBotLevel(config.level)
    const last = game?.result?.reason === 'cards' && game.hands.length === config.size && game.mode === config.mode ? game.result.loser ?? undefined : undefined
    setGame(createGame(config.size,config.mode,shuffle(allCards,random),last))
    setLocalTable(current => current + 1)
    go('game')
  }

  function resetLesson(index: number) {
    setLesson(index);setLessonGameState(lessonGame(index));setLessonState('play');setLessonError(false)
  }
  function tutorialMove(action: Action) {
    if (lessonState !== 'play') return
    if (!sameAction(action,goals[lesson])) { setLessonError(true);return }
    sound();setLessonError(false)
    setLessonGameState(play(lessonGameState,0,action))
    setLessonState(lesson === 2 || lesson === 7 ? 'bot' : 'done')
  }

  function roomAction(op: string, input: object = {}) {
    if (!room) return
    void perform(async () => {
      const next = await api<RoomView | null>(op,{ code:room.code,...input })
      if (next) acceptRoom(next)
      else { roomCode.current='';setRoom(null);go('online') }
    })
  }

  function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void perform(async () => {
      const next = await api<Profile>(register?'register':'login',{ name:form.name,password:form.password })
      setProfile(next);setForm({ name:next.name,password:'',avatar:next.avatar })
      go('online')
    })
  }

  function goProfile() {
    if (!profile) { go('auth');return }
    go('profile')
    void perform(async () => {
      const next = await api<Profile>('profile')
      setProfile(next);setForm({ name:next.name,password:'',avatar:next.avatar })
    })
  }

  const lessonMembers: Member[] = [{ name:t('you'),avatar:0,ready:true },{ name:'Bot',avatar:2,ready:true,bot:'normal' }]
  const localMembers: Member[] = game?.hands.map((_,seat) => ({
    name:seat ? `Bot ${seat}` : t('you'),avatar:seat,ready:true,bot:seat ? botLevel:undefined,
  })) ?? []
  const roomNav = activeCode && <button className="nav-link" onClick={() => setScreen(room?.status === 'lobby' ? 'lobby' : 'game')}>{t('rejoin')}</button>
  const motionOn = prefs.speed !== 'instant'

  return <div className="shell" data-motion={motionOn ? 'on' : 'off'}>
    <header className="site-header"><div className="header-inner">
      <button className="brand" aria-label="Durak" onClick={() => go('home')}><Mark /><span>DURAK</span></button>
      <nav aria-label={t('home')}>
        <Link className="button quiet game-home" href="/">{t('home')}</Link>
        {(['online','bots','tutorial'] as const).map(item => <button key={item}
          className={`nav-link ${screen === item ? 'active' : ''}`} onClick={() => go(item)}>{t(item)}</button>)}
        <Link className="nav-link" href="/rankings/durak">{t('leaderboard')}</Link>
        {roomNav}
      </nav>
      <div className="header-tools"><button className="icon-button" aria-label={t('settings')} onClick={() => go('settings')}>
        <svg aria-hidden width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2" fill="#171c19"/><circle cx="15" cy="17" r="2" fill="#171c19"/></svg>
      </button><button className="button quiet signin" onClick={goProfile}>{profile ? <><Avatar avatar={profile.avatar}/>{profile.name}</> : t('signIn')}</button>
        <label className="header-language">
          <svg aria-hidden width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>
          </svg>
          <span className="sr-only">{t('language')}</span>
          <select value={prefs.locale} onChange={event => prefsUpdate({...prefs,locale:event.target.value as Locale})}>
            {Object.entries(languages).map(([code,label]) => <option key={code} value={code} lang={code}>{label}</option>)}
          </select>
        </label>
      </div>
    </div></header>
    <main className={`wrap page-${screen}`}>
      {error && <div role="alert" className="message error">{errorText(t,error)}</div>}
      {notice && <div role="status" className="message">{t(notice as Key)}</div>}
      {reconnecting && activeCode && <div className="message">{t('reconnecting')}</div>}
      {screen === 'home' && <Hero t={t} go={go} />}
      {screen === 'bots' && <><PageHeading title={t('bots')} text={t('practiceText')} />
        <section className="panel narrow"><Options t={t} config={config} set={setConfig}/><Button gold onClick={practice}>{t('start')} <span aria-hidden>→</span></Button></section></>}
      {screen === 'online' && <>
        <PageHeading title={t('online')} text={t('friendsText')} />
        {!profile && <div className="panel inline-panel"><p>{t('signInToPlay')}</p><Button gold onClick={() => go('auth')}>{t('signIn')}</Button></div>}
        {room && <div className="panel inline-panel"><p>{room.code}</p><Button onClick={() => acceptRoom(room)}>{t('rejoin')}</Button></div>}
        <div className="columns">
          <section className="panel"><div className="section-title"><h2>{t('browser')}</h2><button className="text-button" onClick={() => void perform(async () => setRooms(await api('rooms')))}>{t('refresh')}</button></div>
            <form className="join-form" onSubmit={event => {event.preventDefault();if(profile) void enter('join',{code});else {setInvite(code);go('auth')}}}>
              <input aria-label={t('code')} placeholder={t('code')} required maxLength={12} value={code} onChange={e => setCode(e.target.value.toUpperCase())} />
              <button type="submit" className="button quiet" disabled={busy}>{t('join')}</button></form>
            <div className="listing">{rooms?.map(row => <div className="list-row" key={row.code}>
              <div><strong>{row.host}</strong><small>{t(row.mode)} · {row.seats}/{row.size} · {formatTime(row.timer,t)}</small></div>
              <Button onClick={() => profile ? void enter('join',{code:row.code}) : (setInvite(row.code),go('auth'))} disabled={busy}>{t('join')}</Button></div>)}
              {rooms?.length === 0 && <p className="muted">{t('noRooms')}</p>}{rooms === null && !error && <p className="muted">{t('loading')}</p>}</div>
          </section>
          <section className="panel"><h2>{t('create')}</h2><Options t={t} config={config} set={setConfig} online/>
            <div className="actions"><Button gold disabled={busy} onClick={() => profile ? void enter('create',config) : go('auth')}>{t('create')}</Button>
              <Button disabled={busy} onClick={() => profile ? void enter('match',config) : go('auth')}>{t('quick')}</Button></div></section>
        </div></>}
      {screen === 'lobby' && room && <>
        <PageHeading title={t('lobby')} text={`${t(room.mode)} · ${t(room.visibility)} · ${formatTime(room.timer,t)}`} />
        <section className="panel narrow"><div className="section-title"><h2>{room.code}</h2><button className="text-button" onClick={() => void perform(async () => {
          await navigator.clipboard.writeText(location.origin+durakPath+`?room=${room.code}`);setNotice('copied')
        })}>{t('copy')}</button></div>
          {Array.from({ length:room.size },(_,seat) => {
            const member = room.members[seat]
            return <div className="list-row" key={seat}><div className="person">{member && <Avatar avatar={member.avatar}/>}
              <strong>{member?.name ?? (room.bots ? 'Bot' : '—')}{seat === room.seat ? ` · ${t('you')}` : ''}</strong></div>
              <small>{seat === 0 ? t('host') : member?.ready || (!member && room.bots) ? t('ready') : t('waiting')}</small></div>
          })}
          <div className="actions spaced">{room.seat === 0 ?
            <Button gold disabled={busy || (!room.bots && room.members.length<room.size) || room.members.some((m,i) => i>0&&!m.ready)} onClick={() => roomAction('start')}>{t('start')}</Button>
            : <Button gold disabled={busy} onClick={() => roomAction('ready',{ready:!room.members[room.seat].ready})}>{t(room.members[room.seat].ready?'unready':'readyUp')}</Button>}
            <Button onClick={() => roomAction('leave')} disabled={busy}>{t('leave')}</Button></div>
        </section></>}
      {screen === 'game' && (room?.game || game) && <Table key={room?.matchId ?? room?.code ?? localTable} view={room?.game ?? publicView(game!,0)}
        members={room?.members ?? localMembers} t={t} speed={prefs.speed} hints={prefs.hints} sound={sound} deadline={room?.deadline} now={now}
        emote={room?.emote} busy={busy} act={action => {
          sound()
          if(room) roomAction('action',{action,version:room.version,requestId:crypto.randomUUID()})
          else if(game) setGame(play(game,0,action))
        }} restart={() => {
          if (!room) practice()
          else if (room.seat === 0) roomAction('rematch')
          else setNotice('host')
        }} extras={room && <div className="table-footer"><div className="emotes" aria-label={t('emotes')}>{emotes.map(kind =>
          <button key={kind} className="text-button" disabled={busy} onClick={() => roomAction('emote',{kind})}>{t(kind)}</button>)}</div>
          <button className="text-button danger" disabled={busy} onClick={() => {
            if (room.status === 'ended' || window.confirm(t('abandon')+'?')) roomAction('leave')
          }}>{room.status === 'ended' ? t('leave') : t('abandon')}</button></div>}/>}
      {screen === 'tutorial' && <>
        <PageHeading title={t('tutorial')} text={t('learnText')} />
        <div className="lesson-layout"><aside className="panel lesson-list">{copy(prefs.locale).map(([title],index) =>
          <button key={index} className={index === lesson ? 'chosen' : ''} onClick={() => resetLesson(index)} aria-current={index === lesson ? 'step':undefined}><span>{index+1}</span>{title}</button>)}</aside>
          <div><section className="panel lesson-copy"><div><h2>{copy(prefs.locale)[lesson][0]}</h2><p>{copy(prefs.locale)[lesson][1]}</p></div>
            {lessonError && <p role="status" className="message error">{t('retry')}</p>}
            {lessonState === 'done' && <div className="actions"><strong>{t('complete')}</strong><Button onClick={() => resetLesson(lesson)}>{t('replay')}</Button>
              {lesson < goals.length-1 && <Button gold onClick={() => resetLesson(lesson+1)}>{t('next')} →</Button>}</div>}</section>
            <Table key={lesson} view={publicView(lessonGameState,0)} members={lessonMembers} t={t} act={tutorialMove}
              restart={() => resetLesson(lesson)} speed={prefs.speed} hints={prefs.hints} sound={sound} goal={goals[lesson]} busy={lessonState!=='play'}/></div>
        </div></>}
      {screen === 'auth' && <>
        <PageHeading title={t(register?'register':'signIn')}/><section className="panel narrow">
          <form className="stack-form" onSubmit={authenticate}>
            <Field name={t('name')}><input autoComplete="username" required minLength={2} maxLength={24} value={form.name} onChange={event => setForm({...form,name:event.target.value})}/></Field>
            <Field name={t('password')}><input autoComplete={register?'new-password':'current-password'} type="password" required minLength={8} maxLength={72} value={form.password} onChange={event => setForm({...form,password:event.target.value})}/></Field>
            {register && <p className="muted">{t('signUpHint')}</p>}
            <button type="submit" className="button gold" disabled={busy}>{t(register?'register':'signIn')}</button>
          </form><button className="text-button spaced" onClick={() => {setRegister(!register);setError('')}}>{t(register?'signIn':'register')}</button>
        </section></>}
      {screen === 'profile' && profile && <ProfilePane profile={profile} t={t} form={form} setForm={setForm} busy={busy} locale={prefs.locale}
        save={() => void perform(async () => {setProfile(await api('profile_write',{name:form.name,avatar:form.avatar}));setNotice('saved')})}
        logout={() => void perform(async () => { await api('logout');setProfile(null);setForm({name:'',password:'',avatar:0});setRoom(null);roomCode.current='';go('home') })}/>}
      {screen === 'leaderboard' && <>
        <PageHeading title={t('leaderboard')}/><section className="panel">
          {board?.length === 0 && <p className="muted">{t('noRank')}</p>}
          {board === null && !error && <p className="muted">{t('loading')}</p>}
          {!!board?.length && <table><thead><tr><th>#</th><th>{t('name')}</th><th>{t('rank')}</th><th>{t('wins')}</th></tr></thead>
            <tbody>{board.map((row,index) => <tr key={row.name}><td>{index+1}</td><td><span className="person"><Avatar avatar={row.avatar}/>{row.name}</span></td><td>{row.rating}</td><td>{row.wins}</td></tr>)}</tbody></table>}
        </section></>}
      {screen === 'rules' && <>
        <PageHeading title={t('rules')}/><section className="panel rule-book">{(['deal','defend','classic','transfer'] as const).map((key,i) =>
          <article key={key}><h2>{t(key)}</h2><p>{ruleCopies[prefs.locale][i]}</p></article>)}
          <div className="actions"><a href="https://www.pagat.com/beating/podkidnoy_durak.html" className="text-button">Podkidnoy · Pagat ↗</a><a href="https://www.pagat.com/beating/perevodnoy_durak.html" className="text-button">Perevodnoy · Pagat ↗</a></div>
        </section></>}
      {screen === 'settings' && <>
        <PageHeading title={t('settings')}/><section className="panel narrow stack-form">
          <Field name={t('language')}><select value={prefs.locale} onChange={e => prefsUpdate({...prefs,locale:e.target.value as Locale})}>
            {Object.entries(languages).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></Field>
          <label className="check"><input type="checkbox" checked={prefs.sound} onChange={e => prefsUpdate({...prefs,sound:e.target.checked})}/>{t('sound')}</label>
          <label className="check"><input type="checkbox" checked={prefs.hints} onChange={e => prefsUpdate({...prefs,hints:e.target.checked})}/>{t('hints')}</label>
          <Field name={t('animationSpeed')}><select value={prefs.speed} onChange={event => prefsUpdate({...prefs,speed:event.target.value as AnimationSpeed})}>
            {speeds.map(speed => <option key={speed} value={speed}>{t(speed)}</option>)}</select></Field>
          {room && <Button onClick={() => acceptRoom(room)}>{t('rejoin')}</Button>}
        </section></>}
    </main>
    <footer className="wrap footer"><div className="brand footer-brand"><Mark /><span>DURAK</span></div>
      <div><button className="text-button" onClick={() => go('rules')}>{t('rules')}</button><button className="text-button" onClick={() => go('settings')}>{t('settings')}</button></div>
    </footer>
  </div>
}

function PageHeading({title,text}: {title:string;text?:string}) {
  return <div className="page-heading"><h1>{title}</h1>{text && <p>{text}</p>}</div>
}

function ProfilePane({profile,t,form,setForm,save,logout,busy,locale}: {
  profile:Profile;t:Translate;form:{name:string;password:string;avatar:number};setForm:(form:{name:string;password:string;avatar:number})=>void
  save:()=>void;logout:()=>void;busy:boolean;locale:Locale
}) {
  const played = profile.classic.matches+profile.transfer.matches
  const wins = profile.classic.wins+profile.transfer.wins
  const losses = profile.classic.losses+profile.transfer.losses
  const xp = 15*played+30*wins
  const milestones = [['firstWin',wins>=1],['veteran',played>=10],['hotStreak',profile.streak>=3]] as const
  return <><PageHeading title={profile.name} text={`${t('level')} ${1+Math.floor(xp/150)} · ${xp} ${t('experience')}`}/>
    <div className="stat-grid">{([['rank',profile.rating],['played',played],['wins',wins],['losses',losses],['winRate',played?`${Math.round(wins/played*100)}%`:'0%'],['streak',profile.streak]] as const)
      .map(([key,value]) => <div className="panel statistic" key={key}><strong>{value}</strong><small>{t(key)}</small></div>)}</div>
    <div className="columns spaced"><section className="panel"><h2>{t('profile')}</h2>
      <form className="stack-form" onSubmit={event => {event.preventDefault();save()}}>
        <Field name={t('name')}><input required minLength={2} maxLength={24} value={form.name} onChange={e => setForm({...form,name:e.target.value})}/></Field>
        <Field name={t('avatar')}><select value={form.avatar} onChange={e => setForm({...form,avatar:Number(e.target.value)})}>{['♠','♦','♣','♥','✦','✶'].map((glyph,index) => <option key={glyph} value={index}>{glyph}</option>)}</select></Field>
        <button type="submit" className="button gold" disabled={busy}>{t('save')}</button>
      </form><button className="text-button spaced" onClick={logout}>{t('logout')}</button>
    </section><section className="panel"><h2>{t('achievements')}</h2><ul className="achievement-list">{milestones.map(([key,won]) =>
      <li key={key} className={won?'earned':''}><span aria-hidden>{won?'✦':'◇'}</span>{t(key)}</li>)}</ul>
      {(['classic','transfer'] as const).map(mode => <div className="list-row" key={mode}><strong>{t(mode)}</strong>
        <small>{profile[mode].matches} {t('played')} · {profile[mode].wins} {t('wins')} · {profile[mode].losses} {t('losses')}</small></div>)}</section></div>
    <section className="panel spaced"><h2>{t('history')}</h2>{!profile.history.length && <p className="muted">{t('noHistory')}</p>}
      {profile.history.map((entry,index) => <div className="list-row" key={`${entry.ended_at}-${index}`}><div>
        <strong>{t(entry.mode)} · {t(entry.outcome==='win'?'won':entry.outcome==='loss'?'lost':'draw')}</strong>
        <small>{new Date(entry.ended_at).toLocaleDateString(locale)} · {t(entry.ranked?'ranked':'unranked')}</small></div>
        {entry.ranked && <span>{entry.rating_delta>0?'+':''}{entry.rating_delta}</span>}</div>)}</section></>
}
