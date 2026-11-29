import type { CollectionConfig } from 'payload'

import { isCompsStaff } from '../../access'
import { auditFields, stampAudit } from './audit'
import { versionField } from './version'

/**
 * Zeta Comps: Settings "Property types" (app PRD §13.2 `property_types`, §7.5.6).
 * `form` decides what "per sqm" means (lot / floor / unit area) and is locked while any
 * non-deleted deal uses the type: enforced in the apps/comps API (409).
 */
export const CompsPropertyTypes: CollectionConfig = {
  slug: 'comps-property-types',
  labels: { singular: 'Property type', plural: 'Property types' },
  admin: { group: 'Zeta Comps', useAsTitle: 'name', defaultColumns: ['name', 'form', 'category', 'hidden', 'sortOrder'] },
  access: { read: isCompsStaff, create: isCompsStaff, update: isCompsStaff, delete: isCompsStaff },
  defaultSort: 'sortOrder',
  hooks: { beforeChange: [stampAudit] },
  fields: [
    { name: 'name', type: 'text', required: true, maxLength: 40 },
    {
      name: 'form',
      type: 'select',
      required: true,
      defaultValue: 'lot',
      options: [
        { label: 'Lot area', value: 'lot' },
        { label: 'Floor area', value: 'house' },
        { label: 'Unit floor area', value: 'condo' },
      ],
    },
    {
      name: 'category',
      type: 'select',
      required: true,
      defaultValue: 'Residential',
      options: ['Residential', 'Commercial', 'Industrial', 'Agricultural'],
    },
    {
      // v2 PRD part 05 §9. Empty means "follows the category and pricing form" (defaultIcon).
      name: 'icon',
      type: 'select',
      options: ['lot', 'house', 'townhouse', 'condo', 'office', 'store', 'warehouse', 'factory', 'farm', 'beach', 'view', 'tree', 'bed', 'parking', 'key', 'fence'],
    },
    { name: 'hidden', type: 'checkbox', required: true, defaultValue: false },
    { name: 'sortOrder', type: 'number', required: true, index: true },
    versionField,
    ...auditFields(),
  ],
}
