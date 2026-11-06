import { describe, expect, it } from 'vitest'
import { board } from '@/domain/assignment/engine'
import { dayLoadOf } from '@/domain/orders/dayLoad'
import { personById, saveStaff } from '@/domain/people/roster'
import { usDate } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { must } from './must'

const ADMIN = { id: 'hw', r: 'admin', n: 'Harry Whitfield' }

describe('someone who joins today', () => {
  it('starts the day with nothing done, rather than inheriting the day already placed', () => {
    const uma = must(personById('us'), 'a searcher')
    const { id, refused } = saveStaff(ADMIN, { ...uma, n: 'Meena Rao', e: 'meena.rao@keystoneabstract.com', doj: usDate(now()), open: 0, pan: 'ABCPR1234K', uan: '100200300400', esicNo: '3100200300', aadhaar: '2345 6789 0123', bank: { acct: '50100200300400', ifsc: 'HDFC0001234', name: 'Meena Rao' } })
    expect(refused).toBeNull()
    const hire = must(personById(must(id, 'the new id')), 'the hire')
    expect(dayLoadOf(hire)).toMatchObject({ done: 0, given: 0 })
    expect(board().run.load[hire.id] ?? 0).toBe(0)
  })
})
