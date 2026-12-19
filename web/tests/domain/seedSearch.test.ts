import { beforeAll, describe, expect, it, vi } from 'vitest'
import { STAFF } from '@/data/people'
import type { Person } from '@/data/types'
import { statusCode } from '@/domain/clients/clients.map'
import { currentStatuses } from '@/domain/company/statuses'
import { change } from '@/domain/orders/orders'
import { readWords } from '@/domain/search/searchWords'
import { seedSearch } from '@/domain/search/seedSearch'
import { leaveSeen, totalOf, type SeedScope } from '@/domain/search/search'
import { exactOf } from '@/app/search/merge'
import { localGroups } from '@/app/search/localSearch'
import { now } from '@/shared/lib/clock'
import { setStaffZone } from '@/shared/lib/ist'
import { must } from './must'

vi.hoisted(() => {
  process.env.TZ = 'Asia/Kolkata'
})

const person = (id: string): Person => must(STAFF.find((s) => s.id === id), `the seeded person "${id}"`)

const ADMIN = person('hw')
const STAFF_MEMBER = person('us')

const EVERYTHING: SeedScope = { person: () => true, clients: true, prospects: true, invoices: true, leaveToday: () => true }
const NO_PRICING: SeedScope = { ...EVERYTHING, invoices: false }

const ACCOUNT = { server: false, resettable: false, switchable: false }

const GARZA = 'garza'
const EXACT = '4192345-1'
const IDENTIFIER = '4192345'
const PARCEL_RUN = '23014118'
const PARCEL_SPACED = '23-014'
const FUZZY = 'vandarbilt'
const RUSH_TODAY = 'rush due today'
const HOLDER_LATE = '@jp late'
const LATE_MARK = 'late mark'
const RECEIVED = 'that rush order from mgr last saturday'
const PRUITT = 'pruitt rush'
const OTHERS_ORDER = '4192361'
const PAY = 'uma salary'

const stages = () => currentStatuses().map(([key, [name]]) => ({ key, code: statusCode(key), name }))

const readOf = (text: string) => readWords(text, stages(), now())

const find = (text: string, viewer: Person = ADMIN, scope: SeedScope = EVERYTHING) => seedSearch(readOf(text), viewer, now(), scope)

const numbers = (text: string, viewer?: Person): string[] => find(text, viewer).orders?.hits.map((h) => h.number) ?? []

beforeAll(() => setStaffZone('Asia/Kolkata'))

describe('the seed search finds what the server finds', () => {
  it('finds an order by a buyer or a seller, and says which', () => {
    const found = find(GARZA)
    expect(found.orders?.hits.map((h) => [h.number, h.why.map((w) => `${w.label}: ${w.value}`)])).toEqual([
      ['4192033-2', ['Buyer: Rosa Garza, Martin Garza']],
      ['4192337-1', ['Seller: Ray Garza']],
    ])
  })

  it('puts the order whose number was typed in full first, and Enter opens only that one', () => {
    const exact = find(EXACT)
    expect(exact.orders?.hits[0]).toMatchObject({ number: '4192345-1', strength: 5 })
    expect(exactOf(exact)).toBe('/orders/4192345-1')
    const part = find(IDENTIFIER)
    expect(part.orders?.hits[0]).toMatchObject({ number: '4192345-1', strength: 4 })
    expect(exactOf(part)).toBeNull()
  })

  it('finds a parcel typed without or with its punctuation, and names the parcel', () => {
    for (const text of [PARCEL_RUN, PARCEL_SPACED, '23.014.118', '23-014-118.000']) {
      const hit = find(text).orders?.hits[0]
      expect(hit?.number).toBe('4192254-2')
      expect(hit?.why).toEqual([{ label: 'Parcel', value: '23-014-118.000', whole: true }])
    }
  })

  it('reads a leading zero and a number typed without its dash as the same order', () => {
    expect(numbers('04192345-1')).toEqual(['4192345-1'])
    expect(numbers('41923451')).toEqual(['4192345-1'])
    expect(numbers('KILL120045')).toEqual(['4192345-1'])
    expect(numbers('kill-12-0045')).toEqual(['4192345-1'])
  })

  it('matches no identifier from a two-digit text', () => {
    const strengths = find('14').orders?.hits.map((h) => h.strength) ?? []
    expect(strengths.every((s) => s < 4)).toBe(true)
  })

  it('reads a misspelt name as the one stored and says so', () => {
    const found = find(FUZZY)
    expect(found.corrected).toEqual([{ typed: 'vandarbilt', read: 'vanderbilt' }])
    expect(found.orders?.hits.map((h) => [h.number, h.why.map((w) => `${w.label}: ${w.value}`)])).toEqual([['4192401-1', ['Buyer: Vanderbilt Farms LLC']]])
    expect(found.clients?.hits.map((h) => [h.label, h.hint])).toEqual([['Vanderbilt American Title', 'Prospect']])
  })

  it('announces no correction when the word as typed finds something', () => {
    expect(find('vanderbilt').corrected).toEqual([])
    expect(find(GARZA).corrected).toEqual([])
  })

  it('reads rush due today as two chips and finds the order that is both', () => {
    const r = readOf(RUSH_TODAY)
    expect(r.chips.map((c) => c.label)).toEqual(['Rush', 'Due today'])
    expect(numbers(RUSH_TODAY)).toEqual(['4192337-1'])
  })

  it('reads @jp late as the holder and Late, and finds the late order jp holds', () => {
    const r = readOf(HOLDER_LATE)
    expect(r.chips.map((c) => c.label)).toEqual(['With Jp', 'Late'])
    const found = find(HOLDER_LATE)
    expect(found.holder).toEqual({ id: 'jr', name: 'JP Ramesh' })
    expect(found.orders?.hits.map((h) => h.number)).toEqual(['4192033-2'])
  })

  it('shows no orders for a holder nobody is called', () => {
    const found = find('@nobodyhere')
    expect(found.holder).toBeNull()
    expect(found.orders?.total).toBe(0)
  })

  it('reads a day word as the day an order came in', () => {
    const r = readOf(RECEIVED)
    expect(r.chips.map((c) => c.label)).toEqual(['Rush', 'Received Sat 1 Aug'])
    expect(r.rest).toBe('mgr')
    expect(numbers(RECEIVED)).toEqual(['4192410-1'])
  })

  it('finds no order for a rush word beside a name that has none, and the name alone has one', () => {
    expect(find(PRUITT).orders?.total).toBe(0)
    expect(find('pruitt').orders?.hits.map((h) => [h.number, h.why.map((w) => `${w.label}: ${w.value}`)])).toEqual([['4192361-1', ['Buyer: Dale Pruitt']]])
  })

  it('searches the whole text for people, never the chips left over', () => {
    const found = find(PAY)
    expect(readOf(PAY)).toMatchObject({ q: 'uma', sensitive: true })
    expect(found.people?.hits.map((h) => h.label).sort()).toEqual(['Uma Reddy', 'Uma Sankar'])
    expect(found.orders?.total).toBe(0)
  })
})

describe('a word that is also a filter word', () => {
  it('finds no order for late mark, and finds the setting it names', () => {
    const r = readOf(LATE_MARK)
    expect(r.chips.map((c) => c.label)).toEqual(['Late'])
    expect(find(LATE_MARK).orders?.total).toBe(0)
    const settings = localGroups(ADMIN, LATE_MARK, ACCOUNT).find((g) => g.heading === 'Settings')
    expect(settings?.items.map((i) => i.label)).toEqual(['Attendance rules and locations'])
  })
})

describe('a name typed differently from how it is stored', () => {
  const edit = (buyers: string) => change('4192254-2', (w) => ({ ...w, edits: { ...w.edits, bw: buyers } }))

  it('finds a buyer by what was edited in, however the apostrophe or hyphen was typed', () => {
    edit('Margaret O’Donnell; Anita R. Desai-Kapoor; Estate of Harold Finch')
    for (const text of ["o'donnell", 'odonnell', 'O’Donnell', 'desai', 'kapoor', 'estate']) expect(numbers(text), text).toEqual(['4192254-2'])
    expect(find('odonnell').orders?.hits[0]?.why).toEqual([{ label: 'Buyer', value: 'Margaret O’Donnell', whole: false }])
  })

  it('no longer finds the buyer the order started with', () => {
    edit('Margaret O’Donnell')
    expect(numbers('lee')).toEqual([])
  })

  it('finds an order by a parcel that was edited, and names the new value', () => {
    change('4192254-2', (w) => ({ ...w, edits: { ...w.edits, pi: '12-034-567-000' } }))
    for (const text of ['12034567', '12-034', '12.034.567']) {
      const hit = find(text).orders?.hits[0]
      expect(hit?.number, text).toBe('4192254-2')
      expect(hit?.why).toEqual([{ label: 'Parcel', value: '12-034-567-000', whole: true }])
    }
    expect(numbers('23014118')).toEqual([])
  })
})

describe('who may see what', () => {
  it('lets a staff member find an order someone else holds', () => {
    const hit = find(OTHERS_ORDER, STAFF_MEMBER).orders?.hits[0]
    expect(hit).toMatchObject({ number: '4192361-1' })
    expect(hit?.sub).not.toContain('Uma')
    expect(find(OTHERS_ORDER, ADMIN).orders?.hits[0]).toMatchObject({ number: '4192361-1' })
  })

  it('sends no invoices to someone without pricing, and sends them to someone with it', () => {
    expect(find('garza', ADMIN, NO_PRICING).invoices).toBeNull()
    expect(find('garza', ADMIN, EVERYTHING).invoices).not.toBeNull()
    expect(totalOf(find('garza', ADMIN, NO_PRICING))).toBe(find('garza', ADMIN, EVERYTHING).orders?.total)
  })

  it('sends no clients or prospects to someone who may not see them', () => {
    const found = find(FUZZY, ADMIN, { ...EVERYTHING, clients: false, prospects: false })
    expect(found.clients).toBeNull()
  })

  it('says someone is on leave today only to someone who may know', () => {
    const sub = (scope: SeedScope) => find('satheesh', ADMIN, scope).people?.hits[0]?.sub
    expect(sub(EVERYTHING)).toContain('On leave today')
    expect(sub({ ...EVERYTHING, leaveToday: () => false })).not.toContain('On leave today')
  })

  it('keeps leave to the viewer’s own departments when they may only approve it', () => {
    const may = leaveSeen(STAFF_MEMBER, (k) => k === 'leave.approve')
    expect(may(STAFF_MEMBER)).toBe(true)
    expect(may({ id: 'other', dep: ['nowhere'] })).toBe(false)
    expect(leaveSeen(STAFF_MEMBER, (k) => k === 'leave.view')({ id: 'other', dep: ['nowhere'] })).toBe(true)
    expect(find('uma', ADMIN, EVERYTHING).people?.hits.every((h) => h.account === h.key.split('/')[2])).toBe(true)
  })
})
