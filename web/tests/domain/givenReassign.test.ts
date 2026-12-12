import { describe, expect, it } from 'vitest'
import { DEPTLIST, RULES } from '@/data/org'
import type { Person } from '@/data/types'
import { allOrders, orderAsEdited, orderById } from '@/domain/orders/orders'
import { setAssignee } from '@/domain/orders/orderWrites'
import { currentStaff } from '@/domain/people/roster'
import { givenChange } from '@/features/production/assignment/givenReassign'
import { seedGiven, seedStageOf } from '@/features/production/assignment/givenDay'
import { givenTree } from '@/features/production/assignment/server/given'
import { iso } from '@/shared/lib/format'
import type { TreeStage } from '@/shared/ui/AssignTree'
import { must } from './must'

const ADMIN = { id: 'hw', r: 'admin', n: 'Harry Whitfield' }

const row = (over: Partial<TreeStage> = {}): TreeStage => ({
  key: 'k',
  number: '4193101-1',
  client: 'MGR Title',
  product: 'Current Owner Search',
  tier: 'standard',
  deptKey: 'd',
  dept: 'Search',
  deptOrder: 0,
  personId: 'sam',
  when: null,
  reason: null,
  steps: [],
  orderId: '4193101-1',
  stage: 'search',
  ...over,
})

const open = must(allOrders().find((o) => !o.done && o.stt !== 'canc' && o.a.Search && o.a.Typing), 'an open seed order with Search and Typing held')

describe('reassigning a stage from Given out', () => {
  it('maps each wire stage back to the seed stage the orders table assigns', () => {
    expect(['search', 'search_qc', 'typing', 'typing_qc', 'rts'].map(seedStageOf)).toEqual(['Search', 'Search QC', 'Typing', 'Typing QC', 'RTS'])
    expect(seedStageOf('doc_req')).toBeUndefined()
  })

  it('offers the seed picker only to someone who may assign, on an open order', () => {
    expect(givenChange(row({ orderId: open.id, number: open.id, stage: 'typing' }), true, false, open)).toEqual({ kind: 'seed', orderId: open.id, stage: 'Typing' })
    expect(givenChange(row(), false, false, open)).toBeNull()
    expect(givenChange(row(), true, false, { ...open, done: true })).toBeNull()
    expect(givenChange(row(), true, false, { ...open, stt: 'canc' })).toBeNull()
    expect(givenChange(row(), true, false, undefined)).toBeNull()
    expect(givenChange(row({ stage: 'doc_req' }), true, false, open)).toBeNull()
  })

  it('sends the server to the order’s Assignment tab, unless the order is known to be closed', () => {
    expect(givenChange(row({ number: 'ORD-7' }), true, true, undefined)).toEqual({ kind: 'server', number: 'ORD-7' })
    expect(givenChange(row(), false, true, undefined)).toBeNull()
    expect(givenChange(row(), true, true, { ...open, done: true })).toBeNull()
  })

  it('carries the order and stage on every tree row', () => {
    const data = seedGiven({
      day: iso(open.recv),
      zone: 'Asia/Kolkata',
      orders: [orderAsEdited(open)],
      plan: [],
      staff: currentStaff(),
      depts: DEPTLIST,
      rules: RULES,
      loads: {},
      clientName: (c) => c,
      productName: (p) => p,
      stageName: (s) => s,
      levelOf: () => null,
    })
    const stages = givenTree(data, '', 'all').stages
    expect(stages.length).toBeGreaterThan(0)
    for (const s of stages) {
      expect(s.orderId).toBe(open.id)
      expect(seedStageOf(must(s.stage, 'a stage'))).toBeDefined()
    }
  })

  it('shows the new person, placed by hand, once the pick is saved', () => {
    const stage = 'Typing'
    const was = must(orderById(open.id) && orderAsEdited(must(orderById(open.id), 'the order')).a[stage], 'the Typing holder')
    const other = must(
      currentStaff().find((p: Person) => p.id !== was && p.dep.includes(stage) && p.active !== false),
      'someone else in the stage',
    )
    expect(setAssignee(ADMIN, open.id, stage, other.id, { overTarget: true })).toBeNull()
    const edited = must(allOrders().find((o) => o.id === open.id), 'the edited order')
    const data = seedGiven({
      day: iso(open.recv),
      zone: 'Asia/Kolkata',
      orders: [edited],
      plan: [{ o: { id: open.id }, stage, who: was, trace: [] }],
      staff: currentStaff(),
      depts: DEPTLIST,
      rules: RULES,
      loads: {},
      clientName: (c) => c,
      productName: (p) => p,
      stageName: (s) => s,
      levelOf: () => null,
    })
    const moved = must(data.rows.find((r) => seedStageOf(r.stage) === stage), 'the reassigned row')
    expect(moved.person_id).toBe(other.id)
    expect(moved.source).toBe('manual')
  })
})
