import { describe, expect, it } from 'vitest'
import { alerts } from '@/domain/alerts/alerts'
import { pastDue } from '@/domain/orders/orderCounts'
import { ownerOf } from '@/domain/orders/ordersFilter'
import { saveRole, setSecondRole } from '@/domain/auth/roles'
import { setCheckNotify } from '@/domain/counties/counties'
import { expandRow } from '@/domain/auth/grants'
import { setClock } from './clock'
import { must } from './must'

const OWNER = { id: 'hw', r: 'admin' }
const LEAD = { id: 'sk', r: 'lead' }
const UMA = { id: 'us', r: 'staff' }
const kinds = (p: { id: string; r: string }) => alerts(p).map((a) => a.k)

describe('the bell speaks to the person reading it', () => {
  it('sends link alerts only to the audience Link monitor names', () => {
    expect(kinds(OWNER)).toContain('broken-links')
    expect(kinds(UMA)).not.toContain('broken-links')
    expect(kinds(UMA)).not.toContain('link-check-due')
    expect(setCheckNotify(OWNER, 'leads')).toBeNull()
    expect(kinds(LEAD)).toContain('broken-links')
    expect(kinds(UMA)).not.toContain('broken-links')
    expect(setCheckNotify(OWNER, 'everyone')).toBeNull()
    expect(kinds(UMA)).toContain('broken-links')
  })

  it('tells staff only of the late orders at their own stage, by number, and a lead of every one', () => {
    const mine = pastDue().filter((o) => ownerOf(o) === UMA.id)
    const said = alerts(UMA).find((a) => a.k === 'past-due')
    if (mine.length === 1) expect(said).toMatchObject({ t: expect.stringMatching(new RegExp(`^${mine[0]?.id} is .+ late$`)), go: `orders/${mine[0]?.id}` })
    else if (mine.length) expect(said?.t).toBe(`${mine.length} of your orders are past due`)
    else expect(said).toBeUndefined()
    expect(alerts(OWNER).find((a) => a.k === 'past-due')?.t).toMatch(new RegExp(`^${pastDue().length} order`))
  })

  it('leaves out what the person cannot open', () => {
    expect(kinds(UMA)).not.toContain('thin-depts')
    expect(kinds(UMA)).not.toContain('follow-up')
  })
})

describe('a second role ending', () => {
  const cover = () => {
    const made = saveRole(OWNER, { n: 'HR approver', desc: '', p: [], g: expandRow('leave', 'work', 'company') })
    const id = must(made.id, 'role')
    expect(setSecondRole(OWNER, 'us', id, '2026-08-05')).toBeNull()
  }

  it('warns the person within three days of the end', () => {
    cover()
    const a = alerts(UMA).find((x) => x.k === 'role-ending')
    expect(a?.t).toBe('Your HR approver role ends on 08/05/2026')
    expect(kinds(OWNER)).not.toContain('role-ending')
  })

  it('tells the person and whoever gave it once it has ended, and nobody else', () => {
    cover()
    setClock(() => new Date(2026, 7, 6, 10))
    expect(alerts(UMA).find((x) => x.k === 'role-ended')?.t).toBe('Your HR approver role ended on 08/05/2026')
    expect(alerts(OWNER).find((x) => x.k === 'role-ended')?.t).toBe('Uma Sankar’s HR approver role ended on 08/05/2026')
    expect(kinds(LEAD)).not.toContain('role-ended')
    expect(kinds(UMA)).not.toContain('role-ending')
  })
})
