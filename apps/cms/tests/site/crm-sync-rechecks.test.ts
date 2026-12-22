import type { Payload } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import { syncRespacioStep } from '@zeta/cms-config/respacio/sync'

/**
 * How many unchanged listings one sync run rechecks. The sync runs twice a day, so a run must
 * reach most of the list, and must still finish its cycle when the CRM is slow (the next run,
 * 12 hours later, would otherwise only continue it). No database: Payload and the CRM are stand-ins.
 */
const HOUR = 60 * 60 * 1000
const item = (n: number) => ({ id: String(n), reference_no: `T${n}`, property_for_id: '1', modified_datetime: '2026-12-01 00:00:00' })

function setup(count: number, ageHours: number, onView: () => void = () => {}) {
  const items = Array.from({ length: count }, (_, i) => item(i + 1))
  const viewFetchedAt = new Date(Date.now() - ageHours * HOUR).toISOString()
  const docs = items.map((i) => ({ id: Number(i.id), crmId: i.id, syncStatus: 'active', missedSyncs: 0, crmPayload: { list: i, view: { property_details: [{}] }, viewFetchedAt } }))
  const payload = {
    findGlobal: async () => ({}),
    updateGlobal: async () => ({}),
    find: async (q: { where?: unknown }) => ({ docs: q.where ? [] : docs }),
    update: async () => ({}),
  } as unknown as Payload
  const client = {
    mode: 'fixtures',
    listProperties: async (p: Record<string, string>) => ({
      data: { properties: p.property_for === '1' ? items.slice(Number(p.property_offset), Number(p.property_offset) + Number(p.property_per_page)) : [] },
    }),
    // No details in the answer: the recheck is counted, and nothing has to be mapped.
    viewProperty: vi.fn(async () => {
      onView()
      return { data: { property_details: [] } }
    }),
    locationTree: async () => ({ data: [] }),
  }
  return { payload, client }
}
const step = (s: ReturnType<typeof setup>, budgetMs: number) =>
  syncRespacioStep(s.payload, { client: s.client as never, budgetMs })

describe('CRM sync rechecks', () => {
  it('rechecks up to 300 unchanged listings in one run', async () => {
    const s = setup(520, 23)
    expect((await step(s, 200_000)).done).toBe(true)
    expect(s.client.viewProperty).toHaveBeenCalledTimes(300)
  })

  it('leaves listings checked in the run before alone, and renews them in the one after', async () => {
    const recent = setup(60, 12)
    await step(recent, 200_000)
    expect(recent.client.viewProperty).not.toHaveBeenCalled()
    const due = setup(60, 23.9)
    await step(due, 200_000)
    expect(due.client.viewProperty).toHaveBeenCalledTimes(60)
  })

  it('stops rechecking at half the time budget and still finishes the cycle', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const s = setup(520, 23, () => vi.setSystemTime(Date.now() + 2500))
      expect((await step(s, 200_000)).done).toBe(true)
      expect(s.client.viewProperty).toHaveBeenCalledTimes(40)
    } finally {
      vi.useRealTimers()
    }
  })
})
