import { linkGaps } from '@/domain/counties/links'
import type { County } from '@/data/types'
import { countyKey } from './countyFacet'

export type CountyView = 'all' | 'mine' | 'bad' | 'gap'

export const countyId = (c: Pick<County, 'n' | 'st'>): string => `${c.st}-${c.n}`

export function openByCounty(counts: Readonly<Record<string, number>>): Map<string, number> {
  const open = new Map<string, number>()
  for (const [place, n] of Object.entries(counts)) {
    const at = place.lastIndexOf(', ')
    open.set(countyKey({ n: place.slice(0, at), st: place.slice(at + 2) }), n)
  }
  return open
}

export function viewsIn(county: County, open: ReadonlyMap<string, number>): CountyView[] {
  const gaps = linkGaps(county)
  return [...(open.get(countyKey(county)) ? ['mine' as const] : []), ...(gaps.broken.length ? ['bad' as const] : []), ...(gaps.missing.length ? ['gap' as const] : [])]
}

export function viewsOf(counties: readonly County[], open: ReadonlyMap<string, number>, lead: boolean): { key: CountyView; label: string; said?: string; count: number }[] {
  const keys = counties.map((c) => viewsIn(c, open))
  const count = (k: CountyView) => keys.filter((x) => x.includes(k)).length
  return [
    { key: 'all', label: 'All counties', count: counties.length },
    ...(lead ? [] : [{ key: 'mine' as const, label: 'On my orders', said: 'on my orders', count: count('mine') }]),
    { key: 'bad', label: 'Broken links', said: 'with a broken link', count: count('bad') },
    { key: 'gap', label: 'Missing links', said: 'with a missing link', count: count('gap') },
  ]
}

const counted = (n: number): string => `${n} ${n === 1 ? 'county' : 'counties'}`

export const checkLine = (every: string, last: string, broken: number, missing: number): string =>
  `Every link is checked every ${every}. ${last ? `Last check ${last}` : 'No check has run yet'}: ${counted(broken)} with a broken link, ${counted(missing)} with a missing link.`
