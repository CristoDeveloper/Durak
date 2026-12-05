import { expect, test } from '@playwright/test'

test('guest starts a bot game and completes a lesson', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Eclipsar Play' })).toBeVisible()
  await page.getByRole('link', { name: 'Start game' }).click()
  await expect(page.getByRole('heading', { name: 'A better hand. A smarter play.' })).toBeVisible()
  await page.locator('.hero').getByRole('button', { name:'Play vs bots' }).click()
  await page.getByLabel('Variant').selectOption('transfer')
  await page.getByRole('button', { name:'Start game' }).click()
  await expect(page.getByRole('region', { name:'Table' })).toBeVisible()
  await expect(page.locator('.hand button')).toHaveCount(6)
  await page.getByRole('navigation').getByRole('button', { name:'Learn to play' }).click()
  await expect(page.getByRole('heading',{ name:'Ranks and suits' })).toBeVisible()
  await page.getByRole('button',{name:'8 Clubs',exact:true}).click()
  await expect(page.getByText('Lesson complete',{exact:true})).toBeVisible()
  await page.getByRole('button',{name:'Next lesson'}).click()
  await expect(page.getByRole('heading',{name:'Trump suit'})).toBeVisible()
  await page.getByRole('button',{name:'6 Hearts',exact:true}).click()
  await expect(page.getByText('Lesson complete',{exact:true})).toBeVisible()
})

test('defense overlaps its attack and leaves the attack corner readable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/#tutorial')
  await page.getByRole('button', { name: /5 Throw in/ }).click()
  const pair = page.getByRole('button', { name: '7 Clubs / 8 Clubs' })
  await expect(pair).toBeVisible()
  expect(await pair.evaluate(element => {
    const attack = element.querySelector('.attack-card > .card')!.getBoundingClientRect()
    const defense = element.querySelector('.defense-card > .card')!.getBoundingClientRect()
    const corner = element.querySelector('.attack-card .corner:not(.bottom)')!.getBoundingClientRect()
    const face = document.elementFromPoint(defense.left + defense.width / 2, defense.top + defense.height / 3)
    return attack.left < defense.left && defense.left < attack.right &&
      attack.top < defense.top && defense.top < attack.bottom && corner.bottom <= defense.top &&
      !!face?.closest('.defense-card') && getComputedStyle(element.querySelector('.attack-card .corner.bottom')!).visibility === 'hidden'
  })).toBe(true)
})

test('independent accounts join, play, reconnect and record a result', async ({ browser, baseURL }, info) => {
  test.skip(!process.env.DURAK_E2E_ONLINE || info.project.name !== 'desktop', 'Requires the configured online backend')
  const a = await browser.newContext({ baseURL })
  const b = await browser.newContext({ baseURL })
  const call = async (context: typeof a, op: string, fields: object = {}) => {
    const response = await context.request.post('/api/durak',{ data:{ ...fields,op } })
    expect(response.ok(), await response.text()).toBe(true)
    return (await response.json()).data
  }
  try {
    const prefix = 'Q' + Date.now().toString(36)
    for (const [ctx, suffix] of [[a, 'a'], [b, 'b']] as const) {
      await call(ctx,'register',{ name:prefix+suffix,password:'durak-playwright-015' })
    }
    const room = await call(a,'create',{ mode:'transfer',size:2,timer:45,visibility:'private',bots:false,level:'normal' })
    const code = room.code
    await call(b,'join',{code})
    await call(b,'ready',{code,ready:true})
    const started = await call(a,'start',{code})
    const player = started.game.turn === 0 ? a : b
    const theirs = await call(player,'get',{code})
    expect(theirs.game).not.toHaveProperty('hands')
    expect(theirs.game).not.toHaveProperty('deck')
    const action = theirs.game.actions.find((move: { type:string })=>move.type==='attack')
    const updated = await call(player,'action',{code,action,version:theirs.version,requestId:crypto.randomUUID()})
    expect(updated.version).toBeGreaterThan(theirs.version)
    const page = await b.newPage()
    await page.goto('/?room='+code)
    await expect(page.getByRole('region',{name:'Table'})).toBeVisible()
    await page.reload()
    await expect(page.getByRole('region',{name:'Table'})).toBeVisible()
    await call(b,'leave',{code})
    const result = await call(a,'get',{code})
    expect(result.game.result.reason).toBe('forfeit')
    const profile = await call(a,'profile')
    expect(profile.transfer.wins).toBe(1)
    expect(profile.rating).toBe(1200)
  } finally { await Promise.all([a.close(),b.close()]) }
})
