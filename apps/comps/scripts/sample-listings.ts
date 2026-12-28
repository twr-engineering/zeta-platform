/**
 * Sample listings for seed:sample (v2 L4): one or more in every status, made through the same
 * API layer as the app (createListing, patchListing and the status actions), so History and
 * market periods are real. Dates are relative to today in Manila. None makes a closed deal (the
 * sold one has no price, the leased one is a rental), so the 75 Appendix D deals stay as they
 * are; none uses Centrio, which the Settings tests expect to have no listings.
 */
import { isFail, type Ctx } from '../src/lib/data'
import { activateListing, closeListing, reserveListing, takeOffListing } from '../src/lib/data-actions'
import { createListing, patchListing, type ListingBody } from '../src/lib/data-listings'
import { manilaISO } from '../src/lib/format'

type Step = (id: number, version: number) => Promise<unknown>
type Sample = { body: ListingBody & { publish: boolean }; then?: Step[] }

const must = <T,>(out: T, what: string): Exclude<T, { error: unknown }> => {
  if (isFail(out)) throw new Error(`sample listing ${what}: ${JSON.stringify(out)}`)
  return out as Exclude<T, { error: unknown }>
}

export async function seedSampleListings(ctx: Ctx): Promise<number> {
  const today = manilaISO()
  const day = (offset: number) => new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10)
  const one = async (collection: 'comps-locations' | 'comps-property-types', name: string) => {
    const doc = (await ctx.payload.find({ collection, where: { name: { equals: name } }, limit: 1, overrideAccess: true })).docs[0]
    if (!doc) throw new Error(`sample listings: no ${name}`)
    return doc.id
  }
  const place = { xavier: await one('comps-locations', 'Xavier Estates'), pueblo: await one('comps-locations', 'Pueblo de Oro'), teakwood: await one('comps-locations', 'Teakwood Hills'), granEuropa: await one('comps-locations', 'Gran Europa') }
  const lot = await one('comps-property-types', 'Residential lot')
  const house = await one('comps-property-types', 'House and lot')
  const seller = { sellerName: 'Maria Santos', sellerPhoneCountry: 'PH', sellerPhone: '9171234567' }
  const houseFacts = { typeId: house, area: '180', lotArea: '200', beds: '4', baths: '3', parking: '2', storeys: '2', condition: 'Good', furnishing: 'Semi-furnished' }

  const samples: Sample[] = [
    { body: { mode: 'Sale', typeId: house, placeId: place.teakwood, propertyDetails: 'Blk 7 Lot 12', title: 'Two-storey house in Teakwood Hills', publish: false } },
    { body: { mode: 'Sale', typeId: lot, placeId: place.xavier, propertyDetails: 'Blk 12 Lot 3', pin: '8.48960, 124.66180', area: '300', price: '9,500,000', title: 'Corner lot near the Xavier Estates clubhouse', dateListed: day(-45), commissionType: 'Rate', commissionValue: '3', agreementType: 'Exclusive', ...seller, publish: true } },
    {
      body: { mode: 'Sale', ...houseFacts, placeId: place.pueblo, propertyDetails: 'Blk 3 Lot 21', pin: '8.46230, 124.62870', price: '13,500,000', title: 'Family house in Pueblo de Oro', dateListed: day(-12), agreementType: 'Non-exclusive', publish: true },
      then: [(id, version) => patchListing(ctx, id, { version, changes: { price: '12,800,000' } })],
    },
    {
      body: { mode: 'Sale', typeId: lot, placeId: place.granEuropa, propertyDetails: 'Blk 2 Lot 8', pin: '8.47120, 124.64080', area: '250', price: '7,200,000', title: 'Flat lot in Gran Europa', dateListed: day(-30), agreementType: 'Non-exclusive', publish: true },
      then: [(id, version) => reserveListing(ctx, id, { version })],
    },
    {
      body: { mode: 'Sale', typeId: lot, placeId: place.xavier, propertyDetails: 'Blk 20 Lot 5', pin: '8.48820, 124.66310', area: '420', price: '12,000,000', title: 'Ridge-view lot in Xavier Estates', dateListed: day(-120), agreementType: 'Non-exclusive', publish: true },
      then: [(id, version) => takeOffListing(ctx, id, { version, reason: 'Agreement expired', date: day(-20), note: 'Seller may relist after the holidays' })],
    },
    {
      body: { mode: 'Sale', typeId: lot, placeId: place.teakwood, propertyDetails: 'Blk 1 Lot 4', pin: '8.47710, 124.65480', area: '240', price: '6,900,000', title: 'Lot in Teakwood Hills', dateListed: day(-90), agreementType: 'Non-exclusive', publish: true },
      then: [(id, version) => closeListing(ctx, id, { version, price: null, date: day(-10) })],
    },
    {
      body: { mode: 'Rent', ...houseFacts, placeId: place.pueblo, propertyDetails: 'Blk 9 Lot 2', pin: '8.46150, 124.63010', price: '45,000', title: 'House for rent in Pueblo de Oro', dateListed: day(-60), agreementType: 'Non-exclusive', commissionType: 'Fixed', commissionValue: '45,000', publish: true },
      then: [(id, version) => closeListing(ctx, id, { version, price: '42,000', date: day(-25) })],
    },
    {
      body: { mode: 'Rent', ...houseFacts, placeId: place.xavier, propertyDetails: 'Blk 30 Lot 1', pin: '8.49030, 124.66090', price: '38,000', title: 'Furnished house for rent in Xavier Estates', dateListed: day(-8), agreementType: 'Non-exclusive', publish: true },
      then: [
        (id, version) => takeOffListing(ctx, id, { version, reason: 'Other', date: day(-6) }),
        (id, version) => activateListing(ctx, id, { version }),
      ],
    },
  ]

  for (const s of samples) {
    const made = must(await createListing(ctx, s.body), s.body.propertyDetails as string)
    let version = made.listing.version
    for (const step of s.then ?? []) {
      const out = must(await step(made.listing.id, version), `${s.body.propertyDetails} step`) as { listing: { version: number } }
      version = out.listing.version
    }
  }
  return samples.length
}
