'use client'

import { useEffect,useRef,type KeyboardEvent,type PointerEvent } from 'react'
import { advance,command,lightY,step,tickMs,type Field,type Intent } from '../../lib/briar'
import { height,left,paint,positions,terrain,top,width } from '../../lib/briar-render'
import type { PlantId,RaiderId } from '../../lib/briar-roster'
import { PackAnimation } from '../../lib/briar-pack-animation'
import type { LoadedPack } from '../../lib/briar-pack'
export type Choice={kind:'plant';type:PlantId}|{kind:'spawn';type:RaiderId}|{kind:'remove'}
type Props={initial:Field;seat:number;paused:boolean;choice:Choice|null;remote:boolean;ping:number;audio:AudioContext|null;pack:LoadedPack|null;
  onUpdate:(g:Field)=>void;onSave:(g:Field)=>void;onIssue:(s:string)=>void;onAction:(intent:Intent)=>void}
function sound(audio:AudioContext,kind:string) {
  if(audio.state!=='running')return
  const pitch=kind==='light'?620:kind==='ice'?460:kind==='fire'?97:200
  const oscillator=audio.createOscillator(),gain=audio.createGain(),now=audio.currentTime
  oscillator.type=kind==='light'?'sine':'triangle'
  oscillator.frequency.setValueAtTime(pitch,now)
  oscillator.frequency.exponentialRampToValueAtTime(pitch*(kind==='light'?1.4:.43),now+.12)
  gain.gain.setValueAtTime(.035,now);gain.gain.exponentialRampToValueAtTime(.001,now+.17)
  oscillator.connect(gain);gain.connect(audio.destination);oscillator.start(now);oscillator.stop(now+.18)
}
export function Garden(props:Props) {
  const canvas=useRef<HTMLCanvasElement>(null)
  const current=useRef(props)
  const model=useRef<Field|null>(null)
  const cursor=useRef<{row:number;col:number}|null>(null)
  const keyboard=useRef({row:2,col:3})
  useEffect(()=>{current.current=props},[props])
  useEffect(()=>{
    const node=canvas.current!,ctx=node.getContext('2d',{alpha:false})!,atlas=new Image()
    atlas.src='/_next/image?url=%2Fbriar%2Fsprites.png&w=1080&q=75'
    let source=current.current.initial,field=structuredClone(source)
    model.current=field
    let skinPack=current.current.pack,ground=terrain(field.rows,skinPack)
    const skin=new PackAnimation()
    const audioCache=new Map<string,Promise<AudioBuffer>>()
    function playSound(key:string|undefined, fallback?:string) {
      const { audio,pack }=current.current
      if(!audio||audio.state!=='running')return
      const path=key&&pack?.manifest.audio?.[key]
      const url=path&&pack?.urls.get(path)
      if(!url){if(fallback)sound(audio,fallback);return}
      let buffer=audioCache.get(url)
      if(!buffer){
        buffer=fetch(url).then(response=>response.arrayBuffer()).then(bytes=>audio.decodeAudioData(bytes))
        audioCache.set(url,buffer)
      }
      void buffer.then(decoded=>{
        if(current.current.audio!==audio||current.current.pack!==pack||audio.state!=='running')return
        const source=audio.createBufferSource(), gain=audio.createGain()
        source.buffer=decoded
        gain.gain.value=.3
        source.connect(gain);gain.connect(audio.destination)
        source.start()
      }).catch(()=>{if(fallback&&current.current.audio===audio&&current.current.pack===pack)sound(audio,fallback)})
    }
    let previous=positions(field),clock=0,debt=0,frame=0,updated=0,saved=0,finished=false,effect=0,lastTone=0
    const resize=new ResizeObserver(()=>{
      const b=node.getBoundingClientRect(),scale=Math.min(1.65,devicePixelRatio||1,1900/Math.max(1,b.width))
      node.width=Math.max(1,Math.round(b.width*scale));node.height=Math.max(1,Math.round(b.height*scale))
    })
    resize.observe(node)
    function loop(now:number) {
      const p=current.current
      const delta=clock?Math.min(now-clock,250):0
      clock=now
      if(p.pack!==skinPack){
        skinPack=p.pack;ground=terrain(field.rows,skinPack);audioCache.clear()
      }
      if(p.remote&&p.initial!==source) {
        source=p.initial;previous=positions(field);field=structuredClone(source);model.current=field
        debt=Math.min(p.ping/2,3*tickMs)
        if(debt>=tickMs){advance(field,field.tick+Math.floor(debt/tickMs));debt%=tickMs}
      }
      if(!p.paused&&!field.result&&!document.hidden) {
        debt+=delta
        while(debt>=tickMs&&!field.result){
          previous=positions(field);step(field);debt-=tickMs
        }
      }
      const marker=cursor.current
      const ghost=marker&&p.choice?{...marker,id:'type' in p.choice?p.choice.type:undefined,enemy:p.choice.kind==='spawn'}:null
      skin.begin(p.pack,now)
      const cues=paint(ctx,field,atlas,ground,p.seat,previous,Math.min(1,debt/tickMs),now,ghost,skin)
      if(now-updated>100||(field.result&&!finished)){p.onUpdate(field);updated=now}
      if(!p.remote&&((now-saved>3500&&!p.paused&&!field.result)||(field.result&&!finished))){p.onSave(field);saved=now}
      finished=!!field.result
      const fx=field.effects.at(-1)
      if(fx&&fx.uid>effect){
        effect=fx.uid
        if(p.audio&&now-lastTone>75){playSound(cues[0]??'effect-'+fx.kind,fx.kind);lastTone=now}
      }
      else if(cues.length&&p.audio&&now-lastTone>75){playSound(cues[0]);lastTone=now}
      frame=requestAnimationFrame(loop)
    }
    frame=requestAnimationFrame(loop)
    return()=>{cancelAnimationFrame(frame);resize.disconnect();model.current=null}
  },[])
  function submitIntent(action:Intent) {
    const g=model.current
    if(!g||props.paused)return
    if(props.remote){props.onAction(action);return}
    const problem=command(g,props.seat,action)
    props.onIssue(problem??'')
    if(!problem){props.onUpdate(g);props.onSave(g)}
  }
  function plot(row:number,col:number) {
    const choice=props.choice
    if(!choice||row<0||row>=props.initial.rows||col<0)return
    if(choice.kind==='spawn'){
      if(col===9)submitIntent({...choice,row});else props.onIssue('Deploy in the striped gate column.')
    } else if(col<9)submitIntent({...choice,row,col})
  }
  function point(event:PointerEvent<HTMLCanvasElement>){
    const rect=event.currentTarget.getBoundingClientRect()
    const x=(event.clientX-rect.left)*width/rect.width-left,y=(event.clientY-rect.top)*height(props.initial.rows)/rect.height-top
    return{x,y,row:Math.floor(y),col:Math.floor(x)}
  }
  function click(event:PointerEvent<HTMLCanvasElement>){
    const {x,y,row,col}=point(event),g=model.current
    const item=g?.lights.find(l=>l.owner===props.seat&&Math.hypot(l.x-x,Math.max(.38-top,lightY(l,g.tick))-y)<.35)
    if(item)submitIntent({kind:'collect',uid:item.uid});else plot(row,col)
  }
  function key(event:KeyboardEvent<HTMLCanvasElement>){
    const moves:Record<string,[number,number]>={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]}
    const move=moves[event.key],{row,col}=keyboard.current
    if(move){event.preventDefault();keyboard.current={row:Math.max(0,Math.min(props.initial.rows-1,row+move[0])),col:Math.max(0,Math.min(9,col+move[1]))};cursor.current=keyboard.current}
    else if(event.key==='Enter'||event.key===' '){event.preventDefault();plot(row,col)}
    else if(event.key.toLowerCase()==='g'){const light=model.current?.lights.find(l=>l.owner===props.seat);if(light)submitIntent({kind:'collect',uid:light.uid})}
  }
  return <canvas className="bw-canvas" ref={canvas} tabIndex={0} role="application" aria-label="Garden. Arrow keys move. Enter uses a card. G gathers light." style={{aspectRatio:width+' / '+height(props.initial.rows)}}
    onPointerMove={event=>{const p=point(event);cursor.current=p.row>=0&&p.row<props.initial.rows&&p.col>=0&&p.col<=9?p:null}}
    onPointerLeave={()=>{cursor.current=null}} onPointerDown={click} onKeyDown={key}/>
}
