'use client'

import Link from 'next/link'
import { useMemo } from 'react'

import { Icon } from '@/components/Icon'
import { pcMini, priceCheck } from '@/lib/listings'
import {
  L_SORTS,
  cardName,
  cardPrice,
  countWords,
  emptyState,
  lBarOn,
  listSub,
  placeLine,
  roomFacts,
  sizeFacts,
  tabCounts,
  DEFAULT_LBAR,
  type LRow,
  type LSort,
} from '@/lib/listings/view'
import { useCompsDeals, useData } from '@/lib/store'

import { useListingRows, useShownListings } from './useListingRows'

/** Cards before "Show all" (06a §5). */
export const CARD_LIMIT = 24

/** The results column (06a §1 item 4, §5): list head, the cards, "Show all" / "Show fewer", or the empty state. */
export function ListingList() {
  const lst = useData((s) => s.lst)
  const types = useData((s) => s.types)
  const sel = useData((s) => s.selListing)
  const setLst = useData((s) => s.setLst)
  const setSel = useData((s) => s.setSelListing)
  const clear = useData((s) => s.clearListingFilters)
  const rows = useListingRows()
  const { list, all } = useShownListings()
  const unfiltered = useMemo(() => tabCounts(rows, DEFAULT_LBAR, types, ''), [rows, types])
  const found = !!lst.query.trim()
  const selIdx = sel === null ? -1 : list.findIndex((r) => r.l.id === sel)
  const limit = lst.showAll ? list.length : Math.max(CARD_LIMIT, selIdx + 1)
  const cards = list.slice(0, limit)

  return (
    <div className="lresults" id="lResults" role="tabpanel" aria-labelledby={`ltab-${lst.tab}`}>
      <div className="lhead">
        <div>
          <h2 id="lCount">{countWords(list.length, found)}</h2>
          <p className="muted" id="lSub">
            {lst.mapGroup ? (
              <>
                In this part of the map.{' '}
                <button type="button" className="link" id="lShowAllMap" onClick={() => setLst({ mapGroup: null })}>
                  Show all {all.length}
                </button>
              </>
            ) : (
              listSub(lst.tab)
            )}
          </p>
        </div>
        <label className="lsort">
          <span className="srl">Sort</span>
          <select id="lSort" value={lst.sort} onChange={(e) => setLst({ sort: e.target.value as LSort })}>
            {L_SORTS.map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {list.length === 0 ? (
        <Empty
          e={emptyState(lst.tab, { total: rows.length, filtered: lBarOn(lst.bar, '', types), query: lst.query, unfiltered })}
          onTab={(tab) => setLst({ tab, showAll: false })}
          onClear={clear}
        />
      ) : (
        <>
          <div className="lgrid" id="lGrid">
            {cards.map((r) => (
              <Card key={r.l.id} r={r} selected={r.l.id === sel} onOpen={() => setSel(r.l.id)} />
            ))}
          </div>
          {list.length > CARD_LIMIT && (
            <button type="button" className="btn lmore" id="lShowAll" onClick={() => setLst({ showAll: !lst.showAll })}>
              {lst.showAll ? 'Show fewer' : `Show all ${list.length} listings`}
            </button>
          )}
        </>
      )}
    </div>
  )
}

function Empty({ e, onTab, onClear }: { e: ReturnType<typeof emptyState>; onTab: (t: NonNullable<NonNullable<typeof e.button>['tab']>) => void; onClear: () => void }) {
  return (
    <div className="empty" id="lEmpty">
      <strong>{e.title}</strong>
      <span>{e.line}</span>
      {e.button &&
        (e.button.add ? (
          <Link className="btn primary" href="/listings/new">
            {e.button.text}
          </Link>
        ) : (
          <button type="button" className="btn" onClick={() => (e.button!.tab ? onTab(e.button!.tab) : onClear())}>
            {e.button.text}
          </button>
        ))}
    </div>
  )
}

const SASH_CLS = { bad: 'sash bad', warn: 'sash warn', ink: 'sash ink', plain: 'sash plain', good: 'sash good', brand: 'sash brand' } as const

/** One listing card (06a §5, 05 §6.13): a button that opens the side panel. */
function Card({ r, selected, onOpen }: { r: LRow; selected: boolean; onOpen: () => void }) {
  const deals = useCompsDeals()
  const hov = useData((s) => s.hovListing === r.l.id)
  const setHov = useData((s) => s.setHovListing)
  const today = useData((s) => s.today)
  const l = r.l
  const price = cardPrice(l)
  const priceText = price ? `${price}${l.mode === 'Rent' ? '/mo' : ''}` : l.mode === 'Rent' ? 'No rent yet' : 'No price yet'
  const pc = l.status === 'Closed' ? null : pcMini(priceCheck({ ...l, typeId: l.typeId }, deals, { compsCity: !!r.city?.usedForComps, today }), r.place?.name ?? '')
  const rooms = roomFacts(l)
  const sizes = sizeFacts(l, r.info)
  const where = placeLine(r)
  return (
    <div
      className={'lcard' + (selected ? ' sel' : '') + (hov ? ' hov' : '')}
      onMouseEnter={() => setHov(l.id)}
      onMouseLeave={() => setHov(null)}
      role="button"
      tabIndex={0}
      data-id={l.id}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen()
        }
      }}
    >
      <span className="srl">{cardName(r, priceText)}</span>
      <div className="lphoto" aria-hidden="true">
        {l.coverPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={l.coverPhoto.url} alt="" loading="lazy" />
        ) : (
          <div className="lnophoto">
            <Icon name="camera" />
            <span>Add photos</span>
          </div>
        )}
        {r.sash && <span className={SASH_CLS[r.sash.tone]}>{r.sash.text}</span>}
        {l.code && <span className="lcode">{l.code}</span>}
        <span className="lchips">
          {l.videoUrl && (
            <span className="lchip2">
              <Icon name="play" />
              Video
            </span>
          )}
          {l.tourUrl && <span className="lchip2">360°</span>}
          {l.photoCount > 0 && (
            <span className="lchip2">
              <Icon name="camera" />
              {l.photoCount}
            </span>
          )}
        </span>
      </div>
      <div className="lcbody" aria-hidden="true">
        <div className="lprice">
          {price ? (
            <span className="num">
              {price}
              {l.mode === 'Rent' && <small>/mo</small>}
            </span>
          ) : (
            <span className="none">{l.mode === 'Rent' ? 'No rent yet' : 'No price yet'}</span>
          )}
          {l.priceHidden && price && (
            <span className="lpur" title="The website shows Price upon request">
              <Icon name="eyeOff" />
              Upon request
            </span>
          )}
          {pc && (
            <span className={`pcmini ${pc.cls}`} title={pc.title}>
              {pc.text}
            </span>
          )}
        </div>
        {rooms && (
          <p className="lrooms" title={rooms}>
            {rooms}
          </p>
        )}
        <p className="lsizes" title={sizes ? `${r.type?.name ?? ''} · ${sizes}` : (r.type?.name ?? '')}>
          {sizes || r.type?.name}
        </p>
        <p className="lplace" title={where}>
          {where}
        </p>
      </div>
    </div>
  )
}
