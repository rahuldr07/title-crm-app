import { describe, expect, it } from 'vitest'
import { checkFrom, countyFrom, kindLabel, linkFrom, linkTypesFrom } from '@/domain/counties/counties.map'
import type { WireCounty, WireLink } from '@/domain/counties/counties.api'
import type { LinkCheckConfig, LinkType } from '@/data/types'

const wireLink = (over: Partial<WireLink> = {}): WireLink => ({
  id: 'l1',
  county_id: 'c1',
  kind: 'recorder',
  url: 'https://recorder.example.gov',
  last_status: 'ok',
  status_since_at: null,
  last_checked_at: '2026-10-07T09:00:00Z',
  last_ms: 240,
  last_error: null,
  ...over,
})

const wireCounty = (links: WireLink[]): WireCounty => ({
  id: 'c1',
  state: 'TX',
  name: 'Travis',
  fips: null,
  index_start_year: 1985,
  notes: null,
  links,
})

describe('linkFrom', () => {
  it('carries status, check time, milliseconds and the server id', () => {
    expect(linkFrom(wireLink())).toEqual({
      u: 'https://recorder.example.gov',
      s: 'ok',
      id: 'l1',
      at: new Date('2026-10-07T09:00:00Z'),
      ms: 240,
    })
  })

  it('names the server status the screens call auth', () => {
    expect(linkFrom(wireLink({ last_status: 'login_required' })).s).toBe('auth')
  })

  it('keeps the error and when a failing link began failing', () => {
    const l = linkFrom(
      wireLink({ last_status: 'broken', last_error: 'internal address', status_since_at: '2026-10-05T00:00:00Z', last_ms: null }),
    )
    expect(l.s).toBe('broken')
    expect(l.err).toBe('internal address')
    expect(l.since).toEqual(new Date('2026-10-05T00:00:00Z'))
    expect(l.ms).toBeUndefined()
  })

  it('does not date a working link as failing', () => {
    expect(linkFrom(wireLink({ status_since_at: '2026-10-05T00:00:00Z' })).since).toBeUndefined()
  })

  it('reads an empty address as no link on file', () => {
    expect(linkFrom(wireLink({ url: null, last_status: 'unchecked' }))).toEqual({ u: '', s: 'none', id: 'l1' })
    expect(linkFrom(wireLink({ url: '  ' })).s).toBe('none')
  })

  it('reads a never-checked link as unchecked', () => {
    const l = linkFrom(wireLink({ last_status: 'unchecked', last_checked_at: null, last_ms: null }))
    expect(l.s).toBe('unchecked')
    expect(l.at).toBeUndefined()
  })
})

describe('countyFrom', () => {
  it('maps to the screen shape keyed by link kind', () => {
    const c = countyFrom(wireCounty([wireLink(), wireLink({ id: 'l2', kind: 'tax', last_status: 'broken' })]))
    expect(c.id).toBe('c1')
    expect(c.n).toBe('Travis')
    expect(c.st).toBe('TX')
    expect(c.idx).toBe(1985)
    expect(Object.keys(c.links)).toEqual(['recorder', 'tax'])
    expect(c.links.tax?.s).toBe('broken')
  })

  it('keeps a missing index year as null', () => {
    expect(countyFrom({ ...wireCounty([]), index_start_year: null }).idx).toBeNull()
  })
})

describe('checkFrom', () => {
  const prev: LinkCheckConfig = { every: 3, last: new Date(2026, 7, 1), running: false, notify: 'admins' }

  it('takes the latest check time and the nightly cadence', () => {
    const c = checkFrom({ last_checked_at: '2026-10-07T09:00:00Z' }, prev)
    expect(c.last).toEqual(new Date('2026-10-07T09:00:00Z'))
    expect(c.every).toBe(1)
    expect(c.notify).toBe('admins')
  })

  it('has no last check before one has run', () => {
    expect(checkFrom({ last_checked_at: null }, prev).last).toBeNull()
  })
})

describe('linkTypesFrom', () => {
  const held: LinkType[] = [{ k: 'recorder', n: 'Recorder', req: true, note: 'x' }]

  it('adds a kind the server holds that the catalogue does not', () => {
    const counties = [countyFrom(wireCounty([wireLink(), wireLink({ id: 'l3', kind: 'gis_map' })]))]
    expect(linkTypesFrom(held, counties).map((t) => [t.k, t.n])).toEqual([
      ['recorder', 'Recorder'],
      ['gis_map', 'Gis map'],
    ])
  })

  it('leaves the catalogue alone when every kind is known', () => {
    expect(linkTypesFrom(held, [countyFrom(wireCounty([wireLink()]))])).toEqual(held)
  })

  it('labels a kind from its key', () => {
    expect(kindLabel('title_plant')).toBe('Title plant')
  })
})
