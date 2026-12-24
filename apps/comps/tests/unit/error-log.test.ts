import { afterEach, beforeEach, expect, test, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/payload', () => ({ payload: async () => ({ login: fail, find: async () => ({ docs: [] }) }) }))
vi.mock('@/lib/session', () => ({ getSessionUser: async () => ({ raw: {} }) }))
vi.mock('@/lib/purge', () => ({ runPurge: fail, cronAuthorized: () => true }))

/** A made-up database error. */
async function fail(): Promise<never> {
  throw Object.assign(new Error('Failed query: insert ...\nparams: Test Person,0900 000 0000'), { cause: { code: '23514', detail: 'Test Person' } })
}

let logged: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
})
afterEach(() => {
  vi.restoreAllMocks()
})

function expectNameAndCodeOnly() {
  expect(logged).toHaveBeenCalledTimes(1)
  const text = JSON.stringify(logged.mock.calls[0])
  expect(text).toContain('Error 23514')
  expect(text).not.toMatch(/Test Person|0900|params|Failed query/)
}

test('a failed signed-in route logs the error name and code only', async () => {
  const { route } = await import('@/lib/route')
  const res = await route(fail)(new Request('http://localhost/api/x'), { params: Promise.resolve({}) })
  expect(res.status).toBe(500)
  expectNameAndCodeOnly()
})

test('a failed nightly purge logs the error name and code only', async () => {
  const { GET } = await import('@/app/api/cron/purge/route')
  const res = await GET(new Request('http://localhost/api/cron/purge'))
  expect(res.status).toBe(500)
  expectNameAndCodeOnly()
})

test('a failed login logs the error name and code only', async () => {
  const { POST } = await import('@/app/api/auth/login/route')
  const res = await POST(
    new Request('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { origin: 'http://localhost', host: 'localhost', 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'e2e@example.test', password: 'unit-test-password' }),
    }),
  )
  expect(res.status).toBe(500)
  expectNameAndCodeOnly()
})
