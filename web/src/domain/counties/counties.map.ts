import type { County, CountyLink, LinkCheckConfig, LinkStatus, LinkType } from '@/data/types'
import type { WireCounty, WireLink, WireLinkChecks } from './counties.api'

const STATUS: Record<WireLink['last_status'], LinkStatus> = {
  unchecked: 'unchecked',
  ok: 'ok',
  broken: 'broken',
  moved: 'moved',
  login_required: 'auth',
  slow: 'slow',
}

const FAILING: ReadonlySet<LinkStatus> = new Set(['broken', 'moved', 'auth', 'slow'])

const SERVER_CHECK_EVERY_DAYS = 1

export function linkFrom(w: WireLink): CountyLink {
  const u = w.url?.trim() ?? ''
  const s: LinkStatus = u ? STATUS[w.last_status] : 'none'
  const link: CountyLink = { u, s, id: w.id }
  if (!u) return link
  if (w.last_error) link.err = w.last_error
  if (FAILING.has(s) && w.status_since_at) link.since = new Date(w.status_since_at)
  if (w.last_checked_at) link.at = new Date(w.last_checked_at)
  if (w.last_ms !== null) link.ms = w.last_ms
  return link
}

export function countyFrom(w: WireCounty): County {
  return {
    id: w.id,
    n: w.name,
    st: w.state,
    idx: w.index_start_year,
    links: Object.fromEntries(w.links.map((l) => [l.kind, linkFrom(l)])),
  }
}

export function checkFrom(w: WireLinkChecks, prev: LinkCheckConfig): LinkCheckConfig {
  return {
    ...prev,
    every: SERVER_CHECK_EVERY_DAYS,
    last: w.last_checked_at ? new Date(w.last_checked_at) : null,
  }
}

export const kindLabel = (k: string): string =>
  k.charAt(0).toUpperCase() + k.slice(1).replace(/_/g, ' ')

export function linkTypesFrom(held: readonly LinkType[], counties: readonly County[]): LinkType[] {
  const known = new Set(held.map((t) => t.k))
  const extra: LinkType[] = []
  for (const c of counties) {
    for (const k of Object.keys(c.links)) {
      if (known.has(k)) continue
      known.add(k)
      extra.push({ k, n: kindLabel(k), req: false, note: '' })
    }
  }
  return extra.length ? [...held, ...extra] : [...held]
}
