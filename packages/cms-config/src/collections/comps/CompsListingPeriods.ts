import type { CollectionConfig } from 'payload'

import { compsTrashOrAdminDelete, isCompsStaff } from '../../access'

/**
 * Zeta Comps: each stretch a listing was on the market (v2 02 §4.1). A plain collection, not a
 * Payload array: arrays are deleted and re-inserted on every parent update, which would fight the
 * one-open-period index and rewrite rows on trash. Shape rules are a deferred trigger.
 */
export const CompsListingPeriods: CollectionConfig = {
  slug: 'comps-listing-periods',
  admin: { group: 'Zeta Comps', hidden: true },
  access: { read: isCompsStaff, create: isCompsStaff, update: isCompsStaff, delete: compsTrashOrAdminDelete },
  fields: [
    { name: 'listing', type: 'relationship', relationTo: 'comps-listings', required: true, index: true },
    { name: 'startedOn', type: 'text', required: true },
    { name: 'endedOn', type: 'text' },
    { name: 'endReason', type: 'select', options: ['sold', 'leased', 'off_market'].map((v) => ({ label: v, value: v })) },
  ],
}
