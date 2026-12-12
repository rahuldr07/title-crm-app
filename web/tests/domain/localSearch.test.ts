import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { actionOf, homeGroups, localGroups, rememberedOf, RESET_DEMO, type PaletteAccount } from '@/app/search/localSearch'
import { STAFF } from '@/data/people'
import type { Person } from '@/data/types'
import { recentsOf, remember } from '@/domain/search/recents'
import { setAppearance } from '@/shared/lib/appearance'
import { must } from './must'

const person = (id: string): Person => must(STAFF.find((s) => s.id === id), `the seeded person "${id}"`)

const ADMIN = person('hw')
const LEAD = person('sk')
const STAFF_MEMBER = person('us')

const OFFLINE: PaletteAccount = { server: false, resettable: false, switchable: false }
const ACCOUNT: PaletteAccount = { server: true, resettable: true, switchable: true }

const kept = (): void => {
  const saved = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) })
}

afterEach(() => vi.unstubAllGlobals())

const labels = (p: Person, q: string, heading: string, account = OFFLINE): string[] => localGroups(p, q, account).find((g) => g.heading === heading)?.items.map((i) => i.label) ?? []

describe('the search box offers things to do', () => {
  it('finds an action by what it does', () => {
    expect(labels(ADMIN, 'new ord', 'Things you can do')).toEqual(['New order'])
    expect(labels(STAFF_MEMBER, 'leave', 'Things you can do')).toEqual(['Apply for leave'])
    expect(labels(STAFF_MEMBER, 'day off', 'Things you can do')).toEqual(['Apply for leave'])
  })

  it('offers each action only behind the permission its screen checks', () => {
    expect(labels(ADMIN, 'add', 'Things you can do')).toEqual(expect.arrayContaining(['Add prospect', 'Add a person']))
    expect(labels(LEAD, 'new order', 'Things you can do')).toContain('New order')
    expect(labels(LEAD, 'add prospect', 'Things you can do')).toEqual([])
    expect(labels(LEAD, 'add a person', 'Things you can do')).toEqual([])
    expect(labels(STAFF_MEMBER, 'new order', 'Things you can do')).toEqual([])
  })

  it('turns a picked action into where it goes', () => {
    const pick = localGroups(ADMIN, 'new order', OFFLINE).flatMap((g) => g.items).find((i) => i.label === 'New order')
    expect(actionOf(pick?.key ?? '')).toEqual({ to: '/orders/new' })
    expect(actionOf('act:leave')).toEqual({ to: '/me/time', search: { apply: 'leave' } })
  })

  it('turns a picked part and a picked setting into where they go', () => {
    expect(actionOf('part:/orders:inbox')).toEqual({ to: '/orders', search: { part: 'inbox' } })
    expect(actionOf('set:roles')).toEqual({ to: '/settings/$section', params: { section: 'roles' } })
    expect(actionOf('/orders?tier=rush')).toEqual({ to: '/orders', search: { tier: 'rush' } })
    expect(actionOf('/orders/4192345-1')).toBeUndefined()
  })
})

describe('the search box finds settings and account actions', () => {
  it('finds the settings sections for someone who may open them, and by everyday words', () => {
    expect(labels(ADMIN, 'roles', 'Settings')).toContain('Roles and access')
    expect(labels(ADMIN, 'turnaround', 'Settings')).toEqual(['Delivery time targets'])
    expect(labels(ADMIN, 'setup', 'Settings')).toEqual(['Setup checklist'])
    expect(labels(ADMIN, 'late mark', 'Settings')).toEqual(['Attendance rules and locations'])
    setAppearance({ ui: 'main' })
    expect(labels(ADMIN, 'turnaround', 'Settings')).toEqual(['SLA and turnaround'])
    expect(labels(ADMIN, 'late mark', 'Settings')).toEqual(['Attendance rules and sites'])
    setAppearance({ ui: 'reference' })
  })

  it('keeps the company settings from someone they would refuse', () => {
    expect(labels(LEAD, 'roles', 'Settings')).toEqual([])
    expect(labels(STAFF_MEMBER, 'setup', 'Settings')).toEqual([])
  })

  it('still finds a rule that applies to everyone, locked, for someone who may not change it', () => {
    const rules = localGroups(STAFF_MEMBER, 'late mark', OFFLINE).find((g) => g.heading === 'Settings')?.items
    expect(rules).toMatchObject([{ label: 'Attendance rules and locations', locked: true, hint: 'Set by your admin' }])
  })

  it('finds security, the demo reset and signing out, each only where the account menu offers it', () => {
    expect(labels(STAFF_MEMBER, 'security', 'Things you can do', ACCOUNT)).toEqual(['Sign-in and security'])
    expect(labels(STAFF_MEMBER, 'security', 'Things you can do')).toEqual([])
    expect(labels(STAFF_MEMBER, 'reset', 'Things you can do', ACCOUNT)).toEqual(['Reset demo data'])
    expect(labels(STAFF_MEMBER, 'sign out', 'Things you can do', ACCOUNT)).toEqual(['Sign out or switch person'])
    expect(labels(STAFF_MEMBER, 'sign out', 'Things you can do')).toEqual(['Sign out'])
    expect(localGroups(STAFF_MEMBER, 'reset', ACCOUNT)[0]?.items[0]?.key).toBe(RESET_DEMO)
  })

  it('finds a page by its name and not for filler words alone', () => {
    expect(labels(ADMIN, 'counties', 'Pages')).toContain('Counties')
    expect(localGroups(ADMIN, 'the', OFFLINE)).toEqual([])
    expect(localGroups(undefined, 'counties', OFFLINE)).toEqual([])
  })
})

describe('the box before anything is typed', () => {
  beforeEach(kept)

  it('offers the everyday actions, and not the account ones', () => {
    const groups = homeGroups(ADMIN, [], [], [])
    expect(groups.map((g) => g.heading)).toEqual(['Often used'])
    expect(groups[0]?.items.map((i) => i.label)).toEqual(['Apply for leave', 'Check in or out'])
  })

  it('lists the desk first, then what was opened lately, and keeps only what the person may open', () => {
    const recents = [
      { key: '/orders/4192345-1', label: '4192345-1' },
      { key: '/counties', label: 'Counties' },
      { key: 'set:roles', label: 'Roles and access' },
      { key: '/nowhere', label: 'Nowhere' },
    ]
    const desk = [{ key: '/orders/A', label: 'A', hint: 'Order' }]
    const groups = homeGroups(STAFF_MEMBER, recents, desk, [])
    expect(groups.map((g) => g.heading)).toEqual(['On your desk now', 'Opened lately', 'Often used'])
    expect(groups[1]?.items.map((i) => i.key)).toEqual(['/orders/4192345-1', '/counties'])
  })
})

describe('what the box remembers', () => {
  beforeEach(kept)

  it('keeps pages, settings and order numbers, and never an action or a name', () => {
    expect(rememberedOf({ key: '/orders/4192345-1', label: '4192345-1 · 12 Roast Meat Hill Rd', hint: 'Order' })).toEqual({ key: '/orders/4192345-1', label: '4192345-1' })
    expect(rememberedOf({ key: '/counties', label: 'Counties', hint: 'Reference', kind: 'page' } as never)).toEqual({ key: '/counties', label: 'Counties' })
    expect(rememberedOf({ key: 'set:roles', label: 'Roles and access', hint: 'Settings', kind: 'setting' } as never)).toEqual({ key: 'set:roles', label: 'Roles and access' })
    expect(rememberedOf({ key: 'act:order', label: 'New order', hint: 'Orders', kind: 'do' } as never)).toBeUndefined()
    expect(rememberedOf({ key: '/people/us', label: 'Uma Sankar', hint: 'Person' })).toBeUndefined()
    expect(rememberedOf({ key: '/orders/new', label: 'New order', hint: 'Orders' })).toBeUndefined()
  })

  it('keeps the latest first, once each, for each person apart', () => {
    remember('hw', { key: '/counties', label: 'Counties' })
    remember('hw', { key: '/orders/A', label: 'A' })
    remember('hw', { key: '/counties', label: 'Counties' })
    remember('us', { key: '/orders/B', label: 'B' })
    expect(recentsOf('hw').map((r) => r.key)).toEqual(['/counties', '/orders/A'])
    expect(recentsOf('us').map((r) => r.key)).toEqual(['/orders/B'])
  })

  it('keeps no more than twenty, and reads damage as nothing remembered', () => {
    for (let i = 0; i < 25; i++) remember('hw', { key: `/orders/${i}`, label: `${i}` })
    expect(recentsOf('hw')).toHaveLength(20)
    expect(recentsOf('hw')[0]?.key).toBe('/orders/24')
    localStorage.setItem('titlecrm.recent.xx', '{"not":"a list"}')
    expect(recentsOf('xx')).toEqual([])
  })
})
