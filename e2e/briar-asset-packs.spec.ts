import { expect, test } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'

test('imports local art, renders it on the board and restores it after reload', async ({ page }) => {
  await page.goto('/briarwatch')
  const png = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 128
    canvas.height = 64
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ff00e1'
    ctx.fillRect(0, 0, 64, 64)
    ctx.fillStyle = '#2c00ff'
    ctx.fillRect(64, 0, 64, 64)
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
  const manifest = {
    version: 1, name: 'Classroom Art', game: { name: 'Classroom Garden', logo: 'art.png' },
    images: { field: 'art.png', cover: 'art.png', 'ui-card': 'art.png', 'ui-spade': 'art.png' },
    entities: { needle: {
      name: 'Pink Test Plant', description: 'Custom text for the almanac.', sheet: 'art.png',
      hitbox: { x: -28, y: -56, width: 56, height: 56 },
      animations: { idle: { loop: true, frames: [
        { x: 0, y: 0, width: 64, height: 64, ms: 130 }, { x: 64, y: 0, width: 64, height: 64, ms: 130 },
      ] } },
    } },
  }
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByLabel('Import ZIP').setInputFiles({
    name: 'classroom.zip', mimeType: 'application/zip',
    buffer: Buffer.from(zipSync({ 'manifest.json': strToU8(JSON.stringify(manifest)), 'art.png': png })),
  })
  await expect(page.getByLabel('Active pack').locator('option:checked')).toHaveText('Classroom Art')
  await page.getByRole('button', { name: 'Close dialog' }).click()
  await expect(page.getByRole('heading', { name: 'Classroom Garden' })).toBeVisible()
  await expect(page.locator('.bw-pack-logo')).toBeVisible()
  await page.getByRole('button', { name: 'Almanac' }).click()
  await expect(page.getByText('Custom text for the almanac.')).toBeVisible()
  await page.getByRole('button', { name: 'Close dialog' }).click()

  await page.getByRole('button', { name: 'How to play' }).click()
  await page.getByRole('button', { name: 'Train as a grower' }).click()
  const board = page.getByRole('application', { name: /Garden/ })
  await board.press('g')
  const card = page.getByRole('button', { name: /Pink Test Plant/ })
  await expect(card).toBeVisible()
  await expect(card.locator('.bw-custom-sprite')).toBeVisible()
  await card.click()
  await board.press('Enter')
  await expect(page.getByText(/Place an Amber Bell/)).toBeVisible()
  const frames = await board.evaluate(async element => {
    const canvas = element as HTMLCanvasElement
    // A selected 64px image covers the center of the plant at row 2, column 3.
    const ctx = canvas.getContext('2d')!
    const seen = new Set<number>()
    for (let i = 0; i < 32; i++) {
      await new Promise(resolve => requestAnimationFrame(resolve))
      const [r, g, b] = ctx.getImageData(Math.round(canvas.width * 4.57 / 11.1),
        Math.round(canvas.height * 2.96 / 5.75), 1, 1).data
      if (g < 10 && b > 200) seen.add(r > 180 ? 1 : 2)
    }
    return [...seen]
  })
  expect(new Set(frames)).toEqual(new Set([1, 2]))

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Classroom Garden' })).toBeVisible()
  await page.getByRole('link', { name: 'Home', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Classroom Garden' })).toBeVisible()
  await page.getByRole('link', { name: 'Enter greenhouse' }).click()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByLabel('Active pack').selectOption('original')
  await page.getByRole('button', { name: 'Close dialog' }).click()
  await expect(page.getByRole('heading', { name: 'Briarwatch', exact: true })).toBeVisible()
})
