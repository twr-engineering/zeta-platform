'use client'

import { useEffect, useRef, useState, type KeyboardEvent, type InputHTMLAttributes } from 'react'

import { Icon } from '@/components/Icon'
import { PlatformIcon, platformName } from '@/components/PlatformIcon'
import { PLATFORMS, type Platform } from '@/lib/listings'

/**
 * The seller's social media (v2 05 §6.5, A11Y-006): one box with the platform button on the left,
 * which opens the app's own menu (a listbox with each platform's icon), then the username. Click
 * or Enter picks and puts the cursor in the username box; arrows, Home, End and a first letter
 * move; Escape or a click outside closes it without a change.
 */
export function SocialField({ platform, onPlatform, input }: { platform: Platform; onPlatform: (p: Platform) => void; input: InputHTMLAttributes<HTMLInputElement> & { id: string } }) {
  const [open, setOpen] = useState(false)
  const [act, setAct] = useState(0)
  const box = useRef<HTMLSpanElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const user = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    list.current?.focus()
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  const show = () => {
    setAct(Math.max(0, PLATFORMS.indexOf(platform)))
    setOpen(true)
  }
  const pick = (p: Platform) => {
    setOpen(false)
    if (p !== platform) onPlatform(p)
    user.current?.focus()
  }
  const onKey = (e: KeyboardEvent) => {
    const n = PLATFORMS.length
    const to: Record<string, number> = { ArrowDown: (act + 1) % n, ArrowUp: (act - 1 + n) % n, Home: 0, End: n - 1 }
    if (e.key in to) {
      e.preventDefault()
      setAct(to[e.key])
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      pick(PLATFORMS[act])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
      btn.current?.focus()
    } else if (e.key === 'Tab') setOpen(false)
    else if (e.key.length === 1) {
      const i = PLATFORMS.findIndex((p) => platformName(p).toLowerCase().startsWith(e.key.toLowerCase()))
      if (i >= 0) setAct(i)
    }
  }
  const optId = (i: number) => `${input.id}-p${i}`

  return (
    <span className="socfw" ref={box}>
      <span className="socf">
        <button
          ref={btn}
          type="button"
          className="socb"
          id={`${input.id}Platform`}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? `${input.id}-list` : undefined}
          aria-label={`Platform: ${platformName(platform)}`}
          onClick={() => (open ? setOpen(false) : show())}
          onKeyDown={(e) => {
            if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              e.preventDefault()
              show()
            }
          }}
        >
          <PlatformIcon platform={platform} />
          <span className="t">{platformName(platform)}</span>
          <Icon name="chevronDown" className="cv" />
        </button>
        <input {...input} ref={user} />
      </span>
      {open && (
        <ul className="socm" id={`${input.id}-list`} role="listbox" aria-label="Platform" tabIndex={-1} aria-activedescendant={optId(act)} ref={list} onKeyDown={onKey}>
          {PLATFORMS.map((p, i) => (
            <li key={p} id={optId(i)} role="option" aria-selected={p === platform} className={i === act ? 'act' : undefined} onMouseEnter={() => setAct(i)} onClick={() => pick(p)}>
              <PlatformIcon platform={p} />
              <span className="t">{platformName(p)}</span>
              {p === platform && <Icon name="tick" className="ck" />}
            </li>
          ))}
        </ul>
      )}
    </span>
  )
}
