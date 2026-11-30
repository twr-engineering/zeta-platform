import type { CollectionConfig } from 'payload'

import { compsTrashOrAdminDelete, isCompsStaff } from '../../access'
import { auditFields, stampAudit } from './audit'

/**
 * Zeta Comps: listing photos (v2 02 §4.3). Not a Payload upload collection: files go straight to
 * private storage with signed links (L5). Position 0 is the cover; at most 20 live photos.
 */
export const CompsListingPhotos: CollectionConfig = {
  slug: 'comps-listing-photos',
  admin: { group: 'Zeta Comps', hidden: true },
  access: { read: isCompsStaff, create: isCompsStaff, update: isCompsStaff, delete: compsTrashOrAdminDelete },
  trash: true,
  hooks: { beforeChange: [stampAudit] },
  fields: [
    { name: 'listing', type: 'relationship', relationTo: 'comps-listings', required: true, index: true },
    { name: 'position', type: 'number', required: true, min: 0, max: 19 },
    { name: 'storageKey', type: 'text', required: true, unique: true },
    // Keys of the 400, 1200 and 2000 px sizes.
    { name: 'variants', type: 'json' },
    { name: 'width', type: 'number', required: true },
    { name: 'height', type: 'number', required: true },
    { name: 'bytes', type: 'number', required: true, min: 1, max: 15_000_000 },
    {
      name: 'contentType',
      type: 'select',
      required: true,
      options: ['image/jpeg', 'image/png', 'image/webp', 'image/heic'].map((v) => ({ label: v, value: v })),
    },
    { name: 'originalName', type: 'text', required: true, maxLength: 255 },
    ...auditFields(true),
  ],
}
