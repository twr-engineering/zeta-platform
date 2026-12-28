/** User-facing copy shared by server and client (app PRD Appendix A; new strings A.12). */
export const LOGIN_COPY = {
  empty: 'Enter your email and password.',
  wrong: 'That email and password do not match.',
  locked: 'Too many tries. Wait 15 minutes and try again.',
  network: 'Could not log in. Check your connection and try again.',
} as const

/** Page heads (§6.1). The main screens have a title only (issue #120 B1). */
export const PAGE_HEADS = {
  deals: { title: 'Closed deals', sub: null },
  rates: { title: 'Market rates', sub: null },
  cma: { title: 'Comparative Market Analysis', sub: null },
  add: { title: 'Add a closed deal', sub: 'Leave out names and title numbers.' },
  edit: { title: 'Edit closed deal', sub: 'Changes replace the saved deal. Who entered it stays the same.' },
  settings: { title: 'Settings', sub: null },
} as const
