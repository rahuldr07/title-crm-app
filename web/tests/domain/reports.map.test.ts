import { describe, expect, it } from 'vitest'
import { alertFrom, loadText, navCountsFrom, onTimeView, pctText, pipelineOf } from '@/domain/reports/reports.map'
import { alerts } from '@/domain/alerts/alerts'
import { currentReportsBook, leaveServerReports, setServerReports } from '@/domain/reports/reportsBook'
import { navBadge } from '@/app/badges'
import type { WireAlert, WireDashboard } from '@/domain/reports/reports.api'

const alert = (over: Partial<WireAlert>): WireAlert => ({ kind: 'past_due', severity: 'bad', count: 2, names: [], target: 'orders', ...over })

describe('on time', () => {
  it('turns basis points into a percentage and a gap to the target', () => {
    const v = onTimeView({ delivered: 50, late: 2, rate_bps: 9600, target_bps: 9800, meets_target: false })
    expect(v.pct).toBe(96)
    expect(v.target).toBe(98)
    expect(v.gap).toBeCloseTo(-2)
    expect(pctText(v.pct)).toBe('96.0%')
  })

  it('states no percentage when nothing was delivered', () => {
    const v = onTimeView({ delivered: 0, late: 0, rate_bps: null, target_bps: 9800, meets_target: null })
    expect(v.pct).toBeNull()
    expect(v.gap).toBeNull()
    expect(pctText(v.pct)).toBe('—')
  })
})

describe('alerts from the server', () => {
  it('words a past-due count with the right plural', () => {
    expect(alertFrom(alert({ count: 1 })).t).toBe('1 order past due')
    expect(alertFrom(alert({ count: 3 })).t).toBe('3 orders past due')
  })

  it('names up to three counties and says others', () => {
    const a = alertFrom(alert({ kind: 'broken_links', count: 5, names: ['A', 'B', 'C', 'D'], target: 'linkcheck', last_checked_at: '2026-10-14T07:57:27Z' }))
    expect(a.t).toBe('5 county links not working')
    expect(a.d).toContain('A, B, C and others')
    expect(a.d).toContain('IST')
    expect(a.go).toBe('linkcheck')
  })

  it('says a check that never ran has not run', () => {
    expect(alertFrom(alert({ kind: 'broken_links', count: 1, names: ['A'], target: 'linkcheck' })).d).toContain('not yet run')
  })

  it('keeps the server severity', () => {
    expect(alertFrom(alert({ kind: 'follow_up', severity: 'warn', count: 1, target: 'leads' })).sev).toBe('warn')
  })

  it('replaces the seed alerts while the server answers, and shows none when it says none', () => {
    setServerReports({ dashboard: null, alerts: [], badges: null, loading: false, caps: { dashboard: true, orders: true, badges: true, priced: false }, unread: [] })
    expect(alerts()).toEqual([])
    setServerReports({ dashboard: null, alerts: [alert({})], badges: null, loading: false, caps: currentReportsBook().caps, unread: [] })
    expect(alerts().map((a) => a.k)).toEqual(['past-due'])
    leaveServerReports()
  })
})

describe('sidebar badges', () => {
  it('reads absent server counts as zero, so no badge shows', () => {
    const counts = navCountsFrom({ past_due: null, follow_ups: null, broken_links: 3, unbilled: null })
    expect(navBadge('/dash', counts)).toBe(0)
    expect(navBadge('/counties', counts)).toBe(3)
  })

  it('puts each count on the item that holds its screen', () => {
    const seed = { overdue: 0, followUps: 0, brokenLinks: 5 }
    expect(navBadge('/team', { ...seed, exceptions: 3 })).toBe(3)
    expect(navBadge('/team', { ...seed, team: 2, exceptions: 3 })).toBe(2)
    expect(navBadge('/team', seed)).toBe(0)
    expect(navBadge('/dash', { ...seed, overdue: 5 })).toBe(5)
    expect(navBadge('/approvals', { ...seed, approvals: 4 })).toBe(4)
    expect(navBadge('/orders', seed)).toBe(0)
  })

  it('puts the server follow-up count on Clients', () => {
    expect(navBadge('/clients', navCountsFrom({ past_due: 0, follow_ups: 4, broken_links: 0, unbilled: 0 }))).toBe(4)
  })
})

describe('dashboard helpers', () => {
  it('maps open orders by status', () => {
    const d = { open_by_status: [{ status: 'search', count: 3 }, { status: 'hold', count: 1 }] } as WireDashboard
    expect(pipelineOf(d)).toEqual({ search: 3, hold: 1 })
  })

  it('says who is missing from a department with work waiting', () => {
    expect(loadText(4, 0)).toBe('4 orders waiting and nobody placed')
    expect(loadText(0, 0)).toBe('no one placed, nothing waiting')
    expect(loadText(2, 1)).toBe('2 orders across 1 person')
    expect(loadText(2, 3)).toBe('2 orders across 3 people')
  })
})
