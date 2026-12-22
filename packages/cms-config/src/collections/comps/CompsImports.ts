import type { CollectionConfig } from 'payload'

import { isAdmin, isCompsStaff } from '../../access'

/**
 * Zeta Comps: what the Respacio import last brought in, one row per CRM reference. `source` is the
 * CRM's values and `saved` the listing's values at that moment, so the next run can tell a change
 * in the CRM from an edit by the team (apps/comps `lib/respacio/merge.ts`). The row outlives its
 * listing: a listing the team deleted is not brought back.
 */
export const CompsImports: CollectionConfig = {
  slug: 'comps-imports',
  admin: { group: 'Zeta Comps', hidden: true },
  access: { read: isCompsStaff, create: isCompsStaff, update: isCompsStaff, delete: isAdmin },
  fields: [
    { name: 'sourceRef', type: 'text', required: true, unique: true, maxLength: 20 },
    { name: 'listing', type: 'relationship', relationTo: 'comps-listings', index: true },
    { name: 'source', type: 'json', required: true },
    { name: 'saved', type: 'json', required: true },
  ],
}
