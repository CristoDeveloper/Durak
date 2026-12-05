import { expect, test } from '@playwright/test'

test('the game room links to each Elo board and the global average', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Elo rankings', exact: true }).click()
  await expect(page).toHaveURL(/\/rankings$/)
  const tabs = page.getByRole('navigation', { name: 'Rankings', exact: true })
  await expect(tabs.getByRole('link', { name: 'Global', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByText('each count for one third', { exact: false })).toBeVisible()
  for (const [title, slug] of [['Durak', 'durak'], ['Chess', 'chess'], ['Briarwatch', 'briarwatch']]) {
    const tab = tabs.getByRole('link', { name: title, exact: true })
    await tab.click()
    await expect(page).toHaveURL(new RegExp('/rankings/' + slug + '$'))
    await expect(tab).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
  }
})
