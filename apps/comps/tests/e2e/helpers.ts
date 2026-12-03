import { expect, type Page } from './fixtures'

/** No sideways scroll (RSP-001 / AUTH-008). On failure, names what sticks out past the window. */
export async function expectNoSidewaysScroll(page: Page) {
  const r = await page.evaluate(() => {
    const W = document.documentElement.clientWidth
    const over = document.documentElement.scrollWidth - W
    const culprits = over > 0
      ? Array.from(document.querySelectorAll('body *'))
          .filter((e) => e.getBoundingClientRect().right > W + 0.5)
          .slice(0, 8)
          .map((e) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}.${String(e.className).split(' ')[0]} right=${Math.round(e.getBoundingClientRect().right)}`)
      : []
    return { over, W, culprits }
  })
  expect(r.over, `sideways scroll at ${r.W} px: ${r.culprits.join(' | ')}`).toBeLessThanOrEqual(0)
}

/** Pick a place in the deal form's place picker (v2 05 §6.4) by its exact name. */
export async function pickPlace(page: Page, name: string, id = 'aLoc') {
  // Empty first: the same text again would not count as a change, and the list would stay shut.
  await page.locator(`#${id}`).fill('')
  await page.locator(`#${id}`).fill(name)
  await page.locator(`#${id}-list [role="option"]`).filter({ has: page.locator('.ppname', { hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }) }).first().click()
  await expect(page.locator(`#${id}`)).toHaveValue(name)
}

/** Set a date with the app's calendar (v2 05 §6.3); '' clears it. */
export async function setDate(page: Page, iso: string, id = 'aDate') {
  await page.locator(`#${id}`).click()
  const pop = page.locator('.calpop')
  await expect(pop).toBeVisible()
  if (!iso) {
    const clear = pop.getByRole('button', { name: 'Clear' })
    if (await clear.count()) await clear.click()
    else await page.keyboard.press('Escape')
    return
  }
  await pop.getByLabel('Year', { exact: true }).selectOption(iso.slice(0, 4))
  await pop.getByLabel('Month', { exact: true }).selectOption(String(Number(iso.slice(5, 7)) - 1))
  await pop.locator(`button[data-day="${iso}"]`).click()
  await expect(page.locator(`#${id}`)).toHaveAttribute('data-value', iso)
}

/**
 * Is file storage set up on the server under test? A deployment without the storage variables
 * answers the file routes with 503 (PLATFORM.md P35), so file tests skip there.
 */
export async function storageReady(r: import('@playwright/test').APIRequestContext, baseURL: string): Promise<boolean> {
  const res = await r.post('/api/uploads', { data: { kind: 'document', fileName: 'probe.txt', bytes: 1 }, headers: { origin: baseURL } })
  return res.status() !== 503
}
