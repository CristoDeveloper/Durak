'use client'

import Link from 'next/link'
import { useEffect,useRef,useState,type CSSProperties,type FormEvent } from 'react'
import { advance,createField,pvpTicks,raiderDeck,terrainFor,type Field,type Intent,type Stats } from '../../lib/briar'
import { newCampaign,recordField,type Account,type Campaign,type Listing,type OnlineMode,type Result,type RoomView,type Score } from '../../lib/briar-online'
import { plants,plantIds,raiders,raiderIds,type PlantId,type RaiderId } from '../../lib/briar-roster'
import { cell } from '../../lib/briar-render'
import { Garden,type Choice } from './field'
import { AssetPackSettings,useAssetPacks } from './asset-settings'
import type { LoadedPack } from '../../lib/briar-pack'

const gamePath='/briarwatch'
const modeName={campaign:'Infinite campaign',duel:'Raider duel',coop:'Co-op survival',tutorial:'Field training'}
const slots=['I','II','III']
const lessons=['Gather the amber light in the center lane. You can also press G on the field.',
 'Select Needle Reed and place it in the center lane. Watch the card recharge.',
 'Place an Amber Bell in an empty cell. It will produce amber.',
 'Hold the lane while the bell charges. Watch the reed attack the scout.',
 'Select the spade and dig up the Amber Bell after its light appeared.',
 'The reed can finish the scout. A gate sweeper catches any raider that slips through.']
const messages:Record<string,string>={auth:'Sign in with your Eclipsar Play account.',full:'This room is full or already playing.',missingRoom:'That room could not be found.',
 notReady:'Wait for all players to be ready.',offline:'The online service is unavailable.',rate:'Wait a moment before trying again.',loginFailed:'Check your username and password.',
 nameTaken:'This username is already in use.',credentials:'Use a username of 2–24 characters and a password of at least eight characters.'}
const fmt=(n:number)=>Math.floor(n/600)+':'+String(Math.floor(n/10)%60).padStart(2,'0')
const codeFor=(text:string)=>text.trim().toUpperCase().replace(/\s/g,'')
type Panel='guide'|'book'|'stats'|'leaders'|'settings'|'account'|'online'
type Snap={room:RoomView;ping:number}
type Hud={tick:number;wave:number;result:Field['result'];tutorial:number;surge:boolean;players:Field['players']}

async function call<T>(op:string,data:object={},account=false):Promise<T>{
 const r=await fetch(account?'/api/durak':'/api/briar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,op}),signal:AbortSignal.timeout(9000)})
 const body=await r.json() as {data:T;error?:string}
 if(!r.ok)throw new Error(messages[body.error??'']??'The action could not be completed.')
 return body.data
}
function Sprite({id,enemy=false,pack}:{id:PlantId|RaiderId;enemy?:boolean;pack:LoadedPack|null}){
 const entry=pack?.manifest.entities[id],frame=entry?.animations?.idle?.frames[0]
 const sheet=entry?.sheet?pack?.images.get(entry.sheet):undefined
 const url=entry?.sheet?pack?.urls.get(entry.sheet):undefined
 if(frame&&sheet&&url){
  const px=(full:number,size:number,start:number)=>full===size?0:start/(full-size)*100
  return <i aria-hidden className="bw-sprite bw-custom-sprite" style={{
   aspectRatio:frame.width+' / '+frame.height, backgroundImage:'url('+url+')',
   backgroundSize:(sheet.naturalWidth/frame.width*100)+'% '+(sheet.naturalHeight/frame.height*100)+'%',
   backgroundPosition:px(sheet.naturalWidth,frame.width,frame.x)+'% '+px(sheet.naturalHeight,frame.height,frame.y)+'%',
  }}/>
 }
 const index=cell(id,enemy)
 return <i aria-hidden className="bw-sprite" style={{backgroundPosition:(index%4*100/3)+'% '+(Math.floor(index/4)*100/3)+'%'}}/>
}

export default function Briarwatch(){
 const packs=useAssetPacks()
 const pack=packs.active
 const gameName=pack?.manifest.game?.name??'Briarwatch'
 const logo=pack?.urls.get(pack.manifest.game?.logo??'')
 const asset=(key:string)=>pack?.urls.get(pack.manifest.images?.[key]??'')
 const cover=asset('cover'), uiCard=asset('ui-card'), uiPanel=asset('ui-panel'), uiSpade=asset('ui-spade')
 const [save,setSave]=useState<Campaign>(newCampaign)
 const [account,setAccount]=useState<Account|null>(null)
 const [initial,setInitial]=useState<Field|null>(null)
 const [snap,setSnap]=useState<Snap|null>(null)
 const [hud,setHud]=useState<Hud|null>(null)
 const [panel,setPanel]=useState<Panel|null>(null)
 const [mode,setMode]=useState<OnlineMode>('duel')
 const [size,setSize]=useState(2)
 const [role,setRole]=useState('defender')
 const [code,setCode]=useState('')
 const [invite,setInvite]=useState('')
 const [name,setName]=useState('')
 const [password,setPassword]=useState('')
 const [register,setRegister]=useState(false)
 const [rooms,setRooms]=useState<Listing[]>([])
 const [scores,setScores]=useState<Score[]>([])
 const [history,setHistory]=useState<Result[]>([])
 const [book,setBook]=useState(false)
 const [issue,setIssue]=useState('')
 const [busy,setBusy]=useState(false)
 const [selected,setSelected]=useState<Choice|null>(null)
 const [paused,setPaused]=useState(false)
 const [training,setTraining]=useState(0)
 const [practice,setPractice]=useState(0)
 const [run,setRun]=useState(0)
 const [audible,setAudible]=useState(true)
 const [audio,setAudio]=useState<AudioContext|null>(null)
 const root=useRef<HTMLDivElement>(null)
 const local=useRef<Campaign>(newCampaign())
 const finished=useRef(false)
 const latest=useRef<Field|null>(null)
 const closing=useRef('')
 const cloudAt=useRef(0)
 const queue=useRef<Intent[]>([])
 const sending=useRef(false)
 const room=snap?.room,roomCode=room?.code
 const field=room ? room.field : initial
 const seat=room?.seat??(training===2?1:0)
 const player=hud?.players[seat]??field?.players[seat]
 const enemy=field?.mode==='duel'&&seat!==field.defender
 const tick=hud?.tick??field?.tick??0
 const wave=hud?.wave??field?.wave??0
 const ended=room?room.field?.result:hud?.result
 const cards=enemy?raiderDeck:player?.deck??[]

 function accept(next:RoomView,ping:number){
  if(closing.current===next.code)return
  setSnap(before=>before?.room.code===next.code&&(before.room.revision>next.revision||
   (before.room.revision===next.revision&&before.room.serverTime>next.serverTime))?before:{room:next,ping})
  if(next.issue)setIssue(next.issue)
 }
 useEffect(()=>{
  let active=true
  async function init(){
   try{
    const cached=JSON.parse(localStorage.getItem('briar:continue')??'null') as Campaign|null
    if(cached?.level&&Array.isArray(cached.plants)&&(!cached.field||cached.field.schema===1)){local.current=cached;setSave(cached)}
    setAudible(localStorage.getItem('briar:audio')!=='off')
   }catch{ /* Local storage can be unavailable. */ }
   const wanted=codeFor(new URLSearchParams(location.search).get('room')??'')
   setCode(wanted);setInvite(wanted)
   const profile=await call<Account|null>('who').catch(()=>null)
   if(!active||!profile)return
   setAccount(profile)
   const saved=await call<Campaign|null>('campaign_read').catch(()=>null)
   if(active&&saved&&saved.at>local.current.at){local.current=saved;setSave(saved)}
   if(wanted&&active){
    try{const secure=await call<RoomView>('join',{code:wanted});if(active)accept(secure,0)}
    catch(error){if(active)setIssue((error as Error).message)}
   }
  }
  void init()
  return()=>{active=false}
 },[])
 useEffect(()=>{
  if(!roomCode)return
  let active=true,timer:ReturnType<typeof setTimeout>,seen=0,failures=0
  async function poll(){
   const start=performance.now()
   try{
    if(!seen||start-seen>14000){seen=start;void call('presence',{code:roomCode}).catch(()=>{seen=0})}
    const state=await call<RoomView>('get',{code:roomCode})
    if(!active)return
    accept(state,Math.round(performance.now()-start))
    if(failures){setIssue('');failures=0}
   }catch(error){if(active&&++failures>=2)setIssue('Reconnecting… '+(error as Error).message)}
   finally{if(active)timer=setTimeout(poll,document.hidden?3200:1260)}
  }
  timer=setTimeout(poll,320)
  return()=>{active=false;clearTimeout(timer)}
 },[roomCode])

 useEffect(()=>{
  if(!pack?.manifest.game?.name)return
  const previous=document.title
  const title=gameName+' · Eclipsar Play'
  document.title=title
  return()=>{if(document.title===title)document.title=previous}
 },[gameName,pack])

 function startAudio(force=false){
  if((!audible&&!force)||typeof AudioContext==='undefined')return
  const device=audio??new AudioContext()
  if(!audio)setAudio(device)
  void device.resume().catch(()=>{})
 }
 function settings(next:boolean){
  setAudible(next)
  try{localStorage.setItem('briar:audio',next?'on':'off')}catch{ /* Optional. */ }
  if(next)startAudio(true)
 }
 function storeSave(progress:Campaign,cloud=false){
  local.current=progress;setSave(progress)
  try{localStorage.setItem('briar:continue',JSON.stringify(progress))}catch{ /* Optional. */ }
  if(account&&(cloud||progress.at-cloudAt.current>26000)){
   cloudAt.current=progress.at;void call('campaign_write',{save:progress}).catch(()=>{})
  }
 }
 function onSave(state:Field){
  latest.current=state
  if(training===2)setPractice(state.players[1].cooldown.rust?2:state.players[1].red>85?1:0)
  if(training===3&&state.players[0].stats.planted)setPractice(1)
  if(training||state.mode!=='campaign'||finished.current)return
  finished.current=!!state.result
  storeSave(recordField(local.current,structuredClone(state)),!!state.result)
 }
 function update(state:Field){
  latest.current=state
  setHud({tick:state.tick,wave:state.wave,result:state.result,tutorial:state.tutorial,
   surge:state.effects.some(item=>item.kind==='surge'),players:state.players.map(person=>({...person,cooldown:{...person.cooldown},stats:{...person.stats}}))})
 }
 function launch(drill=0,resume=true){
  startAudio()
  const seed=crypto.getRandomValues(new Uint32Array(1))[0]
  const state=drill===1?createField('tutorial',12):drill===2?advance(createField('duel',42),130):
   drill===3?createField('coop',62,1,2):resume&&local.current.field?local.current.field:createField('campaign',seed,local.current.level)
  setInitial(state);setHud(null);setSelected(null);setPanel(null);setTraining(drill);setRun(value=>value+1);setPractice(0);setPaused(false);setIssue('')
  latest.current=state;finished.current=false
  if(!drill)storeSave(recordField(local.current,structuredClone(state)))
 }
 function stop(){
  if(room){void roomAction('leave');return}
  if(initial?.mode==='campaign'&&!training&&latest.current&&!latest.current.result)
   storeSave(recordField(local.current,structuredClone(latest.current)),true)
  setInitial(null);setHud(null);setSelected(null);setTraining(0);setPaused(false);setIssue('')
 }
 function show(next:Panel){
  setPanel(next);setIssue('')
  if(next==='leaders')void call<Score[]>('board').then(setScores).catch(error=>setIssue(error.message))
  if(next==='stats'&&account)void call<Result[]>('stats').then(setHistory).catch(error=>setIssue(error.message))
  if(next==='online'&&account)void call<Listing[]>('open').then(setRooms).catch(error=>setIssue(error.message))
 }
 async function login(event:FormEvent){
  event.preventDefault();setBusy(true);setIssue('')
  try{
   setAccount(await call<Account>(register?'register':'login',{name,password},true));setPassword('')
   const cloud=await call<Campaign|null>('campaign_read').catch(()=>null)
   if(cloud&&cloud.at>local.current.at){local.current=cloud;setSave(cloud)}
   if(invite)await roomAction('join',{code:invite})
   else setPanel('online')
  }catch(error){setIssue((error as Error).message)}
  finally{setBusy(false)}
 }
 async function roomAction(op:string,fields:object={}){
  setBusy(true);setIssue('');startAudio()
  if(op==='leave'&&roomCode)closing.current=roomCode
  try{
   const start=performance.now()
   const next=await call<RoomView|null>(op,{code:roomCode,mode,size,role,...fields})
   if(next){
    if(initial){
     if(initial.mode==='campaign'&&!training&&latest.current&&!latest.current.result)
      storeSave(recordField(local.current,structuredClone(latest.current)),true)
     setInitial(null);setPaused(false);setTraining(0)
    }
    closing.current='';accept(next,Math.round(performance.now()-start))
    window.history.replaceState(null,'',gamePath+'?room='+next.code)
   } else {
    setSnap(null);setInvite('');window.history.replaceState(null,'',gamePath)
   }
   if(op!=='ready'){setHud(null);setPanel(null);setSelected(null)}
  }catch(error){closing.current='';setIssue((error as Error).message)}
  finally{setBusy(false)}
 }
 async function send(intent:Intent){
  if(!roomCode)return
  const pending=queue.current
  if(pending.length>=5){setIssue('Wait for the previous action to be confirmed.');return}
  pending.push(intent)
  if(sending.current)return
  sending.current=true
  try{
   for(let item=pending.shift();item&&closing.current!==roomCode;item=pending.shift()){
    const packet={code:roomCode,action:item,request:crypto.randomUUID()},start=performance.now()
    try{
     const next=await call<RoomView>('act',packet).catch(()=>call<RoomView>('act',packet))
     setIssue('');if(next)accept(next,Math.round(performance.now()-start))
    }catch(error){setIssue((error as Error).message)}
   }
  } finally {pending.length=0;sending.current=false}
 }
 function choose(choice:Choice){
  startAudio();setIssue('')
  setSelected(before=>before?.kind===choice.kind&&(!('type'in choice)||('type'in before&&before.type===choice.type))?null:choice)
 }
 const entityText=(id:PlantId|RaiderId,enemy=false)=>{
  const fallback=enemy?raiders[id as RaiderId]:plants[id as PlantId]
  const custom=pack?.manifest.entities[id]
  return {...fallback,name:custom?.name??fallback.name,note:custom?.description??fallback.note}
 }
 const hint=training===1?lessons[hud?.tutorial??0].replace('Needle Reed',entityText('needle').name).replace('Amber Bell',entityText('lamp').name):training===2?
  ['Collect the red light at the gate.','Select '+entityText('rust',true).name+', then select a gate cell on the right.','Deployment confirmed. Try co-op training.'][practice]:
  training===3?practice?'Your seed took root in Plot I. You are ready for co-op.':'Try planting below the divider, then grow a seed in your own three lanes.':''

 return <div className="bw-root" ref={root} data-pack-card={uiCard?'true':undefined} data-pack-panel={uiPanel?'true':undefined}
  style={{'--bw-pack-card':uiCard?'url('+uiCard+')':undefined,'--bw-pack-panel':uiPanel?'url('+uiPanel+')':undefined} as CSSProperties}>
  <header className="bw-header"><Link href="/"><i className="bw-mark" aria-hidden/> Eclipsar Play</Link>
   <span className="bw-current-brand">{logo&&<i aria-hidden className="bw-pack-logo" style={{backgroundImage:'url('+logo+')'}}/>}<span className="bw-pack-name">{gameName}</span></span><div className="bw-actions"><Link href="/" className="button quiet game-home" onNavigate={()=>{if(!room)stop()}}>Home</Link>
    <button onClick={()=>show('settings')}>Settings</button>
    <button onClick={()=>show(account?'stats':'account')}>{account?.name??'Sign in'}</button></div></header>
  {!field&&!room&&<main className="bw-shell">
   <section className="bw-hero" style={cover?{backgroundImage:'linear-gradient(90deg,#0b1c20d9,transparent),url('+cover+')'}:undefined}><div><h1>{gameName}</h1><p>Keep the greenhouse glowing. The raiders are already at the gate.</p>
    <div className="bw-actions"><button className="bw-accent" onClick={()=>launch()}>{save.field?'Continue campaign':'Start campaign'} <span aria-hidden>↗</span></button>
     <button onClick={()=>show('guide')}>How to play</button></div></div></section>
   {invite&&<p className="bw-training">Invite {invite} <button onClick={()=>show('online')}>Open invite</button></p>}
   <section className="bw-modes" aria-label="Game modes">
    <article><span>Solo</span><h2>Infinite campaign</h2><p>Draw a new seed deck and defend five lanes through changing waves.</p>
     <button onClick={()=>launch()}>{save.field?'Resume':'Play level '+save.level}</button></article>
    <article><span>1 vs 1</span><h2>Raider duel</h2><p>Defend the glasshouse or spend Red Sun to command the machines.</p>
     <button onClick={()=>{setMode('duel');show('online')}}>Find a duel</button></article>
    <article><span>2–3 players</span><h2>Co-op survival</h2><p>Tend your own plot and survive shared waves beside your friends.</p>
     <button onClick={()=>{setMode('coop');show('online')}}>Open co-op</button></article></section>
   <nav className="bw-actions" aria-label="Briarwatch tools"><button onClick={()=>show('book')}>Almanac</button>
    <button onClick={()=>show('stats')}>Statistics</button><button onClick={()=>show('leaders')}>Leaderboards</button>
    <Link className="button quiet" href="/rankings/briarwatch">Elo</Link></nav>
  </main>}
  {room&&!field&&<main className="bw-shell bw-lobby"><h1>{modeName[room.mode]}</h1><p>Invite code <strong>{room.code}</strong></p>
   <div className="bw-actions"><button onClick={()=>{void navigator.clipboard.writeText(location.origin+gamePath+'?room='+room.code)
    .then(()=>setIssue('Invite link copied.')).catch(()=>setIssue(room.code))}}>Copy invite link</button>
    <button disabled={busy} onClick={stop}>Leave</button></div>
   <Members room={room}/>
   {room.seat===0?<button className="bw-accent" disabled={busy||room.members.length!==room.size||room.members.some(p=>!p.ready)}
    onClick={()=>void roomAction('start')}>Start match</button>:
    <button className="bw-accent" disabled={busy} onClick={()=>void roomAction('ready',{ready:!room.members[room.seat].ready})}>
     {room.members[room.seat].ready?'Cancel ready':'Ready'}</button>}
   <p role="status">{issue}</p></main>}
  {field&&player&&<main className="bw-shell bw-match">
   <header className="bw-match-top"><div><h1>{modeName[training?'tutorial':field.mode]}</h1>
    <p>{room?room.code+' · '+(snap?.ping??0)+' ms':training?'Guided practice':'Level '+field.level+' · '+terrainFor(field.level)}</p></div>
    <div className="bw-actions">{!room&&<button onClick={()=>setPaused(!paused)}>{paused?'Resume':'Pause'}</button>}
     <button onClick={()=>{if(document.fullscreenElement)void document.exitFullscreen();else void root.current?.requestFullscreen().catch(()=>setIssue('Fullscreen is unavailable.'))}}>Fullscreen</button>
     <button onClick={stop}>{room?'Leave match':'Save & exit'}</button></div></header>
   {hint&&<p className="bw-training" role="status">{hint}{training===2&&practice>=2&&<button onClick={()=>launch(3)}>Practice co-op</button>}
    {training===3&&practice>0&&<button onClick={stop}>Finish training</button>}</p>}
   <div className="bw-control">
    <div className={'bw-balance'+(enemy?' is-red':'')}><i aria-hidden/><strong>{enemy?player.red:player.amber}</strong><span>{enemy?'Red Sun':'Amber'}</span></div>
    <div className="bw-deck" aria-label={enemy?'Raider cards':'Seed cards'}>{cards.map(id=>{
     const item=entityText(id,enemy),delay=Math.max(0,(player.cooldown[id]??0)-tick)
     return <button key={id} className={'bw-seed '+(delay||(enemy?player.red:player.amber)<item.cost?'is-spent':'')}
      disabled={!player.alive||!!ended} aria-pressed={!!selected&&'type'in selected&&selected.type===id} title={item.note}
      style={{'--seed-color':item.color} as CSSProperties}
      onClick={()=>choose(enemy?{kind:'spawn',type:id as RaiderId}:{kind:'plant',type:id as PlantId})}>
      <Sprite id={id} enemy={enemy} pack={pack}/><span>{item.name}</span><b>{item.cost}</b>{delay>0&&<em>{Math.ceil(delay/10)}s</em>}</button>
    })}</div>
    {!enemy&&<button className="bw-spade" disabled={!player.alive||!!ended} aria-pressed={selected?.kind==='remove'} onClick={()=>choose({kind:'remove'})}>{uiSpade&&<i aria-hidden className="bw-pack-spade" style={{backgroundImage:'url('+uiSpade+')'}}/>}Spade</button>}
   </div>
   <div className="bw-progress"><span>{field.mode==='duel'?tick<110?'Preparation':enemy?'Raid the greenhouse':'Hold the greenhouse':
    hud?.surge?'Surge wave':training===1?'Practice lane':'Wave '+wave+(field.mode==='campaign'?' / '+field.totalWaves:'')}</span>
    <progress aria-label={field.mode==='duel'?'Match timer':'Wave progress'} value={field.mode==='duel'?Math.min(tick,pvpTicks):field.mode==='coop'?wave%3:wave}
     max={field.mode==='duel'?pvpTicks:field.mode==='coop'?3:field.totalWaves}/>
    <span>{field.mode==='duel'?fmt(Math.max(0,pvpTicks-tick)):fmt(tick)}</span></div>
   {room&&<Members room={room} players={hud?.players}/>}
   <div className="bw-board">
    <Garden key={room?.match??run} initial={field} seat={seat} paused={paused} choice={selected} remote={!!room}
     ping={snap?.ping??0} audio={audible?audio:null} pack={pack} onUpdate={update} onSave={onSave} onIssue={setIssue} onAction={action=>void send(action)}/>
    {paused&&<div className="bw-overlay"><h2>Paused</h2><button className="bw-accent" onClick={()=>setPaused(false)}>Continue</button></div>}
    {ended&&<div className="bw-overlay"><h2>{field.mode==='coop'?'Survival complete':ended==='clear'?'Greenhouse held':'The gate fell'}</h2>
     {room&&room.forfeit!==null&&<p>{room.members[room.forfeit]?.name} left the match.</p>}
     <MatchStats field={field} stats={(room?field.players:hud?.players??[]).map(p=>p.stats)}/>
     <div className="bw-actions">
      {room?room.seat===0&&<button onClick={()=>void roomAction('rematch')} disabled={busy}>Rematch{room.mode==='duel'?' · swap roles':''}</button>:
       <button className="bw-accent" onClick={()=>training===1?launch(2):launch(0,false)}>{training===1?'Practice raiders':ended==='clear'?'Next level':'Try again'}</button>}
      <button onClick={stop}>Return to menu</button></div>
    </div>}
   </div>
   <p className="bw-message" role="status">{issue||(!player.alive&&!ended?'Your plot fell. You are now spectating.':
    enemy?'Collect red light. Deploy in the striped gate column.':'Collect amber from the field. Grow a selected seed in an open cell.')}</p>
  </main>}
  {panel&&<div className="bw-shade" onClick={event=>{if(event.target===event.currentTarget)setPanel(null)}}>
   <section className="bw-dialog" role="dialog" aria-modal="true" aria-label={panel} onKeyDown={event=>{if(event.key==='Escape')setPanel(null)}}>
    <button className="bw-close" onClick={()=>setPanel(null)} aria-label="Close dialog">×</button>
    {panel==='guide'&&<><h2>Field training</h2><p>Practice gathering light, defending lanes, commanding raiders and sharing the greenhouse.</p>
     <div className="bw-actions"><button className="bw-accent" onClick={()=>launch(1)}>Train as a grower</button>
      <button onClick={()=>launch(2)}>Train as a raider</button><button onClick={()=>launch(3)}>Train co-op</button></div></>}
    {panel==='book'&&<><h2>Almanac</h2>
     <div className="bw-actions"><button aria-pressed={!book} onClick={()=>setBook(false)}>Plants</button><button aria-pressed={book} onClick={()=>setBook(true)}>Raiders</button></div>
     <div className="bw-book">{(book?raiderIds:plantIds).map(id=>{
      const entry=entityText(id,book)
      return <article key={id}><Sprite id={id} enemy={book} pack={pack}/><div><h3>{entry.name}</h3>
       <span>{(book?save.raiders:save.plants).includes(id)?'Discovered':'Field notes'}</span><p>{entry.note}</p>
       <small>{entry.cost} light · {entry.hp} health · {entry.damage} damage · {entry.cooldown/10}s recharge
        {'speed'in entry?' · '+(entry.speed*10).toFixed(2)+' cells/s · '+entry.armor+' armor':' · '+entry.reach+' cells'}</small></div></article>
     })}</div></>}
    {panel==='stats'&&<><h2>Field records</h2><p>Best level {save.best} · {save.completed} finished · {fmt(save.stats.survived)} played</p>
     <p>{save.stats.kills} raiders cleared · {save.plants.length} plants discovered · {save.raiders.length} raiders encountered</p>
     <h3>Achievements</h3><ul className="bw-list"><li>{save.best>=1?'Unlocked':'Locked'} · First harvest</li>
      <li>{save.stats.kills>=50?'Unlocked':'Locked'} · Night watch</li><li>{save.best>=10?'Unlocked':'Locked'} · Deep roots</li></ul>
     <h3>Online history</h3>{!history.length&&<p>{account?'No completed online matches.':'Sign in to view online history.'}</p>}
     <ul className="bw-list">{history.map((result,index)=><li key={index}>{modeName[result.mode]} · {result.outcome} · {result.summary.kills} cleared · wave {result.summary.teamWave}</li>)}</ul></>}
    {panel==='leaders'&&<><h2>Leaderboards</h2>{!scores.length&&<p>No online records to display.</p>}
     <ol className="bw-list">{scores.map(item=><li key={item.name}>{item.name} · {item.wins} duel wins · co-op wave {item.wave}</li>)}</ol></>}
    {panel==='settings'&&<><h2>Settings</h2><label className="bw-setting"><input type="checkbox" checked={audible} onChange={event=>settings(event.target.checked)}/> Sound effects</label><AssetPackSettings packs={packs}/></>}
    {panel==='account'&&<><h2>{register?'Create account':'Sign in'}</h2><p>Use the same account as Durak.</p>
     <form className="bw-form" onSubmit={login}><label>Username<input required minLength={2} maxLength={24} autoComplete="username" value={name} onChange={event=>setName(event.target.value)}/></label>
      <label>Password<input type="password" required minLength={8} autoComplete={register?'new-password':'current-password'} value={password} onChange={event=>setPassword(event.target.value)}/></label>
      <div className="bw-actions"><button className="bw-accent" disabled={busy}>{register?'Create account':'Sign in'}</button>
       <button type="button" onClick={()=>setRegister(!register)}>{register?'Use existing account':'Create an account'}</button></div>
     </form></>}
    {panel==='online'&&<><h2>{modeName[mode]}</h2>{account?<><div className="bw-form">
     {mode==='duel'?<label>Your role in a private room<select value={role} onChange={event=>setRole(event.target.value)}><option value="defender">Defender</option><option value="raider">Raider</option></select></label>:
      <label>Players<select value={size} onChange={event=>setSize(Number(event.target.value))}><option value="2">2</option><option value="3">3</option></select></label>}
     <div className="bw-actions"><button className="bw-accent" disabled={busy} onClick={()=>void roomAction('create')}>Create private room</button>
      <button disabled={busy} onClick={()=>void roomAction('match')}>Public matchmaking</button></div>
     <label>Invite code<input value={code} onChange={event=>setCode(event.target.value)} placeholder="BW…" maxLength={16}/></label>
     <button disabled={busy||!/^BW[A-F0-9]{10}$/.test(codeFor(code))} onClick={()=>void roomAction('join',{code:codeFor(code)})}>Join room</button>
     </div><ul className="bw-list">{rooms.filter(item=>item.mode===mode).map(item=><li key={item.code}>
      <button disabled={busy||item.seats>=item.size} onClick={()=>void roomAction('join',{code:item.code})}>{item.host} · {item.seats}/{item.size}</button></li>)}</ul></>:
     <><p>Sign in to create, join or reconnect to a room.</p><button className="bw-accent" onClick={()=>show('account')}>Sign in</button></>}</>}
    {issue&&<p role="status">{issue}</p>}
   </section></div>}
 </div>
}
function Members({room,players}:{room:RoomView;players?:Field['players']}){
 return <ul className="bw-players">{room.members.map((m,i)=><li key={i}><i className="bw-avatar" style={{'--profile-hue':(m.avatar*57)+'deg'} as CSSProperties} aria-hidden/>
  <strong>{m.name}</strong><span>{room.mode==='duel'?i===room.defender?'Defender':'Raider':'Plot '+slots[i]}</span>
  <small>{players?.[i]?.alive===false?'Spectating':m.online?room.status==='lobby'&&!m.ready?'Waiting':'Online':'Away'}</small></li>)}</ul>
}
function MatchStats({field,stats}:{field:Field;stats:Stats[]}){
 return <div className="bw-final">{stats.map((s,i)=><div key={i}><strong>{field.mode==='duel'?i===field.defender?'Defender':'Raider':stats.length===1?'Your field':'Plot '+slots[i]}</strong>
  <span>{s.kills} cleared · {s.damage} damage</span><span>{s.collected} light · {s.planted} planted</span>
  <span>{fmt(s.survived)} survived · wave {s.wave}</span></div>)}</div>
}
