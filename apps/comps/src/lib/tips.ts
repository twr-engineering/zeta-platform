/**
 * The TIPS dictionary (app PRD Appendix B): every "i" button's title and text, character
 * for character, including curly apostrophes (U+2019). v2 adds brgy, phase and usecomps (part 09 A).
 * `status` uses the production wording ("closed deals", footnote 1), not the prototype's.
 */
export const TIPS = {
  kind: ['Subdivision or area', 'A subdivision is a registered project with its own roads, and often a gate and HOA, like Xavier Estates. An area is a road or part of town outside any subdivision, like the uptown main road. Lots in an area are priced more on frontage and road access.'],
  webloc: ['Website location', 'Hides the exact spot, so people cannot go around the agent and contact the owner directly. The circle is moved off center, so its middle is not the property. The street address, block and lot or unit number never go to the website. The team always sees the exact pin.'],
  webarea: ['Area only on the website', 'Buyers see a circle about 600 m wide. Only the team sees the exact pin.'],
  webspot: ['Exact spot on the website', 'Buyers see a pin on the property.'],
  phhide: ['Photos and videos', 'Skip any that show a house number or street sign, so the exact spot stays hidden. Leave the street, block and lot out of the title and description too.'],
  pin: ['Map pin', 'The exact spot of the property. In Google Maps, right-click the property (or press and hold on a phone) and copy the two numbers, for example 8.48930, 124.66200. The pin is how nearby comps are found.'],
  note: ['Notes', 'Extra facts that help when comparing, like a landmark, a view, or something that pushed the price up or down. It shows in full when you open the deal. Leave out owner names and title numbers.'],
  details: ['Block and lot, unit number or street address', 'Block and lot for subdivision lots and houses, tower and unit number for condos, or a street or landmark for lots outside subdivisions. Keep it short so it fits the deal list, and put anything longer in Notes. Only the team sees this. Leave out owner names and title numbers.'],
  area: ['Area in sqm', 'For lots, the lot area on the title. For houses, buildings and condo units, the floor area from the plan or the developer’s sheet. Price per sqm is worked out from this number.'],
  lotarea: ['Lot area', 'The land area on the title. Price per sqm for houses and buildings is still based on floor area, but the lot size is saved so you only compare houses on similar lots.'],
  parkincl: ['Parking in the sold price', 'Condo parking is often sold separately. If a slot was included, the price per sqm looks higher than the unit alone, so note it here to compare fairly.'],
  frontage: ['Frontage', 'How wide the lot is along the road, in metres. Wider frontage usually means a higher price, especially for commercial lots.'],
  sold: ['Sold price', 'The actual price the buyer and seller agreed on. It can be different from the amount written on the Deed of Absolute Sale. Always enter the real agreed price.'],
  date: ['Date sold', 'The date the deal closed, usually when the Deed of Absolute Sale was signed. Recent sales count more when pricing a property.'],
  lasking: ['Asking price', 'The price the seller is asking for now (for a rental, the monthly rent). It shows on the website unless Price upon request is ticked, and the price check compares it with closed deals nearby.'],
  asking: ['Last asking price', 'The last price the property was advertised at before it sold. It shows how much the seller came down.'],
  fin: ['Mode of payment', 'How the buyer paid: cash, bank financing, Pag-IBIG or in-house financing. Financed deals sometimes close at a higher price than cash deals.'],
  dom: ['Days on market', 'How many days from when the property was listed to when the buyer reserved or made the accepted offer.'],
  code: ['Listing code or link', 'Type a Zeta listing code like ZTP777, or paste our listing link, and it opens our listing page. For other agents’ listings, paste the Facebook, Lamudi or website link so the team can see photos.'],
  features: ['Corner lot and ridge view', 'These do not remove any comps. They add a note when this lot differs from its comps, since corner and ridge view lots usually sell higher.'],
  terrain: ['Terrain and shape', 'Flat, regular lots are easier to build on and usually sell higher than sloped or irregular ones. Optional: leave it blank if you are not sure, and tap a choice again to clear it.'],
  middle: ['Middle price', 'Half of the deals sold above this price per sqm and half sold below it. It is steadier than the average because one unusual sale cannot pull it up or down.'],
  range: ['Price range', 'Where most deals landed: the middle half of all sales. One in four sold below this range and one in four sold above it.'],
  conf: ['Confidence', 'How far you can rely on the number. High: 10 or more deals with prices close together. Medium: 7 or more deals with prices fairly close. Low: 5 or 6 deals, or prices spread widely. Nothing shows below 5 deals.'],
  trend: ['Trend', 'The middle price per sqm for each quarter (3 months), half-year or year. Periods with fewer than 2 sales are left out, so a gap means not enough sales then. If there are many gaps, switch to Half-year or Year.'],
  cma: ['Comparative Market Analysis (CMA)', 'A CMA prices a property by comparing it with recent closed deals of similar properties nearby. Fill in the property on the left to get an estimated price range, then check the comps it is based on.'],
  comps: ['Comps', 'Short for comparables: recent sales of similar properties nearby. They are what the estimated price is based on.'],
  estimate: ['Estimated price', 'The price range per sqm of the nearby comps, multiplied by this property’s area. Most similar properties sold within this range.'],
  radius: ['Distance from the property', 'How far to look for comps. Start at 1 km. If there are not enough, widen it, but comps farther away are less alike.'],
  months: ['Sold within', 'Older sales may not match today’s prices. 6 or 12 months is more current. 24 or 36 months gives you more comps when sales are few.'],
  similar: ['Similar properties only', 'Narrows the comps to the ones most like this property. Lots: similar size and frontage. Houses and buildings: floor area and lot area within 30%, and the same bedrooms. Condos: floor area within 30% and the same bedrooms. Turn it off to include every sale of this type.'],
  mapcenter: ['Map center', 'The middle of the subdivision or area on the map. When someone drops a pin, the closest one is suggested as the location.'],
  status: ['Shown or hidden', 'Hidden ones no longer appear in the add form, but their closed deals stay and still count in prices.'],
  category: ['Category', 'Only groups the property types so the lists stay tidy. It does not change any prices.'],
  brgy: ['Barangay', 'From the official PSGC list. A subdivision sets it once for every listing inside it. For an area outside subdivisions, it is picked on each listing, since a road can run through more than one barangay.'],
  phase: ['Phase or tower', 'Shows when this place has phases or towers saved in Settings. It reads Tower or building for condos and Phase for lots and houses. Pick from the list. The place stays one place for comps, and the phase lets you split it later, for example by drawing phase boundaries.'],
  usecomps: ['Used for comps', 'Only resale deals in cities with this on show in Closed deals, Market rates and the CMA. Turn a city on once there are enough sales there to compare.'],
  pricedby: ['Priced per sqm of', 'Lots are priced per sqm of lot area. Houses, buildings and condo units are priced per sqm of floor area. For houses and buildings, the lot area is saved too.'],
  lsold: ['Sold price', 'The real agreed price, if you know it is accurate. Leave it blank if not: the listing is still marked sold, but it is not added to the comps.'],
  teamonly: ['Team only', 'Only the Zeta team sees this. It never shows on the public website or in posts.'],
  furnish: ['Furnishing', 'Fully furnished: ready to move in, with furniture and appliances. Semi-furnished: some pieces, like beds, aircon or kitchen cabinets. Unfurnished: finished and livable, but no furniture. Bare: turned over without finishes, like a bare condo unit with plain floors and walls.'],
  ldetails: ['Block and lot or address', 'Block and lot for lots and houses in a subdivision, or the unit number for condos. Outside subdivisions, write the street address, with a landmark if it helps. Up to 120 characters. Leave out owner names and title numbers.'],
  saletype: ['For sale or for rent', 'Resale and rentals only. Pre-selling projects are not entered here; they get their own pages on the website later. Rentals never go into the sale comps.'],
  agsigned: ['Date signed', 'The day the seller signed the listing agreement, also called the authority to sell or ATS. Zeta may market the property from this date. It can be before or after the date listed, which is the day the listing went live.'],
  agreement: ['Listing agreement', 'Exclusive means only Zeta can sell or rent it out during the agreement, and it needs an end date. Non-exclusive means the owner can also list it with other brokers.'],
  commission: ['Commission', 'Either a rate of the price, such as 3%, or a fixed amount agreed with the seller, such as ₱300,000. For rentals, a fixed amount such as one month’s rent is usual.'],
} as const satisfies Record<string, readonly [string, string]>

export type TipKey = keyof typeof TIPS

/** The "i" button's accessible name: "About {title in lower case}". */
export const tipLabel = (key: TipKey, title: string = TIPS[key][0]): string => 'About ' + title.toLowerCase()
