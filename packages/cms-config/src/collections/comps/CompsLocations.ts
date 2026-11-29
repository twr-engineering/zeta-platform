import type { CollectionConfig } from 'payload'

import { isCompsStaff } from '../../access'
import { auditFields, stampAudit } from './audit'
import { versionField } from './version'

/**
 * Zeta Comps: Settings "Subdivisions and areas" (app PRD §13.2 `locations`, §7.5).
 * Names are unique ignoring case, and lat/lng must sit inside the Philippines (v2 PRD K1): both
 * are also enforced by database checks in the comps migrations. v2 adds the city (required) and
 * the barangay (Subdivisions; a DB check keeps it empty for an Area, and a trigger keeps it in the
 * place's city). App-level rules (at least one shown,
 * delete refused while used, exact UI messages) live in apps/comps.
 */
export const CompsLocations: CollectionConfig = {
  slug: 'comps-locations',
  labels: { singular: 'Subdivision or area', plural: 'Subdivisions and areas' },
  admin: { group: 'Zeta Comps', useAsTitle: 'name', defaultColumns: ['name', 'kind', 'hidden', 'sortOrder'] },
  access: { read: isCompsStaff, create: isCompsStaff, update: isCompsStaff, delete: isCompsStaff },
  defaultSort: 'sortOrder',
  hooks: { beforeChange: [stampAudit] },
  fields: [
    { name: 'name', type: 'text', required: true, maxLength: 60 },
    {
      name: 'kind',
      type: 'select',
      required: true,
      defaultValue: 'Subdivision',
      // 'Zone' is shown as "Area" everywhere in the UI (app PRD glossary).
      options: [
        { label: 'Subdivision', value: 'Subdivision' },
        { label: 'Area', value: 'Zone' },
      ],
    },
    { name: 'city', type: 'relationship', relationTo: 'comps-cities', required: true, index: true },
    { name: 'barangay', type: 'relationship', relationTo: 'comps-barangays', index: true },
    { name: 'lat', type: 'number', required: true, min: 4.4, max: 21.3 },
    { name: 'lng', type: 'number', required: true, min: 116.0, max: 127.0 },
    { name: 'hidden', type: 'checkbox', required: true, defaultValue: false },
    { name: 'sortOrder', type: 'number', required: true, index: true },
    versionField,
    ...auditFields(),
  ],
}
