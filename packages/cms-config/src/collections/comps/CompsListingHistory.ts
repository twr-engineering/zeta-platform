import type { CollectionConfig } from 'payload'

import { isCompsStaff } from '../../access'

/**
 * Zeta Comps: a listing's History (v2 02 §4.2). Append-only: no update or delete through
 * Payload, and a trigger refuses both in SQL except during the nightly purge. `txid` defaults to
 * the writing transaction's id, which the one-line-per-status-change check reads.
 */
export const CompsListingHistory: CollectionConfig = {
  slug: 'comps-listing-history',
  admin: { group: 'Zeta Comps', hidden: true },
  access: { read: isCompsStaff, create: isCompsStaff, update: () => false, delete: () => false },
  defaultSort: 'enteredOn',
  fields: [
    { name: 'listing', type: 'relationship', relationTo: 'comps-listings', required: true, index: true },
    // Defaults to today in Manila in the database.
    { name: 'enteredOn', type: 'text' },
    {
      name: 'kind',
      type: 'select',
      required: true,
      options: ['created', 'status', 'price', 'price_hidden', 'web_location', 'date_listed', 'files', 'deal'].map((v) => ({ label: v, value: v })),
    },
    { name: 'text', type: 'text', required: true, maxLength: 300 },
    { name: 'txid', type: 'number' },
    { name: 'createdBy', type: 'relationship', relationTo: 'users' },
  ],
}
