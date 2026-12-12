import { describe, expect, it } from 'vitest'
import type { WireDraft } from '@/domain/intake/intake.api'
import { seedDrafts } from '@/domain/intake/seedDrafts'
import { seedWaiting } from '@/domain/intake/seedWaiting'
import { chipOf, problemsOf, queueOf, rowsOf, type Names } from '@/domain/intake/takeIn'

const AT = new Date('2026-08-03T12:00:00Z')
const names: Names = { client: (id) => id, code: (id) => id, product: (id) => id, county: (id) => id }
const seeded = seedDrafts(AT)
const byId = (id: string): WireDraft => {
  const found = seeded.find((d) => d.id === id)
  if (!found) throw new Error(`no seed draft ${id}`)
  return found
}
const [clean, conflict, fax, revision, kept] = ['seed-hw-0981', 'seed-bw-11852', 'seed-ks-7714', 'seed-mgr-2345', 'seed-mgr-2254'].map(byId) as [WireDraft, WireDraft, WireDraft, WireDraft, WireDraft]

describe('a draft in the Order inbox', () => {
  it('keeps the fixed row order and leaves a blank lender and buyers empty', () => {
    const rows = rowsOf(conflict, names)
    expect(rows.map((r) => r.key)).toEqual(['client', 'file', 'product', 'due', 'address', 'county', 'parcel', 'sellers', 'buyers', 'lender'])
    expect(rows.find((r) => r.key === 'lender')).toMatchObject({ value: null, state: 'none' })
    expect(rowsOf(fax, names).find((r) => r.key === 'buyers')).toMatchObject({ value: null, state: 'none' })
  })

  it('counts what is left to check on each seed draft', () => {
    expect([clean, conflict, fax, revision].map((d) => problemsOf(rowsOf(d, names)).length)).toEqual([0, 2, 3, 0])
    expect(problemsOf(rowsOf(conflict, names))).toEqual(['product', 'parcel'])
  })

  it('offers both answers of a conflict and the deed for a missing parcel', () => {
    const rows = rowsOf(conflict, names)
    expect(rows.find((r) => r.key === 'product')?.options.map((o) => [o.value, o.from, o.change])).toEqual([
      ['COS', 'form', { product_id: 'COS' }],
      ['TOS', 'email', { product_id: 'TOS' }],
    ])
    expect(rows.find((r) => r.key === 'parcel')?.options.map((o) => [o.value, o.from, o.target.document])).toEqual([['ED-05-077.00-01-12.00', 'other', 'seed-bw-11852-deed']])
  })

  it('shows the legal description only when it needs checking', () => {
    expect(rowsOf(clean, names).some((r) => r.key === 'legal')).toBe(false)
    const unsure = { ...clean, readings: { ...clean.readings, legal_description: { state: 'unsure' as const, source: null, options: [], by: 'claude' as const } } }
    expect(rowsOf(unsure, names).at(-1)).toMatchObject({ key: 'legal', state: 'unsure' })
  })

  it('words the chip for each state', () => {
    expect([clean, conflict, fax, revision, kept].map((d) => chipOf(d).text)).toEqual(['Ready', '2 to check', 'Hard to read · 3 to check', 'Looks like 4192345-1', 'Done · 4192254-2'])
    expect(chipOf({ ...clean, reading: 'reading' }).text).toBe('Still reading')
    expect(chipOf({ ...clean, status: 'dismissed' })).toEqual({ text: 'Dismissed', tone: 'n' })
  })

  it('puts rush first, then the oldest', () => {
    expect(queueOf([revision, fax, conflict, clean]).map((d) => d.id)).toEqual(['seed-hw-0981', 'seed-bw-11852', 'seed-ks-7714', 'seed-mgr-2345'])
  })

  it('counts the seed drafts still waiting without loading them', () => {
    expect(seedWaiting({})).toBe(7)
    expect(seedWaiting({ 'seed-hw-0981': { order: '4192401-1' }, 'seed-ks-7714': { dismissed: 'Duplicate' }, 'seed-bw-11852': 'kept' })).toBe(5)
  })
})
