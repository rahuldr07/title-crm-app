import { describe, expect, it } from 'vitest'
import { DEPTLIST, RULES } from '@/data/org'
import { PRODUCTS, CLIENTS } from '@/data/catalog'
import type { Person } from '@/data/types'
import { board } from '@/domain/assignment/engine'
import { dayLoadOf } from '@/domain/orders/dayLoad'
import { allOrders, type EditedOrder } from '@/domain/orders/orders'
import { receivedOn } from '@/domain/orders/received'
import { currentStaff } from '@/domain/people/roster'
import { givenTree } from '@/features/production/assignment/server/given'
import { givenFlow } from '@/features/production/assignment/GivenFlow'
import { seedGiven, type SeedGivenInput } from '@/features/production/assignment/givenDay'
import { now } from '@/shared/lib/clock'
import { iso } from '@/shared/lib/format'

const DAY = '2026-08-03'

const person = (id: string, n: string, cap: number): Person => ({ id, n, cap } as Person)

const order = (id: string, a: Record<string, string>, over: Partial<EditedOrder> = {}): EditedOrder =>
  ({ id, cl: 'MGR', pr: 'COS', stt: 'search', a, recv: new Date(2026, 7, 3, 10, 0), due: new Date(2026, 7, 4, 10, 0), ...over }) as EditedOrder

const input = (over: Partial<SeedGivenInput> = {}): SeedGivenInput => ({
  day: DAY,
  zone: 'Asia/Kolkata',
  orders: [order('4193101-1', { Search: 'sam', 'Search QC': 'qa' }), order('4193102-1', { Search: 'sam' }, { recv: new Date(2026, 7, 3, 9, 0), tier: 'rush' })],
  plan: [
    { o: { id: '4193101-1' }, stage: 'Search', who: 'sam', trace: [{ r: 'r1', left: 4, note: '4 in Search' }, { r: 'r5', left: 3, note: 'LIEN typing group — 4 → 3' }, { r: 'r8', left: 1, note: 'Most room: 2 of 8 before this' }] },
    { o: { id: '4193101-1' }, stage: 'Search QC', who: 'tess', trace: [] },
  ],
  staff: [person('sam', 'Sam Iyer', 8), person('qa', 'Qadir Ali', 0), person('tess', 'Tess Rao', 6)],
  depts: DEPTLIST,
  rules: RULES,
  loads: { sam: { load: 9 } },
  clientName: (c) => (c === 'MGR' ? 'MGR Title' : c),
  productName: (p) => (p === 'COS' ? 'Current Owner Search' : p),
  stageName: (s) => s,
  levelOf: (id) => (id === 'sam' ? 'Senior' : null),
  ...over,
})

describe('the seed Given out day', () => {
  it('builds one row per placed stage with real names, in the order the work came in', () => {
    const data = seedGiven(input())
    expect(data.day).toBe(DAY)
    expect(data.rows.map((r) => [r.number, r.stage, r.person_name, r.department_name, r.department_order])).toEqual([
      ['4193102-1', 'search', 'Sam Iyer', 'Search', 0],
      ['4193101-1', 'search', 'Sam Iyer', 'Search', 0],
      ['4193101-1', 'search_qc', 'Qadir Ali', 'Search QC', 1],
    ])
    expect(data.rows[1]).toMatchObject({ client_name: 'MGR Title', product_name: 'Current Owner Search', tier: 'standard', department_id: 'search', placed_at: '2026-08-03T10:00:00+05:30', level_name: 'Senior' })
    expect(data.rows[0]?.tier).toBe('rush')
  })

  it('says a stage was placed by the rules, or by hand when the order now names someone else', () => {
    const [rush, first, qc] = seedGiven(input()).rows
    expect(first?.source).toBe('auto')
    expect(first?.reason).toBe('Most room: 2 of 8 before this')
    expect(first?.trace.map((t) => t.rule)).toEqual(['department', 'rule:LIEN typing group', 'emptiest'])
    expect(qc).toMatchObject({ source: 'manual', trace: [], reason: null })
    expect(rush).toMatchObject({ source: 'auto', trace: [], reason: null })
  })

  it('leaves out other days, canceled orders and people who are no longer on the roster', () => {
    const data = seedGiven(
      input({
        orders: [order('a', { Search: 'sam' }, { recv: new Date(2026, 7, 2, 10, 0) }), order('b', { Search: 'sam' }, { stt: 'canc' }), order('c', { Search: 'gone' })],
      }),
    )
    expect(data.rows).toEqual([])
    expect(data.people).toEqual([])
  })

  it('gives each person their load and target, and no target when none is set', () => {
    const { people } = seedGiven(input())
    expect(people).toEqual([
      { person_id: 'sam', staff_member_id: 'sam', person_name: 'Sam Iyer', level_name: 'Senior', count: 2, load: 9, target: 8 },
      { person_id: 'qa', staff_member_id: 'qa', person_name: 'Qadir Ali', level_name: null, count: 1, load: 1, target: null },
    ])
  })

  it('feeds the same tree, filters and counts the server day does', () => {
    const tree = givenTree(seedGiven(input()), '', 'all')
    expect(tree.counts).toEqual({ all: 3, rush: 1, over: 1, given: 0 })
    expect(tree.summary).toBe('3 stages · 2 people · 1 rush')
    expect(tree.stages[1]?.steps).toEqual(['Department: Search — 4 people', 'Rule “LIEN typing group” — 3 left', 'Picked: most room 2 of 8'])
    expect(givenTree(seedGiven(input()), 'qadir', 'all').flow).toEqual([{ client: 'MGR Title', dept: 'Search QC', personId: 'qa', person: 'Qadir Ali' }])
  })

  it('matches Today’s load on the bundled seed day', () => {
    const day = iso(now())
    const orders = allOrders()
    const staff = currentStaff()
    const loads = Object.fromEntries(staff.map((p) => [p.id, dayLoadOf(p, orders)]))
    const data = seedGiven({
      ...input(),
      day,
      orders: receivedOn(orders, day),
      plan: board().run.assigns,
      staff,
      loads,
      clientName: (c) => CLIENTS.find((x) => x.n === c)?.dn ?? c,
      productName: (p) => PRODUCTS.find((x) => x.id === p)?.n ?? p,
      levelOf: () => null,
    })
    expect(data.rows.length).toBeGreaterThan(0)
    for (const p of data.people) {
      const given = loads[p.person_id]?.items.filter((i) => i.stage !== 'Doc Req').length
      expect(p.count).toBe(given)
    }
    expect(data.rows.every((r) => r.source === 'auto' && r.trace.length > 0)).toBe(true)
  })
})

describe('the Reference flow chart', () => {
  it('keeps the six biggest clients, gives each its own colour and folds the rest into Others', () => {
    const rows = ['A', 'A', 'A', 'B', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((client, i) => ({ client, dept: i % 2 ? 'Typing' : 'Search', personId: `p${i % 3}`, person: `P${i % 3}` }))
    const flow = givenFlow(rows)
    expect(flow.columns[0].map((c) => [c.name, c.n])).toEqual([
      ['A', 3],
      ['B', 2],
      ['C', 1],
      ['D', 1],
      ['E', 1],
      ['F', 1],
      ['Others', 2],
    ])
    expect(new Set(flow.columns[0].slice(0, 6).map((c) => flow.colour.get(c.key))).size).toBe(6)
    expect(flow.colour.get('Others')).toBe('var(--placeholder)')
    const out = flow.links.filter((l) => flow.nodes[l.source]?.column === 0).reduce((n, l) => n + l.value, 0)
    const into = flow.links.filter((l) => flow.nodes[l.target]?.column === 2).reduce((n, l) => n + l.value, 0)
    expect([out, into]).toEqual([rows.length, rows.length])
    expect(flow.links.filter((l) => flow.nodes[l.source]?.column === 1).every((l) => l.stroke === flow.colour.get(l.client))).toBe(true)
  })
})
