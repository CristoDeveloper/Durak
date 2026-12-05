import { expect,test } from '@playwright/test'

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
