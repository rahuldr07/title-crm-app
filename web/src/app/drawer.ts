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
