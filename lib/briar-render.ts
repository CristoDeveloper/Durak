import { lightY,owner,type Field } from './briar'
import { plants,raiders,type PlantId,type RaiderId } from './briar-roster'
import { PackAnimation } from './briar-pack-animation'
import type { LoadedPack } from './briar-pack'
export const width = 11.1
export const left = 1.07
export const top = .46
export const height = (rows:number) => rows + .75
const plantSprites:Record<PlantId,number> = {needle:0,lamp:1,stone:2,pop:3,trap:3,ice:4,jaw:5,twin:0,fan:0,flare:3,barbs:2,gate:2,hammer:5,lantern:1,salvo:0,kiln:3,armor:2,sling:6,shock:6,mortar:6,moss:4,mist:5,nova:3,hush:7}
const raiderSprites:Record<RaiderId,number> = {rust:8,horn:8,boiler:9,plate:9,leap:10,fuse:9,shield:11,track:10,choir:12,drone:15,volatile:13,hover:12,auger:11,coil:10,titan:14,rivet:15}
export const cell = (id:PlantId|RaiderId,enemy:boolean) => enemy ? raiderSprites[id as RaiderId] : plantSprites[id as PlantId]
type Ctx = CanvasRenderingContext2D
const fill = (c:Ctx,color:string,x:number,y:number,w:number,h:number) => { c.fillStyle=color;c.fillRect(x,y,w,h) }
export const positions = (g:Field) => new Map([...g.raiders,...g.shots].map(e=>[e.uid,e.x]))

export function terrain(rows:number, pack?:LoadedPack|null) {
  const layer = document.createElement('canvas')
  layer.width=1110;layer.height=Math.round(height(rows)*100)
  const c=layer.getContext('2d')!
  c.scale(100,100)
  const g=c.createLinearGradient(0,0,9,height(rows))
  g.addColorStop(0,'#305e4c');g.addColorStop(1,'#1d463e')
  c.fillStyle=g;c.fillRect(0,0,width,height(rows))
  const get=(id:string)=>pack?.images.get(pack.manifest.images?.[id]??'')
  const field=get('field'),texture=get('field-texture')
  if(field)c.drawImage(field,0,0,width,height(rows))
  if(texture){
    for(let row=0;row<rows;row++)for(let col=0;col<9;col++)c.drawImage(texture,left+col,top+row,1,1)
  }
  for (let row=0;row<rows;row++) {
    const y=row+top
    fill(c,row%2 ? '#071d1b29':'#aceac017',0,y,width,1)
    for(let col=0;col<9;col++) {
      fill(c,(row+col)%2?'#a6d4a311':'#0f21221d',left+col+.025,y+.027,.95,.95)
      c.strokeStyle='#c4e9be2a';c.lineWidth=.012;c.strokeRect(left+col+.025,y+.027,.95,.95)
    }
    if(row && rows!==5 && row%3===0) fill(c,'#d7b68cd1',0,y-.012,width,.029)
  }
  let seed=73
  const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  c.lineWidth=.017
  for(let i=0;i<(field||texture?0:rows*550);i++) {
    const x=rnd()*width,y=rnd()*height(rows)
    c.strokeStyle=i%4?'#12322e6d':'#daf3ac38'
    c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+.038,y-.065,x+.044,y-.070);c.stroke()
  }
  fill(c,'#122125',0,0,.92,height(rows));fill(c,'#263536',10.19,0,1,height(rows))
  fill(c,'#14272a',0,0,width,.33)
  for(let row=0;row<rows;row++) {
    fill(c,'#061b1d',.19,row+.70,.58,.54)
    fill(c,'#86b993',.26,row+.76,.43,.031)
    for(let i=0;i<4;i++) fill(c,'#c8845b',10.28,row+.52+i*.20,.048,.11)
  }
  c.fillStyle='#b9c8b6';c.font='.14px monospace';c.textAlign='center'
  for(let col=0;col<9;col++) c.fillText(String(col+1).padStart(2,'0'),left+col+.5,.23)
  c.fillText('GATE',10.63,.23)
  return layer
}
function sprite(c:Ctx,atlas:HTMLImageElement,index:number,x:number,y:number,size:number,angle=0,impulse=0,hue=0) {
  if(!atlas.complete||!atlas.naturalWidth)return
  const sw=atlas.naturalWidth/4,sh=atlas.naturalHeight/4
  c.save();c.translate(x,y);c.rotate(angle);c.scale(1,1-impulse)
  if(hue)c.filter='hue-rotate('+hue+'deg)'
  c.drawImage(atlas,index%4*sw,Math.floor(index/4)*sh,sw,sh,-size/2,-size*.91,size,size)
  c.restore()
}
function shadow(c:Ctx,x:number,y:number,s:number) {
  c.fillStyle='#061b20a6';c.beginPath();c.ellipse(x,y,s,s*.31,0,0,Math.PI*2);c.fill()
}
type Ghost={row:number;col:number;id?:PlantId|RaiderId;enemy:boolean}
export function paint(c:Ctx,g:Field,atlas:HTMLImageElement,terrainLayer:HTMLCanvasElement,seat:number,
  previous:Map<number,number>,fraction:number,time:number,ghost:Ghost|null,skin:PackAnimation) {
  c.setTransform(c.canvas.width/width,0,0,c.canvas.height/height(g.rows),0,0)
  c.drawImage(terrainLayer,0,0,width,height(g.rows))
  for(const [slot,until] of Object.entries(g.scorched)) if(until>g.tick)fill(c,'#4a271bc8',left+Number(slot)%9,top+Math.floor(Number(slot)/9),1,1)
  if(g.mode==='coop')for(let i=0;i<g.players.length;i++)if(!g.players[i].alive)fill(c,'#12212ea0',0,top+i*3,width,3)
  if(ghost) {
    const y=ghost.row+top,x=ghost.col+left
    const legal=ghost.enemy?ghost.col===9:ghost.col<9&&owner(g,ghost.row)===seat
    fill(c,legal?'#e5e9a541':'#ff926643',x+.03,y+.035,.93,.93)
    if(ghost.id&&legal){c.globalAlpha=.52;if(!skin.preview(c,ghost.id,x+.5,y+.87))sprite(c,atlas,cell(ghost.id,ghost.enemy),x+.5,y+.87,.86);c.globalAlpha=1}
  }
  for(const sweep of g.sweeps) {
    const x=left+sweep.x,y=top+sweep.row+.77
    shadow(c,x,y+.1,.27)
    const image=skin.image('sweeper')
    if(image)c.drawImage(image,x-.36,y-.39,.72,.52)
    else {
      fill(c,'#172226',x-.26,y+.02,.52,.14)
      fill(c,sweep.active?'#ffba60':'#639080',x-.22,y-.1,.44,.17)
    }
  }
  for(const p of g.plants) {
    const x=left+p.col+.5,y=top+p.row+.92
    const impulse=Math.max(0,(4-(g.tick-p.worked))/4)
    shadow(c,x,y,.29)
    if(p.shell)fill(c,'#a67ed462',x-.35,y-.64,.7,.72)
    skin.render(c,p.uid,{ id:p.type,x,y,hit:p.flash,attack:p.worked,hitting:g.tick-p.flash<2,attacking:impulse>0 },
      ()=>sprite(c,atlas,plantSprites[p.type],x-impulse*.05,y,p.type==='gate'?1.1:p.type==='moss'||p.type==='barbs'?.69:.92,Math.sin(time*.0027+p.uid)*.069-impulse*.11,impulse*.13,p.type==='fan'||p.type==='salvo'?40:0))
    if(p.hp<plants[p.type].hp)fill(c,'#cbde90',x-.25,y+.04,.5*p.hp/plants[p.type].hp,.045)
  }
  const px=(id:number,x:number)=>left+(previous.get(id)??x)+(x-(previous.get(id)??x))*fraction
  for(const r of g.raiders) {
    const x=px(r.uid,r.x),ground=top+r.row+.90
    const y=ground-(r.type==='hover'&&r.x>1.8?.26:0)+(r.type==='auger'&&r.x>3.8?.15:0)
    const bite=Math.max(0,(r.next-g.tick)/7)
    const swing=Math.sin(time*.011+r.uid)*.09
    shadow(c,x,ground,.31)
    skin.render(c,r.uid,{ id:r.type,x,y,hit:r.flash,attack:r.next,hitting:g.tick-r.flash<2,attacking:bite>0 },
      ()=>sprite(c,atlas,raiderSprites[r.type],x-bite*.07,y+Math.abs(swing)*.18,r.type==='titan'?1.23:r.type==='drone'||r.type==='rivet'?.67:.93,swing+bite*.14,bite*.1,r.slow>g.tick||r.stun>g.tick?148:r.type==='plate'?-22:0))
    if(r.armor)fill(c,'#b0d2d2',x-.25,y-.72,.5*r.armor/raiders[r.type].armor,.047)
    if(r.hp<raiders[r.type].hp)fill(c,'#e88b75',x-.25,ground+.043,.5*r.hp/raiders[r.type].hp,.047)
  }
  const cues=skin.finish(c)
  for(const shot of g.shots)if(shot.born<=g.tick){
    const arc=shot.until===undefined?0:Math.sin(Math.PI*(g.tick-shot.born+fraction)/(shot.until-shot.born))*.69
    const x=px(shot.uid,shot.x),y=top+shot.row+.43-arc
    const image=skin.image(shot.fire?'projectile-fire':'projectile-'+shot.kind)??skin.image('projectile')
    if(image)c.drawImage(image,x-.17,y-.14,.34,.28)
    else fill(c,shot.fire?'#ff9d6c':shot.kind==='frost'?'#b2edfc':'#e4f390',x-.11,y,.22,.08)
  }
  for(const light of g.lights) if(light.owner===seat) {
    const x=left+light.x,y=Math.max(.38,top+lightY(light,g.tick+fraction))
    const image=skin.image(light.red?'red-sun':'amber')
    if(image){c.drawImage(image,x-.24,y-.24,.48,.48);continue}
    c.save();c.translate(x,y);c.rotate(time*.002);c.shadowBlur=12
    c.fillStyle=light.red?'#ff7d69':'#ffc36b';c.shadowColor=c.fillStyle;c.strokeStyle='#ffedbb';c.lineWidth=.023
    c.beginPath()
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5,r=i%2?.13:.23
      if(i)c.lineTo(Math.cos(a)*r,Math.sin(a)*r);else c.moveTo(Math.cos(a)*r,Math.sin(a)*r)
    }
    c.closePath();c.fill();c.stroke();c.restore()
  }
  for(const fx of g.effects){
    const age=Math.max(0,(g.tick-fx.tick+fraction)/10),x=left+fx.x,y=top+fx.row+.48
    const image=skin.image('effect-'+fx.kind)??skin.image('effect')
    if(image){c.globalAlpha=Math.max(0,1-age);c.drawImage(image,x-.34,y-.34,.68,.68);c.globalAlpha=1;continue}
    if(fx.kind==='surge')continue
    const hot=fx.kind==='fire'||fx.kind==='armor'
    c.strokeStyle=hot?'#ffa464':fx.kind==='ice'?'#d4efff':'#efe2a9';c.globalAlpha=Math.max(0,1-age)
    c.lineWidth=.028;c.beginPath();c.arc(x,y,.08+age*(hot?1.25:.43),0,Math.PI*2);c.stroke()
    for(let i=0;i<(hot?8:4);i++){const a=i*2.4+fx.uid;fill(c,c.strokeStyle,x+Math.cos(a)*age,y+Math.sin(a)*age-age*.2,.044,.035)}
    c.globalAlpha=1
  }
  return cues
}
