import { expect, test, type Page } from './fixtures'

import { expectNoSidewaysScroll } from './helpers'
import { ADMIN_STATE } from './users'

// Settings (v2 PRD part 06f, SET-001..017) on the Appendix D sample set (global setup reseeds).
// Read-only checks run in every project; the writes (@write) run once, in the writes project after the read-only ones, in order, and
// put everything back.
test.use({ storageState: ADMIN_STATE })

const tabs = (page: Page) => page.getByRole('tablist', { name: 'Settings sections' })
const row = (page: Page, name: string) => page.locator('tbody tr', { has: page.locator('.s-name strong', { hasText: new RegExp(`^${name}$`) }) })
const toast = (page: Page) => page.locator('#toast')

test('tabs: counts, one Tab stop, arrow keys, and the tab in the URL (SET-001)', async ({ page }) => {
  await page.goto('/settings')
  const places = page.getByRole('tab', { name: /Subdivisions and areas/ })
  const types = page.getByRole('tab', { name: /Property types/ })
  await expect(page.locator('tbody tr').first()).toBeVisible()
  const rows = await page.locator('tbody tr').count()
  await expect(places.locator('.cnt')).toHaveText(String(rows))
  await expect(places).toHaveAttribute('tabindex', '0')
  await expect(types).toHaveAttribute('tabindex', '-1')
  await places.focus()
  await page.keyboard.press('ArrowRight')
  await expect(types).toBeFocused()
  await expect(types).toHaveAttribute('aria-selected', 'true')
  await expect(page).toHaveURL(/\/settings\?tab=types$/)
  await page.keyboard.press('ArrowRight')
  const cities = page.getByRole('tab', { name: /Cities/ })
  await expect(cities).toBeFocused()
  await expect(page).toHaveURL(/\/settings\?tab=cities$/)
  await expect(cities.locator('.cnt')).toHaveText('3') // cities in forms
  await page.keyboard.press('ArrowRight') // wraps to the first tab
  await expect(places).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Tab')
  await expect(tabs(page).locator(':focus')).toHaveCount(0) // focus left the tab row
  await page.goto('/settings?tab=types')
  await expect(page.getByRole('tab', { name: /Property types/ })).toHaveAttribute('aria-selected', 'true')
})

test('types table: categories in order, and rows open the edit dialog by click or Enter (SET-002)', async ({ page }) => {
  await page.goto('/settings?tab=types')
  await expect(page.locator('tbody tr').first()).toBeVisible()
  const cats = await page.locator('tbody .s-kind').allTextContents()
  const order = ['Residential', 'Commercial', 'Industrial', 'Agricultural']
  expect(cats.map((c) => order.indexOf(c))).toEqual([...cats.map((c) => order.indexOf(c))].sort((a, b) => a - b))
  await row(page, 'Warehouse').click()
  await expect(page.getByRole('dialog', { name: 'Edit Warehouse' })).toBeVisible()
  await expect(page.locator('#ntName')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await row(page, 'Townhouse').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'Edit Townhouse' })).toBeVisible()
  await expect(page.getByRole('dialog').locator('.hint').first()).toHaveText(
    'Renaming also updates its 1 closed deal. How it is priced is locked while deals use it.',
  )
})

test('delete is disabled while deals use a place, with the reason (SET-005)', async ({ page, request, baseURL }) => {
  await page.goto('/settings')
  const kebab = page.getByRole('button', { name: 'More actions for Centrio' })
  await kebab.click()
  const menu = page.getByRole('menu', { name: 'Row actions' })
  await expect(menu.getByRole('menuitem').first()).toBeFocused()
  const del = menu.getByRole('menuitem', { name: /Delete/ })
  await expect(del).toHaveAttribute('aria-disabled', 'true')
  await expect(del).toContainText('Used by 11 closed deals or listings. Hide it instead.')
  await del.click({ force: true })
  await expect(menu).toBeVisible() // the disabled item leaves the menu open
  await menu.getByRole('menuitem', { name: 'Edit' }).focus()
  await page.keyboard.press('ArrowUp') // wraps from the first item to the last
  await expect(del).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(menu.getByRole('menuitem', { name: 'Edit' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(kebab).toBeFocused()
  await expect(kebab).toHaveAttribute('aria-expanded', 'false')

  const boot = await (await request.get('/api/bootstrap')).json()
  const centrio = boot.locations.find((l: { name: string }) => l.name === 'Centrio')
  const res = await request.delete(`/api/places/${centrio.id}`, { headers: { origin: baseURL! } })
  expect(res.status()).toBe(409)
  expect((await res.json()).error).toEqual({ code: 'conflict', message: 'Used by 11 closed deals or listings. Hide it instead.' })
})

test('a type in use has its pricing form locked; categories are exactly the four (SET-007, SET-008)', async ({ page, request, baseURL }) => {
  await page.goto('/settings?tab=types')
  await row(page, 'Condo unit').click()
  const dlg = page.getByRole('dialog', { name: 'Edit Condo unit' })
  const forms = dlg.locator('input[name=ntForm]')
  await expect(forms).toHaveCount(3)
  for (const f of await forms.all()) await expect(f).toBeDisabled()
  await expect(dlg.locator('input[name=ntCat]')).toHaveCount(4)
  expect(await dlg.locator('.tags .tag').allTextContents()).toEqual([' Residential', ' Commercial', ' Industrial', ' Agricultural'])
  // C27: switching to Agricultural keeps the locked condo card visible and checked.
  await dlg.getByLabel('Agricultural').check()
  await expect(dlg.locator('input[name=ntForm][value=condo]')).toBeChecked()

  const boot = await (await request.get('/api/bootstrap')).json()
  const condo = boot.types.find((t: { name: string }) => t.name === 'Condo unit')
  const patch = await request.patch(`/api/types/${condo.id}`, { headers: { origin: baseURL! }, data: { version: condo.version, changes: { form: 'lot' } } })
  expect(patch.status()).toBe(409)
  expect((await patch.json()).error.message).toBe('How it is priced is locked while deals use it.')
  const bad = await request.post('/api/types', { headers: { origin: baseURL! }, data: { name: 'Mixed', category: 'Mixed use', form: 'lot' } })
  expect(bad.status()).toBe(422)
  expect((await bad.json()).error.field).toBe('category')
})

test('the type dialog cards follow the category; Agricultural has no unit card', async ({ page }) => {
  await page.goto('/settings?tab=types')
  await page.getByRole('button', { name: '+ Add property type' }).click()
  const dlg = page.getByRole('dialog', { name: 'Add a property type' })
  await dlg.getByLabel(/A condo unit/).check()
  await dlg.getByLabel('Industrial').check()
  await expect(dlg.locator('.choice').nth(1)).toContainText('A building')
  await expect(dlg.locator('.choice').nth(1)).toContainText('For example: Warehouse, factory. Priced per sqm of floor area.')
  await dlg.getByLabel('Agricultural').check()
  await expect(dlg.locator('.choice')).toHaveCount(2)
  await expect(dlg.locator('input[name=ntForm][value=lot]')).toBeChecked()
})

test('duplicate names are refused ignoring case, naming the saved entry (SET-006)', async ({ page }) => {
  await page.goto('/settings')
  await page.getByRole('button', { name: '+ Add subdivision or area' }).click()
  const dlg = page.getByRole('dialog', { name: 'Add a subdivision or area' })
  await expect(page.locator('#nlName')).toBeFocused()
  await page.locator('#nlName').fill('xavier estates')
  await page.locator('#nlPin').fill('8.47, 124.65')
  await dlg.getByRole('button', { name: 'Add subdivision or area' }).click()
  await expect(dlg.getByRole('alert')).toHaveText('Xavier Estates is already on the list.')
  await page.locator('#nlName').fill('Somewhere New')
  await expect(dlg.getByRole('alert')).toBeHidden() // typing clears the error
  await page.locator('#nlPin').fill('124.6, 8.4')
  await dlg.getByRole('button', { name: 'Add subdivision or area' }).click()
  await expect(dlg.getByRole('alert')).toHaveText('Enter a map center inside the Philippines, for example 8.47000, 124.65000.')
  // SET-007: a Subdivision needs its barangay; an Area shows "Picked on each listing".
  await page.locator('#nlPin').fill('8.47, 124.65')
  await expect(page.locator('#nlCity')).toHaveValue(/\d+/)
  await expect(page.locator('#nlCity option:checked')).toHaveText('Cagayan de Oro City')
  await dlg.getByRole('button', { name: 'Add subdivision or area' }).click()
  await expect(dlg.getByRole('alert')).toHaveText('Choose the barangay the subdivision is in. If it spans two, pick the main one.')
  await page.locator('#nlBrgy').selectOption({ label: 'Balulang' })
  await page.locator('#nlPhases').fill('x'.repeat(31))
  await dlg.getByRole('button', { name: 'Add subdivision or area' }).click()
  await expect(dlg.getByRole('alert')).toHaveText('Keep each phase or tower name under 30 characters.')
  await page.getByLabel(/Area outside subdivisions/).check()
  await expect(page.locator('#nlBrgy')).toBeDisabled()
  await expect(page.locator('#nlBrgy option:checked')).toHaveText('Picked on each listing')
  // Changing the city lists that city's barangays.
  await page.getByLabel(/Subdivision or project/).check()
  await page.locator('#nlCity').selectOption({ label: 'Cebu City' })
  await expect(page.locator('#nlBrgy option:checked')).toHaveText('Choose a barangay')
  await expect(page.locator('#nlBrgy option', { hasText: 'Lahug (Pob.)' })).toHaveCount(1)
  await dlg.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('loading shows skeletons; a failed load shows the banner and Try again repeats it (§5.3)', async ({ page }) => {
  let fail = true
  await page.route('**/api/bootstrap', async (route) => {
    if (fail) return route.fulfill({ status: 500, body: '{}' })
    await new Promise((r) => setTimeout(r, 400))
    return route.continue()
  })
  await page.goto('/settings')
  await expect(page.locator('.loaderr')).toHaveText(/The closed deals could not be loaded\. Check your connection and try again\./)
  await expect(page.locator('h1')).toHaveText('Settings')
  fail = false
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('.skel').first()).toBeVisible()
  await expect(page.locator('tbody tr').first()).toBeVisible()
  // The same banner on every screen.
  fail = true
  await page.goto('/market-rates')
  await expect(page.locator('.loaderr')).toContainText('The closed deals could not be loaded.')
})

test('phone layout: stacked rows with the deal word, no sideways scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/settings')
  await expect(row(page, 'Centrio').locator('.s-n').first()).toHaveText('11 deals')
  await expect(row(page, 'Centrio').locator('.s-n').nth(1)).toHaveText('0 listings')
  await expect(row(page, 'Xavier Estates').locator('.s-brgy')).toHaveText('Balulang · 5 phases')
  await expect(page.locator('thead')).toBeHidden()
  await expectNoSidewaysScroll(page)
  await page.goto('/settings?tab=types')
  await expect(row(page, 'Office unit').locator('.s-n')).toHaveText('1 deal')
  await expectNoSidewaysScroll(page)
  await page.goto('/settings?tab=cities')
  await expect(row(page, 'Cagayan de Oro City').locator('.s-n').first()).toHaveText('80 barangays')
  await expectNoSidewaysScroll(page)
})

test('the type dialog icon follows the category and form until picked (SET-011)', async ({ page }) => {
  await page.goto('/settings?tab=types')
  await page.getByRole('button', { name: '+ Add property type' }).click()
  const dlg = page.getByRole('dialog', { name: 'Add a property type' })
  await expect(dlg.getByRole('radio', { name: 'Lot', exact: true })).toBeChecked()
  await dlg.getByLabel('Commercial').check()
  await dlg.getByLabel(/A building/).check()
  await expect(dlg.getByRole('radio', { name: 'Office building' })).toBeChecked()
  await dlg.locator('.icongrid label[title="Store"]').click()
  await dlg.getByLabel(/A unit/).check()
  await expect(dlg.getByRole('radio', { name: 'Store' })).toBeChecked() // picked by hand: stays
  await expect(dlg.locator('.icongrid input')).toHaveCount(16)
})

test('cities tab: PSGC head, the in-forms cities with counts and switches (part 06f §7)', async ({ page }) => {
  await page.goto('/settings?tab=cities')
  await expect(page.getByText('Cities and barangays come from the official PSGC list of the Philippine Statistics Authority.')).toBeVisible()
  const cdo = row(page, 'Cagayan de Oro City')
  await expect(cdo.locator('.s-kind')).toHaveText('Northern Mindanao')
  await expect(cdo.getByRole('button', { name: 'Show Cagayan de Oro City in forms' })).toHaveAttribute('aria-pressed', 'true')
  await expect(cdo.getByRole('button', { name: 'Use Cagayan de Oro City for comps' })).toHaveText('On')
  await expect(row(page, 'Cebu City').getByRole('button', { name: 'Use Cebu City for comps' })).toHaveText('Off')
  // SET-012: the last comps city cannot go off (checked before any request).
  await cdo.getByRole('button', { name: 'Use Cagayan de Oro City for comps' }).click()
  await expect(page.locator('.err:not([hidden])')).toHaveText('At least one city has to stay on for comps.')
})

test.describe('writes', { tag: '@write' }, () => {
  test.describe.configure({ mode: 'serial' })

  test('rename changes one row: every deal shows the new name (SET-001)', async ({ page }) => {
    await page.goto('/settings')
    await row(page, 'Xavier Estates').click()
    const dlg = page.getByRole('dialog', { name: 'Edit Xavier Estates' })
    await expect(dlg.locator('.hint').first()).toHaveText('Renaming also updates its 28 closed deals.')
    await page.locator('#nlName').fill('Xavier Estates Ph 1')
    await dlg.getByRole('button', { name: 'Save changes' }).click()
    await expect(toast(page)).toHaveText('Xavier Estates renamed to Xavier Estates Ph 1')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(row(page, 'Xavier Estates Ph 1').locator('.s-n').first()).toHaveText(/^28( deals)?$/)
    // Back again, so the other suites see the sample names.
    await row(page, 'Xavier Estates Ph 1').click()
    await page.locator('#nlName').fill('Xavier Estates')
    await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click()
    await expect(toast(page)).toHaveText('Xavier Estates Ph 1 renamed to Xavier Estates')
  })

  test('hide and show from the row menu (SET-004)', async ({ page }) => {
    await page.goto('/settings?tab=types')
    await page.getByRole('button', { name: 'More actions for Beach lot' }).click()
    await page.getByRole('menuitem', { name: 'Hide from the add form' }).click()
    await expect(toast(page)).toHaveText('Beach lot hidden from the add form')
    await expect(row(page, 'Beach lot').locator('.pill')).toHaveText('Hidden')
    await expect(row(page, 'Beach lot')).toHaveClass(/low/)
    await expect(row(page, 'Beach lot').locator('.s-n').first()).toHaveText(/^2( deals)?$/) // its deals still count
    await page.getByRole('button', { name: 'More actions for Beach lot' }).click()
    await page.getByRole('menuitem', { name: 'Show in the add form' }).click()
    await expect(toast(page)).toHaveText('Beach lot shown in the add form')
    await expect(row(page, 'Beach lot').locator('.pill')).toHaveText('Shown')
  })

  test('add, rename and delete an unused place, with the confirm dialog', async ({ page }) => {
    await page.goto('/settings')
    await page.getByRole('button', { name: '+ Add subdivision or area' }).click()
    await page.locator('#nlName').fill('  E2E   Test Place ')
    await page.getByLabel(/Area outside subdivisions/).check()
    await page.locator('#nlPin').fill('8.4712312, 124.6512312')
    await page.getByRole('dialog').getByRole('button', { name: 'Add subdivision or area' }).click()
    await expect(toast(page)).toHaveText('E2E Test Place added')
    const r = row(page, 'E2E Test Place')
    await expect(r.locator('.s-kind')).toHaveText('Area')
    await expect(r.locator('.s-city')).toHaveText('Cagayan de Oro City')
    await expect(r.locator('.s-brgy')).toHaveText('Picked on each listing')
    await r.click()
    await expect(page.locator('#nlPin')).toHaveValue('8.47123, 124.65123')
    await expect(page.getByRole('dialog').locator('.hint').first()).toHaveText('No closed deals use it yet.')
    await page.locator('#nlName').fill('E2E Renamed Place')
    await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click()
    await expect(toast(page)).toHaveText('E2E Test Place renamed to E2E Renamed Place')
    await page.getByRole('button', { name: 'More actions for E2E Renamed Place' }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    const confirm = page.getByRole('dialog', { name: 'Delete E2E Renamed Place?' })
    await expect(confirm).toContainText('It will be removed from the list for everyone. No closed deals use it. This cannot be undone.')
    await confirm.getByRole('button', { name: 'Delete' }).click()
    await expect(toast(page)).toHaveText('E2E Renamed Place deleted')
    await expect(row(page, 'E2E Renamed Place')).toHaveCount(0)
  })

  test('phases: rename one, remove one, add more, in the place dialog (SET-009, part 06f §5.1)', async ({ page }) => {
    await page.goto('/settings')
    await row(page, 'Pueblo de Oro').click()
    const dlg = page.getByRole('dialog', { name: 'Edit Pueblo de Oro' })
    await dlg.getByRole('textbox', { name: 'Phase or tower name, Phase 1' }).fill('Phase 1A')
    await dlg.getByRole('button', { name: 'Remove Phase 3' }).click()
    await expect(dlg.getByRole('button', { name: 'Remove Phase 3' })).toHaveCount(0)
    await page.locator('#nlPhases').fill('Phase 4\nphase 4')
    await dlg.getByRole('button', { name: 'Save changes' }).click()
    await expect(toast(page)).toHaveText('Pueblo de Oro updated')
    await row(page, 'Pueblo de Oro').click()
    const again = page.getByRole('dialog', { name: 'Edit Pueblo de Oro' })
    await expect(again.locator('.phrow input')).toHaveCount(3)
    expect(await again.locator('.phrow input').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toEqual(['Phase 1A', 'Phase 2', 'Phase 4'])
    // Put it back: rename, remove Phase 4, re-add Phase 3.
    await again.getByRole('textbox', { name: 'Phase or tower name, Phase 1A' }).fill('Phase 1')
    await again.getByRole('button', { name: 'Remove Phase 4' }).click()
    await page.locator('#nlPhases').fill('Phase 3')
    await again.getByRole('button', { name: 'Save changes' }).click()
    await expect(toast(page)).toHaveText('Pueblo de Oro updated')
  })

  test('add a city from the PSGC list, then hide it again (SET-017)', async ({ page }) => {
    await page.goto('/settings?tab=cities')
    await page.locator('#citySearch').fill('Gingoog')
    await page.getByRole('option', { name: /^Gingoog City/ }).click()
    await expect(toast(page)).toHaveText('Gingoog City shown in forms')
    const r = row(page, 'Gingoog City')
    await expect(r.getByRole('button', { name: 'Show Gingoog City in forms' })).toHaveText('Shown')
    await expect(r.getByRole('button', { name: 'Use Gingoog City for comps' })).toHaveText('Off')
    await expect(page.getByRole('tab', { name: /Cities/ }).locator('.cnt')).toHaveText('4')
    await r.getByRole('button', { name: 'Use Gingoog City for comps' }).click()
    await expect(toast(page)).toHaveText('Gingoog City is now used for comps')
    // The screen reloads Settings after each change and ignores clicks until it is back.
    await expect(r.getByRole('button', { name: 'Use Gingoog City for comps' })).toHaveText('On')
    await r.getByRole('button', { name: 'Show Gingoog City in forms' }).click()
    await expect(toast(page)).toHaveText('Gingoog City hidden from forms')
    await expect(row(page, 'Gingoog City')).toHaveCount(0)
  })

  test('a save that fails shows the generic message in the dialog, which stays open', async ({ page }) => {
    await page.goto('/settings?tab=types')
    await page.route('**/api/types/*', (route) => route.fulfill({ status: 500, body: '{"error":{"code":"server"}}' }))
    await row(page, 'Warehouse').click()
    await page.locator('#ntName').fill('Warehouse big')
    await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByRole('dialog').getByRole('alert')).toHaveText('Settings could not be saved. Try again.')
    await expect(page.getByRole('dialog', { name: 'Edit Warehouse' })).toBeVisible()
  })
})
