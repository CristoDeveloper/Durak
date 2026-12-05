import { expect,test,type BrowserContext } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import type { RoomView } from '../lib/briar-online'

async function api<T>(context:BrowserContext,op:string,fields:object={},shared=false){
  const response=await context.request.post(shared?'/api/durak':'/api/briar',{data:{...fields,op}})
  expect(response.ok(),op+' · '+response.status()+' · '+await response.text()).toBe(true)
  return (await response.json()).data as T
}
for(const mode of ['duel','coop'] as const){
  test('live '+mode+' shares the field and reconnects after reload',async({browser,baseURL},info)=>{
    test.skip(process.env.BRIAR_E2E_ONLINE!=='1'||info.project.name!=='desktop','Requires a configured deployment')
    test.slow()
    const size=mode==='duel'?2:3
    const contexts=await Promise.all(Array.from({length:size},()=>browser.newContext({baseURL})))
    const tag='BriarLive'+Date.now().toString(36)
    try{
      for(let seat=0;seat<size;seat++)await api(contexts[seat],'register',{name:tag+seat,password:crypto.randomUUID()},true)
      const {code}=await api<RoomView>(contexts[0],'create',{mode,size,role:'defender'})
      const pages=await Promise.all(contexts.map(c=>c.newPage()))
      await Promise.all(pages.map(page=>page.goto('/briarwatch?room='+code)))
      for(const guest of pages.slice(1)){
        await guest.getByRole('button',{name:'Ready',exact:true}).click()
        await expect(guest.getByRole('button',{name:'Cancel ready'})).toBeVisible()
      }
      const host=pages[0],board=host.getByRole('application',{name:/Garden/})
      await host.getByRole('button',{name:'Start match'}).click()
      await expect(board).toBeVisible()
      await host.getByRole('button',{name:'Settings',exact:true}).click()
      await host.getByLabel('Import ZIP').setInputFiles({
        name:'online-art.zip',mimeType:'application/zip',
        buffer:Buffer.from(zipSync({'manifest.json':strToU8(JSON.stringify({
          version:1,name:'Online Local Art',game:{name:'Host Private Theme'},entities:{},
        }))})),
      })
      await expect(host.getByLabel('Active pack').locator('option:checked')).toHaveText('Online Local Art')
      await host.getByRole('button',{name:'Close dialog'}).click()
      await expect(host.locator('.bw-pack-name')).toHaveText('Host Private Theme')
      await expect(pages[1].locator('.bw-pack-name')).toHaveText('Briarwatch')
      await host.locator('.bw-seed').first().click()
      await board.press('ArrowUp');await board.press('Enter')
      await expect.poll(async()=> (await api<RoomView>(contexts[0],'get',{code})).field?.plants.length).toBe(1)
      const assigned=await Promise.all(contexts.map(context=>api<RoomView>(context,'get',{code})))
      expect(assigned.map(view=>view.seat).sort((a,b)=>a-b)).toEqual(Array.from({length:size},(_,seat)=>seat))
      for(let seat=1;seat<size;seat++){
        const guestBoard=pages[seat].getByRole('application',{name:/Garden/})
        await expect(guestBoard).toBeVisible()
        await pages[seat].reload()
        await expect(guestBoard).toBeVisible()
        const seen=await api<RoomView>(contexts[seat],'get',{code})
        expect(seen.seat).toBe(assigned[seat].seat)
        expect(seen.field?.plants).toHaveLength(1)
        expect(seen.field?.rows).toBe(mode==='coop'?9:5)
      }
      if(mode==='duel'){
        const guest=pages[1],field=guest.getByRole('application',{name:/Garden/})
        await expect(guest.locator('.bw-balance')).toContainText('Red Sun')
        await expect(guest.getByText('Preparation',{exact:true})).toHaveCount(0,{timeout:22000})
        await guest.getByRole('button',{name:/Rust Scout/}).click()
        const box=(await field.boundingBox())!
        await field.click({position:{x:box.width*.957,y:box.height*.27}})
        await expect.poll(async()=> (await api<RoomView>(contexts[0],'get',{code})).field?.raiders.length).toBeGreaterThan(0)
      }
      for(const context of contexts.slice(1))await api(context,'leave',{code})
      if(mode==='coop')await api(contexts[0],'leave',{code})
      const result=await api<RoomView>(contexts[0],'get',{code})
      expect(result.status).toBe('ended')
    } finally {await Promise.all(contexts.map(c=>c.close()))}
  })
}
