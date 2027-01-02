import config from '@payload-config'
import { GRAPHQL_POST } from '@payloadcms/next/routes'
import { getPayload, handleEndpoints, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

/**
 * Website listings through the data addresses (issue #123): staff only, in REST and in GraphQL.
 * These send real requests through Payload's own handlers, so a list, a single record, a count and
 * a filter are each checked the way a visitor would ask for them. Made-up data only.
 */
const run = `t${Date.now().toString(36)}`
const title = `Access test ${run}`
const email = (who: string) => `${run}-${who}@example.test`
const password = `pw-${run}-long-enough`

type Who = 'anon' | 'comps' | 'editor' | 'admin'
const tokens: Partial<Record<Who, string>> = {}
const userIds: number[] = []
let payload: Payload
let listingId: number

const headers = (who: Who): Record<string, string> => (tokens[who] ? { Authorization: `JWT ${tokens[who]}` } : {})

async function rest(who: Who, path: string) {
  const res = await handleEndpoints({ config, request: new Request(`http://localhost:3000/api/listings${path}`, { headers: headers(who) }) })
  return { status: res.status, text: await res.text() }
}

const graphqlPost = GRAPHQL_POST(config)
async function graphql(who: Who, query: string) {
  const res = await graphqlPost(
    new Request('http://localhost:3000/api/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers(who) }, body: JSON.stringify({ query }) }),
  )
  return res.text()
}

const where = `where[propertyTitle][equals]=${encodeURIComponent(title)}`
const REST: [string, () => string][] = [
  ['the list', () => '?limit=1'],
  ['a single record', () => `/${listingId}`],
  ['a count', () => '/count'],
  ['a filtered request', () => `?${where}`],
  ['a sorted request', () => '?sort=-price&limit=1'],
]
const GRAPHQL: [string, () => string, string][] = [
  ['the list', () => `{ Listings(where: { propertyTitle: { equals: "${title}" } }) { totalDocs docs { id propertyTitle } } }`, 'Listings'],
  ['a single record', () => `{ Listing(id: ${listingId}) { id propertyTitle } }`, 'Listing'],
  ['a count', () => '{ countListings { totalDocs } }', 'countListings'],
]

beforeAll(async () => {
  payload = await getPayload({ config })
  for (const [who, role] of [['comps', 'comps-admin'], ['editor', 'editor'], ['admin', 'admin']] as const) {
    const user = await payload.create({ collection: 'users', data: { email: email(who), password, roles: [role] } })
    userIds.push(user.id)
    tokens[who] = (await payload.login({ collection: 'users', data: { email: email(who), password } })).token
  }
  const listing = await payload.create({ collection: 'listings', data: { crmId: run, referenceNo: run, propertyTitle: title, price: 1_000_000 } })
  listingId = listing.id
})

afterAll(async () => {
  if (listingId) await payload.delete({ collection: 'listings', id: listingId })
  for (const id of userIds) await payload.delete({ collection: 'users', id })
})

describe.each(['anon', 'comps'] as const)('%s gets nothing', (who) => {
  it.each(REST)('REST: %s', async (_name, path) => {
    const res = await rest(who, path())
    expect(res.status).toBe(403)
    expect(res.text).not.toContain(run)
    expect(res.text).not.toContain('totalDocs')
  })

  it.each(GRAPHQL)('GraphQL: %s', async (_name, query, field) => {
    const text = await graphql(who, query())
    const body = JSON.parse(text) as { data?: Record<string, unknown> | null; errors?: { extensions?: { statusCode?: number } }[] }
    expect(body.data?.[field] ?? null).toBeNull()
    // Refused for lack of access, not because the query itself was wrong.
    expect(body.errors?.[0]?.extensions?.statusCode).toBe(403)
  })
})

describe.each(['editor', 'admin'] as const)('%s still sees listings', (who) => {
  it('in REST', async () => {
    const one = await rest(who, `/${listingId}`)
    expect(one.status).toBe(200)
    expect(one.text).toContain(title)
    expect((JSON.parse((await rest(who, `?${where}`)).text) as { totalDocs: number }).totalDocs).toBe(1)
  })

  it('in GraphQL', async () => {
    expect(await graphql(who, GRAPHQL[0][1]())).toContain(title)
  })
})

it('the website itself still reads listings on the server, signed out', async () => {
  const found = await payload.find({ collection: 'listings', where: { propertyTitle: { equals: title } } })
  expect(found.totalDocs).toBe(1)
})
