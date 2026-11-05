export const OFF_CANVAS = '(max-width: 820px)'

export const SIDENAV_ID = 'sidenav'

export interface Drawer {
  offCanvas: boolean
  open: boolean
  burgerLabel: string
}

export const drawerOf = (offCanvas: boolean, navOpen: boolean): Drawer => {
  const open = offCanvas && navOpen
  return { offCanvas, open, burgerLabel: open ? 'Close navigation' : 'Open navigation' }
}

export const BAR_ROUTES = ['mywork', 'orders', 'leave', 'mypay']

export const withoutBar = <G extends { t: [string, string, string][] }>(groups: G[], bar: readonly string[]): G[] =>
  groups.map((g) => ({ ...g, t: g.t.filter((t) => !bar.includes(t[1])) })).filter((g) => g.t.length > 0)
