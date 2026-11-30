import type { CollectionConfig } from 'payload'

import { compsTrashOrAdminDelete, isCompsStaff } from '../../access'
import { auditFields, stampAudit } from './audit'

/** Zeta Comps: a listing's documents (v2 02 §4.4). Team only; never in the public feed. */
export const CompsListingDocuments: CollectionConfig = {
  slug: 'comps-listing-documents',
  admin: { group: 'Zeta Comps', hidden: true },
  access: { read: isCompsStaff, create: isCompsStaff, update: isCompsStaff, delete: compsTrashOrAdminDelete },
  trash: true,
  hooks: { beforeChange: [stampAudit] },
  fields: [
    { name: 'listing', type: 'relationship', relationTo: 'comps-listings', required: true, index: true },
    {
      name: 'slot',
      type: 'select',
      required: true,
      defaultValue: 'other',
      options: ['agreement', 'title', 'taxdec', 'plan', 'other'].map((v) => ({ label: v, value: v })),
    },
    { name: 'fileName', type: 'text', required: true, maxLength: 255 },
    { name: 'bytes', type: 'number', required: true, min: 1, max: 20_000_000 },
    { name: 'detectedType', type: 'text', required: true },
    { name: 'storageKey', type: 'text', required: true, unique: true },
    // Defaults to today in Manila in the database.
    { name: 'uploadedOn', type: 'text' },
    ...auditFields(true),
  ],
}
