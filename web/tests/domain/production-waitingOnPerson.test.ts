import { describe, expect, it } from 'vitest'
import { ASSIGN_STAGES } from '@/data/org'
import { board } from '@/domain/assignment/engine'
import { DOC_REQ } from '@/domain/assignment/sla'
import { visibleNav } from '@/domain/auth/permissions'
import { openCount, pastDue } from '@/domain/orders/orderCounts'
import { allOrders, openExceptions, orderAsEdited, orderById, pipelineToday, waitingOn } from '@/domain/orders/orders'
import { isOpen, orderState } from '@/domain/orders/orderState'
import { setAssignee, setOrderField } from '@/domain/orders/orderWrites'
import { personById } from '@/domain/people/roster'
import { boardHit } from '@/features/production/dashboard/dashboard'
import { holdNote } from '@/features/production/orders/detail/holdNote'
import { must } from './must'

const ADMIN = { id: 'hw', r: 'admin', n: 'Harry Whitfield' }
const edited = (id: string) => orderAsEdited(must(orderById(id), 'the order'))
const waiting = (id: string, stage: string) => openExceptions().some((e) => e.o.id === id && e.stage === stage)

describe('a stage waiting on a person', () => {
  it('is any open order’s stage nobody holds, earlier days included', () => {
    expect(waiting('4192254-2', 'Search')).toBe(true)
    expect(openExceptions().some((e) => !e.today)).toBe(true)
  })

  it('is counted the way the order rows count it', () => {
    const rows = allOrders()
      .filter(isOpen)
      .reduce((n, o) => n + ASSIGN_STAGES.filter((s) => !o.a[s]).length, 0)
    expect(openExceptions()).toHaveLength(rows)
    expect(allOrders().reduce((n, o) => n + waitingOn(o).length, 0)).toBe(rows)
  })

  it('leaves today’s placement measured on today’s orders', () => {
    const { orders, placed, open } = pipelineToday()
    const ids = new Set(orders.map((o) => o.id))
    expect(open).toBe(openExceptions().length)
    expect(placed).toBe(orders.length * ASSIGN_STAGES.length - openExceptions().filter((e) => ids.has(e.o.id)).length)
  })

  it('goes once someone is given the stage, and comes back when it is cleared', () => {
    const before = openExceptions().length
    expect(setAssignee(ADMIN, '4192254-2', 'Search', 'us', { overTarget: true })).toBeNull()
    expect(openExceptions()).toHaveLength(before - 1)
    expect(waiting('4192254-2', 'Search')).toBe(false)
    expect(setAssignee(ADMIN, '4192321-1', 'Typing QC', null)).toBeNull()
    expect(waiting('4192321-1', 'Typing QC')).toBe(true)
  })
})

describe('a delivered order', () => {
  const done = () => allOrders().filter((o) => o.done)

  it('had someone on every stage it went through', () => {
    expect(done().length).toBeGreaterThan(300)
    expect(done().filter((o) => ASSIGN_STAGES.some((s) => !o.a[s])).map((o) => o.id)).toEqual([])
  })

  it('was never checked by the person who did the work', () => {
    expect(done().filter((o) => o.a['Search QC'] === o.a.Search || o.a['Typing QC'] === o.a.Typing).map((o) => o.id)).toEqual([])
  })

  it('leaves only today’s arrivals in the run’s exceptions', () => {
    expect(board().run.exc.length).toBeGreaterThan(0)
    expect(board().run.exc.every((e) => e.today)).toBe(true)
  })
})

describe('a cancelled order', () => {
  it('leaves the open count, the dashboard’s open board and the exceptions', () => {
    const id = '4192337-1'
    const open = openCount()
    const before = openExceptions().length
    const gaps = waitingOn(edited(id)).length
    expect(gaps).toBeGreaterThan(0)
    expect(setOrderField(ADMIN, id, 'stt', 'canc', 'Client withdrew the order')).toBeNull()
    expect(openCount()).toBe(open - 1)
    expect(boardHit(edited(id), 'open')).toBe(false)
    expect(openExceptions()).toHaveLength(before - gaps)
  })
})

describe('Doc Req with nobody on it', () => {
  const id = '4192033-2'

  it('waits in Exceptions, and a late order stays past due', () => {
    expect(orderState(edited(id))).toBe('late')
    const late = pastDue().length
    expect(setOrderField(ADMIN, id, 'stt', 'docreq', 'Need the vesting deed')).toBeNull()
    expect(orderState(edited(id))).toBe('late')
    expect(pastDue()).toHaveLength(late)
    expect(waiting(id, DOC_REQ)).toBe(true)
  })

  it('stops the clock once someone holds it, and leaves Exceptions', () => {
    setOrderField(ADMIN, id, 'stt', 'docreq', 'Need the vesting deed')
    expect(setAssignee(ADMIN, id, DOC_REQ, 'vs', { overTarget: true })).toBeNull()
    expect(orderState(edited(id))).toBe('paused')
    expect(waiting(id, DOC_REQ)).toBe(false)
  })

  it('is named before it is confirmed, with who is away', () => {
    const note = holdNote(edited(id), 'docreq', 'Search QC')
    expect(note).toMatch(/Vikki Sankar is the only person in Doc Req, and is away today/)
    expect(note).toMatch(/clock keeps running/)
    expect(note).not.toMatch(/clock stops/)
    expect(holdNote({ id, a: { [DOC_REQ]: 'vs' } }, 'docreq', 'Search QC')).toMatch(/clock stops.*Vikki Sankar/)
  })
})

describe('My work in the nav', () => {
  const routes = (id: string) => visibleNav(personById(id)).flatMap((g) => g.t.map((i) => i[1]))

  it('shows to a lead who works stages, as to staff, and not to an admin with no department', () => {
    expect(routes('sk')).toContain('mywork')
    expect(routes('us')).toContain('mywork')
    expect(routes('hw')).not.toContain('mywork')
  })
})
