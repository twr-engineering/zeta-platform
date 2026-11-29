import type { CollectionConfig } from 'payload'

import { isCompsStaff } from '../../access'
import { auditFields, stampAudit } from './audit'
import { versionField } from './version'

/**
 * Zeta Comps: cities and municipalities from the PSGC list (v2 PRD part 02 §3 `cities`).
 * Loaded by `pnpm comps psgc:import` (raw SQL upserts by PSGC code, so imported rows have no
 * audit user). The two Settings switches live here: `inForms` (the city's places show in the
 * forms) and `usedForComps` (its closed deals count). DB checks in the comps v2 migration:
 * comps implies in forms; at least one comps city is held by the API.
 */
export const CompsCities: CollectionConfig = {
  slug: 'comps-cities',
  labels: { singular: 'City', plural: 'Cities' },
  admin: { group: 'Zeta Comps', useAsTitle: 'name', defaultColumns: ['name', 'province', 'region', 'inForms', 'usedForComps'] },
  access: { read: isCompsStaff, create: isCompsStaff, update: isCompsStaff, delete: isCompsStaff },
  defaultSort: 'sortOrder',
  hooks: { beforeChange: [stampAudit] },
  fields: [
    { name: 'psgcCode', type: 'text', required: true, unique: true, maxLength: 10 },
    { name: 'name', type: 'text', required: true, index: true },
    // Kept as text (provinces and regions are not rows). Province tells apart same-named towns.
    { name: 'province', type: 'text' },
    { name: 'region', type: 'text', required: true },
    { name: 'inForms', type: 'checkbox', required: true, defaultValue: false },
    { name: 'usedForComps', type: 'checkbox', required: true, defaultValue: false },
    // The PSGC file no longer has it, but a place still uses it (DATA-017: never deleted).
    { name: 'retired', type: 'checkbox', required: true, defaultValue: false },
    { name: 'sortOrder', type: 'number', required: true, index: true },
    versionField,
    ...auditFields(),
  ],
}
