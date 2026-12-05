import { expect,test } from '@playwright/test'
import { createField } from '../lib/briar'
import { newCampaign } from '../lib/briar-online'
import { raiders } from '../lib/briar-roster'

test('arcade opens Briarwatch and campaign saves and resumes',async ({page}) => {
  await page.goto('/')
  await page.getByRole('link',{name:'Enter greenhouse'}).click()
  await expect(page.getByRole('heading',{name:'Briarwatch',exact:true})).toBeVisible()
  await page.getByRole('button',{name:'Start campaign'}).click()
  const field=page.getByRole('application',{name:/Garden/})
  await expect(field).toBeVisible()
  await expect(page.locator('.bw-seed')).toHaveCount(8)
  const result=await field.evaluate(async node=>{
    const times=await new Promise<number[]>(resolve=>{
      const samples:number[]=[]
      function frame(t:number){samples.push(t);if(samples.length>=48)resolve(samples);else requestAnimationFrame(frame)}
      requestAnimationFrame(frame)
    })
    return {width:node.clientWidth,viewport:innerWidth,fps:Math.round(47000/(times.at(-1)!-times[0]))}
  })
  expect(result.width).toBeGreaterThan(result.viewport*.86)
  expect(result.width).toBeLessThanOrEqual(result.viewport)
  console.log('Briarwatch Chromium frame sample',result)
  await page.getByRole('button',{name:'Save & exit'}).click()
  await page.reload()
  await page.getByRole('button',{name:'Continue campaign'}).click()
  await expect(field).toBeVisible()
})

test('keyboard training gathers amber and places a plant',async ({page}) => {
  await page.goto('/briarwatch')
  await page.getByRole('button',{name:'How to play'}).click()
  await page.getByRole('button',{name:'Train as a grower'}).click()
  const field=page.getByRole('application',{name:/Garden/})
  await field.press('g')
  await expect(page.getByText('Select Needle Reed',{exact:false})).toBeVisible()
  await page.getByRole('button',{name:/Needle Reed/}).click()
  await field.press('Enter')
  await expect(page.getByText('Place an Amber Bell',{exact:false})).toBeVisible()
  await expect(page.locator('.bw-balance strong')).toHaveText('70')
  await page.getByRole('button',{name:'Pause',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Paused'})).toBeVisible()
})

test('renders a nine-lane field with thirty-six raiders',async ({page},info) => {
  test.skip(info.project.name!=='desktop','Measure the desktop renderer once')
  const field=createField('coop',1153,1,3)
  for(let row=0;row<9;row++){
    for(let i=0;i<4;i++)field.raiders.push({uid:++field.uid,row,type:'rust',x:4+i*1.21,hp:raiders.rust.hp,armor:0,slow:0,stun:0,next:0,ability:0,flash:0})
    for(const col of [1,3])field.plants.push({uid:++field.uid,type:'needle',row,col,hp:100,shell:0,shellAt:0,next:0,flash:0,worked:0})
  }
  await page.addInitScript(save=>localStorage.setItem('briar:continue',JSON.stringify(save)),{...newCampaign(),field})
  await page.goto('/briarwatch')
  const sprites=page.waitForResponse(response=>response.url().includes('%2Fbriar%2Fsprites.png'))
  await page.getByRole('button',{name:'Continue campaign'}).click()
  expect((await sprites).ok()).toBe(true)
  const board=page.getByRole('application',{name:/Garden/})
  const measured=await board.evaluate(async node=>{
    const times=await new Promise<number[]>(resolve=>{
      const samples:number[]=[]
      function frame(t:number){samples.push(t);if(samples.length>=48)resolve(samples);else requestAnimationFrame(frame)}
      requestAnimationFrame(frame)
    })
    return {ratio:node.clientHeight/node.clientWidth,fps:Math.round(47000/(times.at(-1)!-times[0]))}
  })
  expect(measured.ratio).toBeGreaterThan(.85)
  console.log('Briarwatch loaded field sample',measured)
})
