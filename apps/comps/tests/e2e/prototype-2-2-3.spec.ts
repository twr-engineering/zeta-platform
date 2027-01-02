import { expect, test, type Page } from './fixtures'

import { expectNoSidewaysScroll } from './helpers'
import { ADMIN_STATE } from './users'

// The app brought in line with prototype 2.2.3, with #110 and #111, on the sample data.
test.use({ storageState: ADMIN_STATE })

const phone = { width: 390, height: 844 }
/** The step the form is on lies wholly inside the step bar. */
const stepInView = (page: Page) =>
  page.locator('.lfsteps').evaluate((row) => {
    const r = row.getBoundingClientRect()
    const c = row.querySelector('[aria-current="step"]')!.getBoundingClientRect()
    return c.left >= r.left && c.right <= r.right
  })

test('Closed deals: the block and lot can be typed any way (#110)', async ({ page }) => {
  await page.goto('/deals')
  await page.locator('#dSearch').fill('blk 22 lot 27')
  await expect(page.locator('main')).toContainText('B22 L27')
})

test('the phone step bar follows the step, both ways (#111)', async ({ page }) => {
  await page.setViewportSize(phone)
  await page.goto('/listings/new')
  await expect(page.locator('#lfq-1')).toBeVisible()
  for (let n = 1; n < 7; n++) {
    await page.locator('#lfNext').click()
    await expect(page.locator(`#lfs-${n + 1}`)).toHaveAttribute('aria-current', 'step')
    await expect.poll(() => stepInView(page), `step ${n + 1}`).toBe(true)
  }
  for (let n = 7; n > 1; n--) {
    await page.locator('#lfBack').click()
    await expect(page.locator(`#lfs-${n - 1}`)).toHaveAttribute('aria-current', 'step')
    await expect.poll(() => stepInView(page), `back to step ${n - 1}`).toBe(true)
  }
  await expectNoSidewaysScroll(page)
})

test('the menu shows Closed deals while a closed deal is added or edited', async ({ page, request }) => {
  const { deals } = (await (await request.get('/api/bootstrap')).json()) as { deals: { id: number }[] }
  for (const path of ['/deals/new', `/deals/${deals[0]!.id}/edit`]) {
    await page.goto(path)
    await expect(page.locator('header [aria-current="page"]'), path).toHaveText('Closed deals')
  }
})

test('Details step: sizes, then rooms, then condition, year and furnishing', async ({ page }) => {
  await page.goto('/listings/new')
  await page.locator('.lftile', { hasText: 'House and lot' }).first().click()
  await page.locator('#lfs-3').click()
  await expect(page.locator('.lfctrs')).toBeVisible()
  const order = await page.locator('.lfcard').evaluate((card) =>
    [...card.querySelectorAll('#lfLotArea, .lfctrs, #lfCond, #lfYear, #lfFurn')].map((e) => e.id || 'rooms'))
  expect(order).toEqual(['lfLotArea', 'rooms', 'lfCond', 'lfYear', 'lfFurn'])
})

test('Settings on a phone: commas between the details, none before the first or after the last', async ({ page }) => {
  await page.setViewportSize(phone)
  await page.goto('/settings')
  const row = page.locator('.settable tbody tr').first()
  await expect(row).toBeVisible()
  const marks = await row.locator('td').evaluateAll((els) =>
    els.filter((e) => getComputedStyle(e).display !== 'none' && /s-(kind|brgy|form|n)\b/.test(e.className))
      .map((e) => [getComputedStyle(e, '::before').content, getComputedStyle(e, '::after').content]))
  expect(marks.length).toBeGreaterThan(1)
  expect(marks.every(([before]) => before === 'none')).toBe(true)
  expect(marks.at(-1)![1]).toBe('none')
  expect(marks[0]![1]).toBe('","')
})

test('listing panel on a phone: facts in two columns', async ({ page }) => {
  await page.setViewportSize(phone)
  await page.goto('/listings')
  await page.locator('#lGrid .lcard').first().click()
  await expect(page.locator('.lpkv').first()).toBeVisible()
  expect(await page.locator('.lpkv').first().evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length)).toBe(2)
})

test('Settings: focus stays on the row after Hide and Show (@write)', async ({ page }) => {
  await page.goto('/settings?tab=types')
  const more = page.getByRole('button', { name: 'More actions for Beach lot' })
  await more.scrollIntoViewIfNeeded()
  for (const [item, said] of [['Hide from the add form', 'hidden from'], ['Show in the add form', 'shown in']] as const) {
    await more.click()
    await page.getByRole('menuitem', { name: item }).click()
    await expect(page.locator('#toast')).toHaveText(`Beach lot ${said} the add form`)
    await expect(more).toBeFocused()
  }
})
