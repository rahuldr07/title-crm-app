import type { PaletteGroup, PaletteView } from '@/shared/ui/Palette'
import { ORDERS_Q, TRIES } from './localSearch'

const SEE_ALL = /^See all (\d+) in Orders$/

const tidy = (g: PaletteGroup): PaletteGroup => {
  const more = g.items.find((i) => i.key.startsWith(ORDERS_Q))
  const seeAll = more && SEE_ALL.exec(more.label)
  return seeAll
    ? {
        heading: 'Orders',
        total: Number(seeAll[1]),
        items: g.items.filter((i) => i !== more),
        more,
      }
    : g
}

export const viewOf = (home: readonly PaletteGroup[], lead: boolean, shown: readonly PaletteGroup[], extra: readonly PaletteGroup[], terms: readonly string[], search: string): PaletteView => {
  const at = shown.findIndex((g) => g.heading === 'Pages') + 1 || shown.length
  return {
    chips: [],
    tries: TRIES(lead),
    notes: [],
    groups: terms.length ? [...shown.slice(0, at), ...extra, ...shown.slice(at)].map(tidy) : [...home],
    pending: null,
    empty: search.trim() ? `Nothing matches “${search}”.` : null,
    marks: [...terms],
  }
}
