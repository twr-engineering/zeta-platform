import type { CollectionConfig } from 'payload'

import { compsTrashOrAdminDelete, isCompsStaff } from '../../access'
import { auditFields, stampAudit } from './audit'
import { versionField } from './version'

/**
 * Zeta Comps: the team's listings (v2 PRD part 02 §4). Slug `comps-listings` keeps clear of the
 * CMS `listings` (the Respacio mirror).
 *
 * - Dates are ISO day strings (P10). Money is whole pesos in `number` fields (ADR-8 amendment).
 * - Seller details, the agreement, commission and team notes are team only: the collection is
 *   hidden in the admin (P31 of the listings design) and never reaches the public feed.
 * - The rules Payload cannot express (code sequence, status machine, status-tied checks, form
 *   fit, trash changes nothing else, market periods, one History line per status change) are
 *   SQL in the comps v2 listings migration (DATA-004 to DATA-010).
 */
const select = (name: string, values: string[], extra: Record<string, unknown> = {}) =>
  ({ name, type: 'select', options: values.map((v) => ({ label: v, value: v })), ...extra }) as const
const day = (name: string) => ({ name, type: 'text' }) as const

const serverOnly = { create: () => false, update: () => false }

export const CompsListings: CollectionConfig = {
  slug: 'comps-listings',
  labels: { singular: 'Listing', plural: 'Listings' },
  admin: { group: 'Zeta Comps', useAsTitle: 'code', hidden: true },
  access: { read: isCompsStaff, create: isCompsStaff, update: isCompsStaff, delete: compsTrashOrAdminDelete },
  trash: true,
  defaultSort: '-dateListed',
  hooks: { beforeChange: [stampAudit] },
  fields: [
    // Filled from the sequence by a trigger when empty (ZTP1001 up, 02 §4.5); never typed.
    { name: 'code', type: 'text', maxLength: 20, unique: true, index: true },
    select('mode', ['Sale', 'Rent'], { required: true, defaultValue: 'Sale' }),
    select('status', ['Draft', 'Active', 'Reserved', 'Closed', 'Off'], { required: true, defaultValue: 'Draft' }),

    { name: 'place', type: 'relationship', relationTo: 'comps-locations', required: true, index: true },
    { name: 'barangay', type: 'relationship', relationTo: 'comps-barangays' },
    { name: 'phase', type: 'relationship', relationTo: 'comps-phases' },
    { name: 'propertyDetails', type: 'text', maxLength: 120 },
    { name: 'propertyKey', type: 'text', maxLength: 120 },
    { name: 'propertyType', type: 'relationship', relationTo: 'comps-property-types', required: true, index: true },
    { name: 'lat', type: 'number', min: 4.4, max: 21.3 },
    { name: 'lng', type: 'number', min: 116.0, max: 127.0 },
    // The website shows a circle around the pin, moved off center, unless this is on (issue #120 A1).
    { name: 'webExact', type: 'checkbox', required: true, defaultValue: false },
    // The circle's move in metres. A trigger picks it once and keeps it, whatever a write sends; it
    // never leaves the server except to the team's own form. Not part of any public output.
    { name: 'webMoveEast', type: 'number', access: serverOnly },
    { name: 'webMoveNorth', type: 'number', access: serverOnly },

    { name: 'area', type: 'number', min: 10, max: 1_000_000 },
    { name: 'lotArea', type: 'number', min: 10, max: 1_000_000 },
    { name: 'frontage', type: 'number', min: 1, max: 2000 },
    { name: 'corner', type: 'checkbox', required: true, defaultValue: false },
    { name: 'ridgeView', type: 'checkbox', required: true, defaultValue: false },
    select('terrain', ['Flat', 'Sloped', 'Irregular']),
    { name: 'beds', type: 'number', min: 0, max: 50 },
    { name: 'baths', type: 'number', min: 0, max: 50 },
    { name: 'parking', type: 'number', min: 0, max: 50 },
    select('parkingIncluded', ['Included', 'Separate']),
    { name: 'storeys', type: 'number', min: 1, max: 50 },
    { name: 'floorLevel', type: 'number', min: 1, max: 100 },
    { name: 'yearBuilt', type: 'number', min: 1900, max: 2100 },
    // Free text: a saved value the form no longer offers is kept and shown (02 §4).
    { name: 'condition', type: 'text', maxLength: 40 },
    { name: 'furnishing', type: 'text', maxLength: 40 },

    { name: 'title', type: 'text', maxLength: 80 },
    { name: 'description', type: 'textarea', maxLength: 2000 },
    { name: 'videoUrl', type: 'text', maxLength: 500 },
    { name: 'tourUrl', type: 'text', maxLength: 500 },

    { name: 'price', type: 'number', min: 1 },
    { name: 'priceHidden', type: 'checkbox', required: true, defaultValue: false },
    { name: 'prevPrice', type: 'number', min: 1 },
    day('priceChangedOn'),
    day('dateListed'),
    { name: 'dateListedByHand', type: 'checkbox', required: true, defaultValue: false },
    // Defaults to today in Manila in the database (02 §4).
    day('createdOn'),
    day('reservedOn'),
    { name: 'closedPrice', type: 'number', min: 1 },
    day('closedOn'),
    select('paymentMode', ['Cash', 'Bank loan', 'Pag-IBIG', 'In-house or developer financing', 'Other']),
    select('priceProof', ['Deed of sale', 'Broker confirmation', 'Other']),
    select('offReason', ['Withdrawn by seller', 'Agreement expired', 'Sold or leased by others', 'Other']),
    day('offOn'),
    { name: 'offNote', type: 'text', maxLength: 200 },
    { name: 'compsDealRemoved', type: 'checkbox', required: true, defaultValue: false },

    // Team only.
    select('agreementType', ['Exclusive', 'Non-exclusive']),
    day('agreementSignedOn'),
    day('agreementEndsOn'),
    select('commissionType', ['Rate', 'Fixed']),
    { name: 'commissionValue', type: 'number' },
    { name: 'sellerName', type: 'text', maxLength: 80 },
    { name: 'sellerPhone', type: 'text', maxLength: 24 },
    select('sellerPhoneCountry', ['PH', 'US', 'CA', 'AU', 'NZ', 'GB', 'SG', 'HK', 'JP', 'KR', 'AE', 'SA', 'QA', 'KW', 'IT', 'DE']),
    { name: 'sellerEmail', type: 'text', maxLength: 80 },
    select('sellerSocialPlatform', ['Facebook', 'Instagram', 'TikTok', 'LinkedIn', 'X', 'Other']),
    { name: 'sellerSocialUrl', type: 'text', maxLength: 500 },
    { name: 'sellerSocialUser', type: 'text', maxLength: 200 },
    { name: 'teamNotes', type: 'text', maxLength: 300 },

    // From Respacio: may be published without block and lot, unit number, frontage and agreement type
    // (issue #120 A3). Only the import passes the context that sets it; a request cannot.
    { name: 'imported', type: 'checkbox', required: true, defaultValue: false, access: { create: ({ req }) => req.context?.compsImport === true, update: () => false } },
    // Lower-case search text, rebuilt by the app on every save (04 §6).
    { name: 'searchText', type: 'text', defaultValue: '' },
    versionField,
    ...auditFields(true),
  ],
}
