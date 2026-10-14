import { describe, expect, it } from 'vitest'
import { istDue, linesOf, previewView } from '@/domain/orders/orderPreview.map'
import type { WirePreview } from '@/domain/orders/orderPreview.api'

const who = (stage: string, name: string | null, over: object = {}) => ({
  stage,
  placed: name !== null,
  account_id: name ? `a-${name}` : null,
  name,
  day: name ? '2026-08-03' : null,
  reason: name ? 'lightest load' : null,
  cause: name ? null : 'no_candidate',
  detail: name ? null : 'Nobody in the department',
  trace: [],
  ...over,
})

const wire = (over: Partial<WirePreview> = {}): WirePreview => ({
  received_at: '2026-08-03T14:00:00Z',
  tier: 'priority',
  promise_hours: 24,
  turnaround_hours: 12,
  due_at: '2026-08-04T02:00:00Z',
  due_client: '2026-08-03T22:00:00-04:00',
  client_zone: 'America/New_York',
  due_staff: '2026-08-04T07:30:00+05:30',
  staff_zone: 'Asia/Kolkata',
  pricing: { fee: '34.00', breakdown: { base: '30.00', surcharge: '4.00', total: '34.00' } },
  checkpoints: {},
  assignees: [who('search', 'Sam'), who('search_qc', null)],
  first_assignee: who('search', 'Sam'),
  county: {
    county_id: 'k1',
    state: 'NY',
    name: 'Albany',
    exists: true,
    links: [
      { kind: 'recorder', url: 'https://x', health: 'ok', last_checked_at: null },
      { kind: 'tax', url: 'https://y', health: 'login_required', last_checked_at: null },
      { kind: 'gis', url: null, health: 'unchecked', last_checked_at: null },
    ],
    failing: 1,
    healthy: false,
  },
  ...over,
})

describe('previewView', () => {
  it('reads the due instant as the Eastern wall clock and in India time', () => {
    const v = previewView(wire(), (s) => s)
    expect([v.dueEt.getDate(), v.dueEt.getHours()]).toEqual([3, 22])
    expect(v.dueIst).toContain('7:30')
    expect(istDue('2026-08-04T02:00:00Z')).toMatch(/7:30 AM$/)
  })

  it('lists the price build-up with the surcharge only when there is one', () => {
    expect(linesOf(wire()).map((l) => [l.label, l.amount])).toEqual([
      ['Rate card', '30.00'],
      ['Priority surcharge', '4.00'],
      ['Total', '34.00'],
    ])
    const flat = wire({ tier: 'standard', pricing: { fee: '30.00', breakdown: { base: '30.00', surcharge: '0.00' } } })
    expect(linesOf(flat).map((l) => l.label)).toEqual(['Rate card', 'Total'])
  })

  it('has no fee and no lines when the server hid the price', () => {
    const v = previewView(wire({ pricing: null }), (s) => s)
    expect(v.fee).toBeNull()
    expect(v.lines).toEqual([])
  })

  it('names who would take each stage and why one cannot be placed', () => {
    const v = previewView(wire(), (s) => s.toUpperCase())
    expect(v.who).toEqual([
      { stage: 'SEARCH', name: 'Sam', why: 'lightest load' },
      { stage: 'SEARCH QC', name: null, why: 'Nobody in the department' },
    ])
    expect(v.unplaced).toBe(1)
  })

  it('maps county link health and marks a link with no address as not on file', () => {
    const c = previewView(wire(), (s) => s).county
    expect(c?.links).toEqual([
      { kind: 'recorder', status: 'ok' },
      { kind: 'tax', status: 'auth' },
      { kind: 'gis', status: 'none' },
    ])
    expect(c?.healthy).toBe(false)
    expect(previewView(wire({ county: null }), (s) => s).county).toBeNull()
  })
})
