import type { CollectionConfig } from 'payload'

import { isCompsStaff } from '../../access'
import { auditFields, stampAudit } from './audit'

/**
 * Zeta Comps: phases or towers of a place (v2 PRD part 02 §3 `phases`). A rename changes only
 * `name`; a remove sets `removedAt`, and listings and deals that point to it keep it. Live
 * names are unique per place ignoring case (partial index in the comps v2 migration).
 */
export const CompsPhases: CollectionConfig = {
  slug: 'comps-phases',
  labels: { singular: 'Phase or tower', plural: 'Phases and towers' },
  admin: { group: 'Zeta Comps', useAsTitle: 'name', defaultColumns: ['name', 'place', 'sortOrder', 'removedAt'] },
  access: { read: isCompsStaff, create: isCompsStaff, update: isCompsStaff, delete: isCompsStaff },
  defaultSort: 'sortOrder',
  hooks: { beforeChange: [stampAudit] },
  fields: [
    { name: 'place', type: 'relationship', relationTo: 'comps-locations', required: true, index: true },
    { name: 'name', type: 'text', required: true, maxLength: 30 },
    { name: 'sortOrder', type: 'number', required: true },
    { name: 'removedAt', type: 'date' },
    ...auditFields(),
  ],
}
