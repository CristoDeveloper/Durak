import { expect, test } from '@playwright/test'

test('portal signs users in, registers them and shares the session with both games', async ({ page }) => {
  let profile: { name: string } | null = null
  let registered = false
  await page.route('**/api/durak', async route => {
    const { op, name } = route.request().postDataJSON()
    if (op === 'profile') return route.fulfill({ json: { data: profile } })
    if (op === 'register') registered = true
    if (op === 'login' && !registered) return route.fulfill({ status: 401, json: { error: 'loginFailed' } })
    if (op === 'login' || op === 'register') profile = { name }
    if (op === 'logout') profile = null
    return route.fulfill({ json: { data: profile } })
  })
  await page.route('**/api/briar', route => route.fulfill({ json: { data: profile } }))
  await page.goto('/')

  async function submit(label: string) {
    await page.getByRole('button', { name: label, exact: true }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Username').fill('PortalTester')
    await dialog.getByLabel('Password').fill('ArcadeTestPassword')
    await dialog.getByRole('button', { name: label, exact: true }).click()
    return dialog
  }

  const login = await submit('Sign in')
  await expect(login.getByRole('alert')).toHaveText('Username or password is incorrect.')
  await login.press('Escape')
  const register = await submit('Create account')
  await expect(register).toBeHidden()

  await page.getByRole('link', { name: 'Start game' }).click()
  await expect(page.getByRole('button', { name: 'PortalTester' })).toBeVisible()
  await page.getByRole('link', { name: 'Home', exact: true }).click()
  await expect(page).toHaveURL(/\/$/)
  await page.getByRole('link', { name: 'Enter greenhouse' }).click()
  await expect(page.getByRole('button', { name: 'PortalTester' })).toBeVisible()
  await page.getByRole('link', { name: 'Home', exact: true }).click()
  await expect(page).toHaveURL(/\/$/)

  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled()
  await expect(await submit('Sign in')).toBeHidden()
  await expect(page.getByText('PortalTester', { exact: true })).toBeVisible()
})
