import { describe, expect, it } from 'vitest'
import type { DayMark } from '@/data/types'
import { currentLedger } from '@/domain/attendance/timeclock'
import { allOrders } from '@/domain/orders/orders'
import { personById } from '@/domain/people/roster'
import { iso } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { sentOn } from '@/features/production/dashboard/dashboard'
import { finishedThisWeek } from '@/features/production/my-work/doing/weekly'
import { peopleRows } from '@/features/configure/people/peopleRows'
import { must } from './must'

const MARK: DayMark = { in: '09:00', out: null, late: 0, shift: 'day', where: 'office', inside: true, acc: null }

describe('the day counts on Overview, My work and People', () => {
  it('counts an order as sent today by the day it went out, not the day it came in', () => {
    const done = must(allOrders().find((o) => o.done), 'a delivered order')
    const today = iso(now())
    const yesterday = new Date(now().getFullYear(), now().getMonth(), now().getDate() - 1, 10)
    const early = { ...done, recv: yesterday, sentAt: now() }
    const late = { ...done, id: `${done.id}-b`, recv: now(), sentAt: yesterday }
    expect(sentOn([early, late], today).map((o) => o.id)).toEqual([done.id])
  })

  it('keys the week on the same local day as the rest of the card', () => {
    const me = must(personById('us'), 'a searcher')
    const night = new Date(2026, 7, 3, 23, 0)
    const days = finishedThisWeek(me, allOrders(), night)
    expect(days.map((d) => d.x)).toEqual(['Mon'])
  })

  it('shows someone who started a break as on a break', () => {
    const me = must(personById('us'), 'a searcher')
    const ledger = { ...currentLedger(), marks: { [me.id]: { ...MARK, breakIn: '13:00', breakOut: null } } }
    expect(peopleRows([me], now(), {}, ledger)[0]?.stateWord).toBe('On a break')
    const back = { ...currentLedger(), marks: { [me.id]: { ...MARK, breakIn: '13:00', breakOut: '13:30' } } }
    expect(peopleRows([me], now(), {}, back)[0]?.stateWord).toBe('Checked in now')
  })
})
