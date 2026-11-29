/**
 * PSGC cities, municipalities and barangays (v2 PRD part 01 §12 `psgc:import`, part 02 §3).
 *
 * Source: the PSA's Philippine Standard Geographic Code, as published in JSON by the PSGC API
 * mirror (https://psgc.gitlab.io/api: regions, provinces, cities-municipalities, barangays).
 * The import upserts by PSGC code, keeps the Settings switches and sort order of rows already
 * there, and never deletes: a row missing from the file is marked `retired` (DATA-017).
 *
 * Raw SQL through Payload's Postgres pool: 42,000 barangays through the Local API would take
 * minutes. Not `server-only`: the import script, seed scripts and db tests use it.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'

import type { Payload } from 'payload'

export type PsgcRegion = { code: string; name: string }
export type PsgcProvince = { code: string; name: string }
export type PsgcCity = { code: string; name: string; provinceCode: string | false; regionCode: string }
export type PsgcBarangay = { code: string; name: string; cityCode: string | false; municipalityCode: string | false }
export type PsgcData = { regions: PsgcRegion[]; provinces: PsgcProvince[]; cities: PsgcCity[]; barangays: PsgcBarangay[] }

/** "City of Cagayan De Oro" → "Cagayan de Oro City" (the form the PRD and the team use). */
export function cityName(raw: string): string {
  const m = raw.trim().match(/^City of (.+)$/i)
  const base = m ? `${m[1]} City` : raw.trim()
  return base.replace(/ (De La|Dela|Del|De) /g, (s) => s.toLowerCase())
}

/** Loose key for matching a typed barangay name to PSGC ("Canitoan" = "Canito-an", "Lahug" = "Lahug (Pob.)"). */
export const looseName = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9]/g, '')

/** Reads the four JSON files of a PSGC API download from `dir`. */
export function readPsgcDir(dir: string): PsgcData {
  const load = <T,>(f: string): T[] => JSON.parse(readFileSync(path.join(dir, `${f}.json`), 'utf8')) as T[]
  return {
    regions: load<PsgcRegion>('regions'),
    provinces: load<PsgcProvince>('provinces'),
    cities: load<PsgcCity>('cities-municipalities'),
    barangays: load<PsgcBarangay>('barangays'),
  }
}

/** The small committed sample (the four default cities and Gingoog City), for tests and fresh local databases. */
export const SAMPLE_DIR = path.join(process.cwd(), 'scripts/fixtures/psgc-sample')

type Client = { query: (text: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }> }
type Pool = { connect: () => Promise<Client & { release: () => void }> }
const poolOf = (payload: Payload): Pool => (payload.db as unknown as { pool: Pool }).pool

const CHUNK = 5000
const chunks = <T,>(xs: T[]) => Array.from({ length: Math.ceil(xs.length / CHUNK) }, (_, i) => xs.slice(i * CHUNK, (i + 1) * CHUNK))

/**
 * Upserts every city and barangay in `data`. With `retireMissing`, rows not in the file are
 * marked retired (only a full PSA file may do that; the sample must not).
 */
export async function importPsgc(payload: Payload, data: PsgcData, { retireMissing = false } = {}) {
  const pool = await poolOf(payload).connect()
  try {
    return await runImport(pool, data, retireMissing)
  } finally {
    pool.release()
  }
}

async function runImport(pool: Client, data: PsgcData, retireMissing: boolean) {
  const region = new Map(data.regions.map((r) => [r.code, r.name]))
  const province = new Map(data.provinces.map((p) => [p.code, p.name]))
  const { rows: maxRows } = await pool.query(`select coalesce(max("sort_order"), 1000) as m from "cms"."comps_cities"`)
  const base = Math.max(1000, Number(maxRows[0]?.m ?? 1000))
  const cities = data.cities.map((c, i) => ({
    code: c.code,
    name: cityName(c.name),
    province: c.provinceCode ? (province.get(c.provinceCode) ?? null) : null,
    region: region.get(c.regionCode) ?? '',
    sort: base + i + 1,
  }))

  await pool.query('begin')
  try {
    for (const part of chunks(cities)) {
      await pool.query(
        `insert into "cms"."comps_cities" ("psgc_code", "name", "province", "region", "sort_order")
         select * from unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::int[])
         on conflict ("psgc_code") do update set
           "name" = excluded."name", "province" = excluded."province", "region" = excluded."region",
           "retired" = false, "updated_at" = now()
         where (comps_cities."name", comps_cities."province", comps_cities."region", comps_cities."retired")
           is distinct from (excluded."name", excluded."province", excluded."region", false)`,
        [part.map((c) => c.code), part.map((c) => c.name), part.map((c) => c.province), part.map((c) => c.region), part.map((c) => c.sort)],
      )
    }
    const brgys = data.barangays.map((b) => ({ code: b.code, name: b.name.trim(), city: (b.cityCode || b.municipalityCode) as string })).filter((b) => b.city)
    for (const part of chunks(brgys)) {
      await pool.query(
        `insert into "cms"."comps_barangays" ("city_id", "psgc_code", "name")
         select c."id", u.code, u.name
         from unnest($1::text[], $2::text[], $3::text[]) as u(code, name, city)
         join "cms"."comps_cities" c on c."psgc_code" = u.city
         on conflict ("psgc_code") do update set
           "name" = excluded."name", "city_id" = excluded."city_id", "retired" = false, "updated_at" = now()
         where (comps_barangays."name", comps_barangays."city_id", comps_barangays."retired")
           is distinct from (excluded."name", excluded."city_id", false)`,
        [part.map((b) => b.code), part.map((b) => b.name), part.map((b) => b.city)],
      )
    }
    let retired = { cities: 0, barangays: 0 }
    if (retireMissing) {
      const c = await pool.query(
        `update "cms"."comps_cities" set "retired" = true, "updated_at" = now() where not "retired" and "psgc_code" <> all($1::text[])`,
        [cities.map((x) => x.code)],
      )
      const b = await pool.query(
        `update "cms"."comps_barangays" set "retired" = true, "updated_at" = now() where not "retired" and "psgc_code" <> all($1::text[])`,
        [brgys.map((x) => x.code)],
      )
      retired = { cities: c.rowCount ?? 0, barangays: b.rowCount ?? 0 }
    }
    await pool.query('commit')
    return { cities: cities.length, barangays: brgys.length, retired }
  } catch (e) {
    await pool.query('rollback')
    throw e
  }
}
