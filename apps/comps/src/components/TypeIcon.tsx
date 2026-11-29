import type { SVGProps } from 'react'

import type { TypeIcon as TypeIconKey } from '@/lib/settings'

/** The 16 property type icons (v2 PRD part 05 §9), inner markup copied exactly; stroke currentColor. */
const SHAPES: Record<TypeIconKey, React.ReactNode> = {
  lot: <><path d="M9 5 3 7.5V20l6-2.5 6 2.5 6-2.5V12" /><path d="M9 5v12.5M15 14v6" /><path d="M18 3.5a3 3 0 0 0-3 3c0 2.2 3 5 3 5s3-2.8 3-5a3 3 0 0 0-3-3z" /></>,
  house: <><path d="M4 11 12 4l8 7" /><path d="M6 9.5V20h12V9.5" /><path d="M10 20v-5h4v5" /></>,
  townhouse: <><path d="M2.5 11 7 7l4.5 4M12.5 11 17 7l4.5 4" /><path d="M4 9.7V20h16V9.7M12 11v9M6.5 20v-3.5h1.5V20M16 20v-3.5h1.5V20" /></>,
  condo: <><rect x="6" y="3" width="12" height="18" rx="1" /><path d="M9.5 7h1M13.5 7h1M9.5 11h1M13.5 11h1M9.5 15h1M13.5 15h1M11 21v-2.5h2V21" /></>,
  office: <><rect x="4" y="4" width="10" height="17" /><path d="M14 9h6v12M3 21h18M7.5 8h3M7.5 12h3M7.5 16h3M17 13v.5M17 17v.5" /></>,
  store: <><path d="M4 9.5 5.5 4h13L20 9.5" /><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0" /><path d="M5.5 12v8h13v-8M10 20v-5h4v5" /></>,
  warehouse: <><path d="M3 20V9l9-5 9 5v11" /><path d="M7 20v-8h10v8M7 15h10M7 18h10" /></>,
  factory: <><path d="M3 20V10l5 3v-3l5 3v-3l5 3V4h3v16z" /><path d="M7 17h2M12 17h2" /></>,
  farm: <><path d="M12 20v-8" /><path d="M12 12c0-4 3-7 7-7 0 4-3 7-7 7zM12 14c0-3.3-2.5-6-6-6 0 3.3 2.5 6 6 6z" /><path d="M5 20h14" /></>,
  beach: <><circle cx="16" cy="7" r="3" /><path d="M3 15c1.5 0 1.5 1 3 1s1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1M3 19c1.5 0 1.5 1 3 1s1.5-1 3-1 1.5 1 3 1 1.5-1 3-1 1.5 1 3 1 1.5-1 3-1" /></>,
  view: <><path d="M3 19 9.5 8l4 6.5 2-3L21 19z" /><circle cx="17" cy="6" r="2" /></>,
  tree: <><path d="M12 21v-5" /><path d="M12 3 6.5 11h3L6 16h12l-3.5-5h3z" /></>,
  bed: <><path d="M3 19V7M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6" /><circle cx="7" cy="11.5" r="2" /></>,
  parking: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M10 16V8h3a2.5 2.5 0 0 1 0 5h-3" /></>,
  key: <><circle cx="8" cy="15" r="4" /><path d="M11 12 20 3M16 7l2 2M18 5l2 2" /></>,
  fence: <><path d="M5 20V8l2-3 2 3v12M15 20V8l2-3 2 3v12M3 11h18M3 16h18" /></>,
}

export function TypeIcon({ icon, ...props }: { icon: TypeIconKey } & SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      {SHAPES[icon]}
    </svg>
  )
}
