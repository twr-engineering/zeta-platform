/**
 * pnpm comps psgc:import --dir <folder> (v2 PRD part 01 §12, DATA-017). Loads every PSGC city,
 * municipality and barangay from a download of the PSGC API (regions.json, provinces.json,
 * cities-municipalities.json, barangays.json; https://psgc.gitlab.io/api). Safe to repeat:
 * upserts by PSGC code, keeps the Settings switches, retires what the file no longer has.
 * `--sample` loads the small committed sample instead and retires nothing.
 */
import config from '@payload-config'
import { getPayload } from 'payload'

import { SAMPLE_DIR, importPsgc, readPsgcDir } from '../src/lib/psgc'

const args = process.argv.slice(2)
const at = args.indexOf('--dir')
const sample = args.includes('--sample')
const dir = sample ? SAMPLE_DIR : at >= 0 ? args[at + 1] : undefined
if (!dir) {
  console.error('psgc:import needs --dir <folder with the four PSGC JSON files>, or --sample.')
  process.exit(1)
}

const payload = await getPayload({ config })
const out = await importPsgc(payload, readPsgcDir(dir), { retireMissing: !sample })
console.log(`psgc:import: ${out.cities} cities and municipalities, ${out.barangays} barangays; retired ${out.retired.cities} cities, ${out.retired.barangays} barangays.`)
process.exit(0)
