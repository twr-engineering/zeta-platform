import type { CollectionConfig } from 'payload'

import { compsTrashOrAdminDelete, isCompsStaff } from '../../access'

/**
 * Zeta Comps: files uploaded but not yet attached to a listing (listings design §1.3, L5). A
 * pending upload is confirmed after the server reads it back, then claimed by a listing save; the
 * nightly job sweeps the unclaimed ones after 24 hours.
 */
export const CompsUploads: CollectionConfig = {
  slug: 'comps-uploads',
  admin: { group: 'Zeta Comps', hidden: true },
  access: { read: isCompsStaff, create: isCompsStaff, update: isCompsStaff, delete: compsTrashOrAdminDelete },
  fields: [
    { name: 'kind', type: 'select', required: true, options: ['photo', 'document'].map((v) => ({ label: v, value: v })) },
    { name: 'fileName', type: 'text', required: true, maxLength: 255 },
    { name: 'bytes', type: 'number', min: 1, max: 20_000_000 },
    { name: 'contentType', type: 'text' },
    { name: 'pendingKey', type: 'text', required: true, unique: true },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending',
      options: ['pending', 'confirmed', 'claimed'].map((v) => ({ label: v, value: v })),
    },
    { name: 'width', type: 'number' },
    { name: 'height', type: 'number' },
    { name: 'variants', type: 'json' },
    { name: 'detectedType', type: 'text' },
    { name: 'expiresAt', type: 'date' },
    { name: 'createdBy', type: 'relationship', relationTo: 'users' },
  ],
}
