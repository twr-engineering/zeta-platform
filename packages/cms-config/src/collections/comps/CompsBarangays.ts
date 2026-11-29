import type { CollectionConfig } from 'payload'

import { isCompsStaff } from '../../access'

/**
 * Zeta Comps: barangays from the PSGC list (v2 PRD part 02 §3 `barangays`), about 42,000 rows,
 * written only by `psgc:import`. Unique name per city (ignoring case) is a DB index in the
 * comps v2 migration. Never deleted while used (DATA-017): the import marks `retired`.
 */
export const CompsBarangays: CollectionConfig = {
  slug: 'comps-barangays',
  labels: { singular: 'Barangay', plural: 'Barangays' },
  admin: { group: 'Zeta Comps', useAsTitle: 'name', defaultColumns: ['name', 'city', 'retired'] },
  access: { read: isCompsStaff, create: isCompsStaff, update: isCompsStaff, delete: isCompsStaff },
  fields: [
    { name: 'city', type: 'relationship', relationTo: 'comps-cities', required: true, index: true },
    { name: 'psgcCode', type: 'text', required: true, unique: true, maxLength: 10 },
    { name: 'name', type: 'text', required: true },
    { name: 'retired', type: 'checkbox', required: true, defaultValue: false },
  ],
}
