import { describe, expect, it } from 'vitest'
import { STAFF } from '@/data/people'
import { headcount, presenceOf, PRESENCE, teamOf } from '@/domain/attendance/presence'
import { checkIn, currentLedger } from '@/domain/attendance/timeclock'
import { deptLoad, seedLoad } from '@/domain/assignment/loadRows'
import { dayLoadOf } from '@/domain/orders/dayLoad'
import { seedLook } from '@/domain/orders/desk'
import { allOrders, openExceptions } from '@/domain/orders/orders'
import { matchesPill } from '@/domain/orders/ordersFilter'
import { isOpen } from '@/domain/orders/orderState'
import { boardCounts } from '@/domain/orders/stageCounts'
import { seedNobody, unplacedCounts, unplacedOrders } from '@/domain/orders/unplaced'
import { seedTeamBadge } from '@/domain/orders/teamBadge'
import { needsOf } from '@/features/production/dashboard/dashboard'
import { inPeopleView, peopleRows } from '@/features/configure/people/peopleRows'
import { deskCounts, seedDesk } from '@/features/production/assignment/team'
import { boardColumnOf } from '@/features/production/orders/orderBoard'
import { now } from '@/shared/lib/clock'

const team = teamOf(STAFF)
const marks = () => currentLedger().marks
const loads = () => Object.fromEntries(team.map((p) => [p.id, dayLoadOf(p)]))
const LEAD = { id: 'ashok', lead: true, qc: false }

function screens() {
  const at = now()
  const heads = headcount(team, at, (id) => marks()[id])
  const desk = deskCounts(seedDesk(team, loads(), at, (id) => marks()[id] ?? null))
  const people = peopleRows(STAFF, at, loads(), currentLedger()).filter((r) => team.some((p) => p.id === r.id))
  const load = deptLoad(seedLoad(team, loads(), at))
  return { heads, desk, people, load }
}

describe('one count for who is in, across Overview, Team, Team time and People', () => {
  it('counts the seed day the same way on every screen', () => {
    const { heads, desk, people, load } = screens()
    expect(heads).toEqual({ team: 27, available: 23, checkedIn: 0, leave: 3, off: 1 })
    expect(desk.all).toBe(heads.team)
    expect(desk.away).toBe(heads.leave + heads.off)
    expect(desk.working).toBe(heads.checkedIn)
    expect(people.filter((r) => inPeopleView(r, 'in'))).toHaveLength(heads.checkedIn)
    expect(people.filter((r) => inPeopleView(r, 'away'))).toHaveLength(heads.leave + heads.off)
    expect(load.reduce((n, d) => n + d.inn, 0)).toBe(heads.available)
  })

  it('moves every count together when someone checks in', () => {
    const uma = team.find((p) => p.id === 'us')
    expect(uma && presenceOf(uma, now(), null)).not.toBe('leave')
    checkIn({ id: 'us', r: 'staff' }, 'us', null, 'no location')
    const { heads, desk, people } = screens()
    expect(heads.checkedIn).toBe(1)
    expect(desk.working).toBe(1)
    expect(people.filter((r) => inPeopleView(r, 'in')).map((r) => r.stateWord)).toEqual([PRESENCE.in])
  })
})

describe('one count for work nobody is on', () => {
  it('counts the orders Orders calls "nobody on it" as the ones a lead can start now', () => {
    const rows = unplacedOrders(openExceptions(), now())
    const nobody = allOrders().filter((o) => matchesPill(o, 'nobody', LEAD, now()))
    expect(rows.filter((r) => r.startNow).map((r) => r.id).sort()).toEqual(nobody.map((o) => o.id).sort())
    const counts = unplacedCounts(rows)
    expect(counts.stages).toBe(openExceptions().length)
    expect(counts.urgent).toBeLessThanOrEqual(counts.startNow)
    expect(counts.urgent).toBeGreaterThan(0)
  })

  it('gives Overview, Team’s Nobody on it and Orders’ chip one number, with later stages kept out', () => {
    const at = now()
    const orders = allOrders().filter((o) => matchesPill(o, 'nobody', LEAD, at)).length
    const team = seedNobody(at)
    const [overview] = needsOf({ late: 0, nobody: unplacedOrders(openExceptions(), at).filter((r) => r.startNow).length, approvals: 0, look: 0, mayPlace: true, mayDecide: false })
    expect(team.startNow).toBe(orders)
    expect(overview?.key).toBe('nobody')
    expect(overview?.n).toBe(orders)
    expect(team.orders).toBeGreaterThan(team.startNow)
    const others = team.orders - team.startNow
    expect(others).toBe(unplacedOrders(openExceptions(), at).filter((r) => !r.startNow).length)
  })

  it('adds only the urgent orders that can start now to the Team badge', () => {
    const others = team.filter((p) => p.id !== 'ashok')
    const look = seedLook(others, Object.fromEntries(others.map((p) => [p.id, dayLoadOf(p)])), now()).size
    expect(seedTeamBadge('ashok', now())).toBe(look + seedNobody(now()).urgent)
  })

  it('counts a person needing a look the same on Overview, Team and the badge', () => {
    const others = team.filter((p) => p.r !== 'lead')
    const look = seedLook(others, loads(), now()).size
    expect(deskCounts(seedDesk(others, loads(), now())).look).toBe(look)
  })
})

describe('one count for where the open orders are', () => {
  it('gives Overview the board’s column counts', () => {
    const open = allOrders().filter(isOpen)
    const board = new Map<string, number>()
    for (const o of open) board.set(boardColumnOf(o), (board.get(boardColumnOf(o)) ?? 0) + 1)
    for (const r of boardCounts(allOrders(), isOpen)) expect(r.n).toBe(board.get(r.code) ?? 0)
  })
})
