/**
 * Seller contact fields and links (v2 PRD 04 §10.3 to §10.5): the mobile number, the one
 * social media account, and the video and 360 tour links. Pure, shared by form and server.
 */

// ---------- mobile number (§10.3) ----------

export type Country = 'PH' | 'US' | 'CA' | 'AU' | 'NZ' | 'GB' | 'SG' | 'HK' | 'JP' | 'KR' | 'AE' | 'SA' | 'QA' | 'KW' | 'IT' | 'DE'
/** In the form's order, PH first. */
export const COUNTRIES: readonly { c: Country; dial: string; name: string; flag: string }[] = [
  { c: 'PH', dial: '63', name: 'Philippines', flag: '🇵🇭' },
  { c: 'US', dial: '1', name: 'United States', flag: '🇺🇸' },
  { c: 'CA', dial: '1', name: 'Canada', flag: '🇨🇦' },
  { c: 'AU', dial: '61', name: 'Australia', flag: '🇦🇺' },
  { c: 'NZ', dial: '64', name: 'New Zealand', flag: '🇳🇿' },
  { c: 'GB', dial: '44', name: 'United Kingdom', flag: '🇬🇧' },
  { c: 'SG', dial: '65', name: 'Singapore', flag: '🇸🇬' },
  { c: 'HK', dial: '852', name: 'Hong Kong', flag: '🇭🇰' },
  { c: 'JP', dial: '81', name: 'Japan', flag: '🇯🇵' },
  { c: 'KR', dial: '82', name: 'South Korea', flag: '🇰🇷' },
  { c: 'AE', dial: '971', name: 'United Arab Emirates', flag: '🇦🇪' },
  { c: 'SA', dial: '966', name: 'Saudi Arabia', flag: '🇸🇦' },
  { c: 'QA', dial: '974', name: 'Qatar', flag: '🇶🇦' },
  { c: 'KW', dial: '965', name: 'Kuwait', flag: '🇰🇼' },
  { c: 'IT', dial: '39', name: 'Italy', flag: '🇮🇹' },
  { c: 'DE', dial: '49', name: 'Germany', flag: '🇩🇪' },
]
const dialOf = (c: Country) => COUNTRIES.find((x) => x.c === c)!.dial

export type Phone = { country: Country; digits: string }

/**
 * What the box holds after typing or pasting: a leading 0 goes; "63" before a 10-digit number
 * starting with 9 goes for +63; a number starting with "+" moves its code to the left (the
 * longest code wins; for +1 the current country is kept when it is US or Canada).
 */
export function phoneInput(raw: string, current: Country): Phone {
  const t = raw.trim()
  let country = current
  let digits = t.replace(/\D/g, '')
  if (t.startsWith('+')) {
    const hit = [...COUNTRIES].sort((a, b) => b.dial.length - a.dial.length).find((x) => digits.startsWith(x.dial))
    if (hit) {
      country = hit.dial === dialOf(current) ? current : hit.c
      digits = digits.slice(hit.dial.length)
    }
  }
  digits = digits.replace(/^0+/, '')
  if (country === 'PH' && /^639\d{9}$/.test(digits)) digits = digits.slice(2)
  return { country, digits }
}

/** Spacing (§10.3): +63 and +1 numbers 3-3-4; others in threes up to 9 digits, else 3-3-rest. */
export function phoneSpaced(p: Phone): string {
  const d = p.digits
  const dial = dialOf(p.country)
  if (dial === '63' || dial === '1' || d.length > 9) return [d.slice(0, 3), d.slice(3, 6), d.slice(6)].filter(Boolean).join(' ')
  return (d.match(/.{1,3}/g) ?? []).join(' ')
}

/**
 * The number box after a keystroke or a paste: the number spaced as it is saved, and the cursor
 * after the same digits from the end. A "+" whose code is not complete yet stays as typed.
 */
export function phoneTyped(raw: string, caret: number, current: Country): Phone & { text: string; caret: number } {
  const p = phoneInput(raw, current)
  const t = raw.trim()
  if (t.startsWith('+') && !COUNTRIES.some((x) => t.replace(/\D/g, '').startsWith(x.dial))) return { ...p, country: current, text: raw, caret }
  const text = phoneSpaced(p)
  const after = raw.slice(caret).replace(/\D/g, '').length
  let at = text.length
  for (let left = after; at > 0 && left > 0; at--) if (/\d/.test(text[at - 1])) left--
  return { ...p, text, caret: at }
}

/** Saved with its code: "+63 917 851 2752". */
export const phoneSaved = (p: Phone) => (p.digits ? `+${dialOf(p.country)} ${phoneSpaced(p)}` : '')

/** A saved number read back; an older number without a code is Philippine. */
export function phoneRead(saved: string | null, country: Country | null): Phone {
  if (!saved) return { country: country ?? 'PH', digits: '' }
  return saved.trim().startsWith('+') ? phoneInput(saved, country ?? 'PH') : phoneInput(saved, 'PH')
}

/** Rows 24 and 25 of 04 §8.1; null when fine or empty. */
export function phoneProblem(p: Phone): string | null {
  if (!p.digits) return null
  if (p.country === 'PH') return /^9\d{9}$/.test(p.digits) ? null : 'Check the mobile number. A Philippine mobile number has 10 digits after +63, like 917 123 4567.'
  return /^\d{6,14}$/.test(p.digits) ? null : 'Check the mobile number. Leave out the country code; it is picked on the left.'
}

// ---------- social media (§10.4) ----------

export type Platform = 'Facebook' | 'Instagram' | 'TikTok' | 'LinkedIn' | 'X' | 'Other'
export const PLATFORMS: readonly Platform[] = ['Facebook', 'Instagram', 'TikTok', 'LinkedIn', 'X', 'Other']
const BASE: Record<Exclude<Platform, 'Other'>, string> = {
  Facebook: 'https://facebook.com/',
  Instagram: 'https://instagram.com/',
  TikTok: 'https://tiktok.com/@',
  LinkedIn: 'https://linkedin.com/in/',
  X: 'https://x.com/',
}
const HOSTS: [Exclude<Platform, 'Other'>, RegExp][] = [
  ['Facebook', /^(?:(?:www|m|web|mbasic)\.)?(?:facebook\.com|fb\.com)$/],
  ['Instagram', /^(?:(?:www|m)\.)?instagram\.com$/],
  ['TikTok', /^(?:(?:www|m|vm)\.)?tiktok\.com$/],
  ['LinkedIn', /^(?:(?:www|[a-z]{2,3})\.)?linkedin\.com$/],
  ['X', /^(?:(?:www|mobile)\.)?(?:x\.com|twitter\.com)$/],
]

export type Social = { platform: Platform; url: string; user: string }

const looksLikeWeb = (t: string) => /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(t)

/**
 * `socParse(platform, typed)` (§10.4, BR-026): a username or a profile link to one clean account,
 * or null when it cannot be read. A link from another platform switches the platform.
 */
export function socParse(platform: Platform, typed: string): Social | null {
  const t = typed.trim()
  if (!t) return null
  const first = t.split('/')[0].toLowerCase()
  const known = HOSTS.find(([, re]) => re.test(first.replace(/^https?:\/\//, '')))
  const isLink = /^https?:\/\//i.test(t) || (first.includes('.') && t.includes('/')) || !!known || (platform === 'Other' && looksLikeWeb(t))
  if (isLink) {
    let u: URL
    try {
      u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`)
    } catch {
      return null
    }
    if (/\s/.test(t)) return null
    const host = u.hostname.toLowerCase()
    const hit = HOSTS.find(([, re]) => re.test(host))
    if (!hit) {
      if (platform !== 'Other') return null
      const url = `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, '')}${u.search}`
      return { platform: 'Other', url, user: '' }
    }
    const p = hit[0]
    const parts = u.pathname.split('/').filter(Boolean)
    if (p === 'Facebook') {
      if (parts[0] === 'profile.php') {
        const id = u.searchParams.get('id')
        return id && /^\d+$/.test(id) ? { platform: p, url: `https://facebook.com/profile.php?id=${id}`, user: id } : null
      }
      if (parts[0] === 'people' && parts[1]) return { platform: p, url: `https://facebook.com/people/${parts[1]}/${parts[2] ?? ''}`.replace(/\/$/, ''), user: parts[1] }
    }
    if (p === 'LinkedIn') {
      if ((parts[0] === 'in' || parts[0] === 'company') && parts[1]) {
        return { platform: p, url: `https://linkedin.com/${parts[0]}/${parts[1]}`, user: parts[1] }
      }
      return null
    }
    const user = (parts[0] ?? '').replace(/^@/, '')
    if (!user) return null
    return { platform: p, url: BASE[p] + user, user }
  }
  if (platform === 'Other') return null
  const user = t.replace(/^@/, '')
  if (!user || /[\s/]/.test(user)) return null
  return { platform, url: BASE[platform] + user, user }
}

/** Row 27 of 04 §8.1. */
export const socProblem = (platform: Platform) =>
  platform === 'Other' ? 'Enter the full link, such as https://….' : `Check the ${platform} account. Enter a username without spaces, or paste the profile link.`

/** The panel's text for the account (§10.4): "@user" on Instagram, TikTok and X; Other shows the bare address. */
export function socShown(s: Social): string {
  if (s.platform === 'Other') return s.url.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '')
  return s.platform === 'Instagram' || s.platform === 'TikTok' || s.platform === 'X' ? `@${s.user}` : s.user
}

// ---------- links (§10.5) ----------

/** Only http(s) addresses with no spaces become links. */
export const safeHref = (u: string | null | undefined): string => (u && /^https?:\/\/\S+$/i.test(u.trim()) ? u.trim() : '')

/**
 * Video and 360 tour links: https:// added when missing; then it must look like
 * https://{name}.{rest}. Any other kind of link (javascript:, mailto:, data:, ftp:) is refused;
 * "example.com:8080" is a site with a port, not a kind of link.
 */
export function fixUrl(t: string): string | null {
  const s = t.trim()
  if (!s) return null
  const scheme = /^([a-z][a-z0-9+.-]*):(.*)$/i.exec(s)
  if (scheme && !/^https?:\/\//i.test(s) && !(scheme[1].includes('.') && /^\d{1,5}([/?#]|$)/.test(scheme[2]))) return null
  const u = /^https?:\/\//i.test(s) ? s : `https://${s}`
  return /^https?:\/\/[^\s/.]+\.[^\s]+$/i.test(u) ? u : null
}

const SITES: [RegExp, string][] = [
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube'],
  [/(^|\.)(facebook\.com|fb\.watch)$/, 'Facebook'],
  [/(^|\.)tiktok\.com$/, 'TikTok'],
  [/(^|\.)vimeo\.com$/, 'Vimeo'],
  [/(^|\.)instagram\.com$/, 'Instagram'],
  [/(^|\.)matterport\.com$/, 'Matterport'],
  [/(^|\.)3dvista\.com$/, '3DVista'],
  [/(^|\.)kuula\.co$/, 'Kuula'],
]
/** The site a media link is on, for the button words, or ''. */
export function mediaSite(u: string): string {
  try {
    const host = new URL(u).hostname.toLowerCase()
    return SITES.find(([re]) => re.test(host))?.[1] ?? ''
  } catch {
    return ''
  }
}
export const videoButton = (u: string) => (mediaSite(u) ? `${mediaSite(u)} video` : 'Watch the video')
export const tourButton = (u: string) => (mediaSite(u) ? `${mediaSite(u)} 360 tour` : '360 tour')
