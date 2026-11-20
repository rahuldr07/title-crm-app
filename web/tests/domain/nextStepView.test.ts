import { fmtDT } from '@/shared/lib/format'
import { describe, expect, it } from 'vitest'
import { WAITS } from '@/data/workflow'
import { nextStep } from '@/domain/orders/nextStep'
import { GOWTHAMI, LEAD, NAMES, NOW, OTHER, PAVAN, SATHYA, keys, orderAt, viewer } from './stepOrder'

describe('nextStep for a viewer who does not hold the stage', () => {
  it('view only, with no actions and where it reaches them', () => {
    const o = orderAt('search', { holder: SATHYA, working: true })
    o.srv!.stages[2]!.assignee = PAVAN
    const s = nextStep(o, viewer(PAVAN), NOW, { names: NAMES })
    expect(s).toMatchObject({ kind: 'view', title: '' })
    expect(s.actions).toEqual([])
    expect(s.line).toBe('View only. Search is with Sathya Moorthy, working 1h 08m. It reaches you at Typing.')
  })

  it('a Department cell offers the wait to a worker of the stage who does not hold it', () => {
    const s = nextStep(orderAt('typing', { holder: PAVAN }), viewer(OTHER), NOW, { names: NAMES, waits: { typing: { hold: 'department' } }, works: new Set(['typing']) })
    expect(s.actions).toEqual([expect.objectContaining({ key: 'wait', codes: ['hold'] })])
    expect(s.line).toBe('Typing is with Pavan Kumar. You can move it to waiting.')
  })

  it('the waiting line keeps the working time and the reach clause', () => {
    const o = orderAt('typing', { holder: PAVAN, working: true })
    expect(nextStep(o, viewer(OTHER), NOW, { names: NAMES, waits: { typing: { hold: 'department' } }, works: new Set(['typing']) }).line).toBe(
      'Typing is with Pavan Kumar, working 1h 08m. You can move it to waiting.',
    )
    const open = orderAt('typing', { holder: null })
    open.srv!.stages[3]!.assignee = OTHER
    expect(nextStep(open, viewer(OTHER), NOW, { waits: { typing: { hold: 'department' } }, works: new Set(['typing']) }).line).toBe(
      'Typing has nobody yet. You can move it to waiting. It reaches you at Typing QC.',
    )
  })

  it('an assign.manage viewer gets the Department-cell wait like a plain worker', () => {
    const s = nextStep(orderAt('typing', { holder: PAVAN }), viewer(LEAD, ['assign.manage']), NOW, { waits: { typing: { hold: 'department' } }, works: new Set(['typing']) })
    expect(keys(s)).toEqual(['wait'])
    expect(s.actions.find((a) => a.key === 'wait')?.codes).toEqual(['hold'])
  })

  it('a Department cell offers nothing to someone whose department does not work the stage', () => {
    const s = nextStep(orderAt('typing', { holder: PAVAN }), viewer(OTHER), NOW, { waits: { typing: { hold: 'department' } } })
    expect(s.actions).toEqual([])
  })

  it('leaves the reach clause off when the viewer has no later stage', () => {
    const s = nextStep(orderAt('search', { holder: SATHYA }), viewer(OTHER), NOW, { names: NAMES })
    expect(s.line).toBe('View only. Search is with Sathya Moorthy.')
  })
})

describe('nextStep for closed orders', () => {
  it('sent: on time, with the zone and the method', () => {
    const o = orderAt('sent', { sentAt: new Date(2026, 10, 17, 12, 2) })
    const s = nextStep(o, viewer(OTHER), NOW)
    expect(s).toMatchObject({ kind: 'sent', stage: null, line: `Delivered on time, ${fmtDT(new Date(2026, 10, 17, 12, 2))} ET, by email` })
    expect(s.actions).toEqual([])
  })

  it('sent late, by another method, and reopen only under orders.reopen', () => {
    const o = orderAt('sent', { sentAt: new Date(2026, 10, 19, 12, 2), due: new Date(2026, 10, 18, 12, 0) })
    const s = nextStep(o, viewer(LEAD, ['orders.reopen']), NOW, { deliveredBy: 'Qualia' })
    expect(s.line).toBe(`Delivered late, ${fmtDT(new Date(2026, 10, 19, 12, 2))} ET, by Qualia`)
    expect(keys(s)).toEqual(['reopen'])
  })

  it('cancelled says why and offers reopen only under orders.reopen', () => {
    const o = orderAt('canceled', { cancelReason: 'Client withdrew' })
    expect(nextStep(o, viewer(OTHER), NOW)).toMatchObject({ kind: 'cancelled', line: 'Cancelled · Client withdrew' })
    expect(keys(nextStep(o, viewer(OTHER), NOW))).toEqual([])
    expect(keys(nextStep(o, viewer(LEAD, ['orders.reopen']), NOW))).toEqual(['reopen'])
  })
})

describe('nextStep minors carried from the first review', () => {
  it('a holder with orders.move on a waiting order also gets Move to…', () => {
    const s = nextStep(orderAt('docreq', { holder: SATHYA, resume: 'search' }), viewer(SATHYA, ['orders.move']), NOW)
    expect(keys(s)).toEqual(['resume', 'wait', 'move-to'])
  })

  it('the RTS holder is offered Move to waiting only with orders.move', () => {
    const o = orderAt('rts', { holder: GOWTHAMI, worked: { search: SATHYA, typing: PAVAN } })
    expect(keys(nextStep(o, viewer(GOWTHAMI), NOW, { waits: WAITS }))).not.toContain('wait')
    expect(keys(nextStep(o, viewer(GOWTHAMI, ['orders.move']), NOW, { waits: WAITS }))).toContain('wait')
  })

  it('the lead line carries the timer and the checkpoint, both in IST', () => {
    const s = nextStep(orderAt('search', { holder: SATHYA, working: true }), viewer(LEAD, ['orders.move']), NOW, { names: NAMES })
    expect(s.line).toBe('Working since 1:52 PM IST · Search is due in 13h 30m (4:30 AM IST tomorrow)')
  })
})
