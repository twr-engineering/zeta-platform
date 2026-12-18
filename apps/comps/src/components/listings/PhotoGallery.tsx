'use client'

import { useState } from 'react'

import { Icon } from '@/components/Icon'
import type { PhotoJSON } from '@/lib/data-files'

/**
 * A listing's photos, the big one over its thumbnails (v2 05 §6.12), shared by the listing panel
 * and the panel of a closed deal made from a listing. `photos` is null while they load. Give it
 * a `key` per listing, so another one starts on photo 1.
 */
export function PhotoGallery({ photos }: { photos: PhotoJSON[] | null }) {
  const [at, setAt] = useState(0)
  if (!photos?.length) return <div className="lpgallery"><div className="skel lpmainph" /></div>
  const i = Math.min(at, photos.length - 1)
  return (
    <div className="lpgallery">
      <div className="lpmainph">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photos[i].urls[1200]} alt={`Photo ${i + 1} of ${photos.length}`} />
        <span className="lpcount">
          <Icon name="camera" />
          {i + 1} of {photos.length}
        </span>
      </div>
      <div className="lpthumbs">
        {photos.map((p, k) => (
          <button key={p.id} type="button" className={k === i ? 'on' : undefined} aria-label={`Photo ${k + 1}`} aria-pressed={k === i} onClick={() => setAt(k)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.urls[400]} alt="" loading="lazy" />
          </button>
        ))}
      </div>
    </div>
  )
}
