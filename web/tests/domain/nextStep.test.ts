import { fmtDT } from '@/shared/lib/format'
import { describe, expect, it } from 'vitest'
import { SCALE, WAITS, nextStep } from '@/domain/orders/nextStep'
import { DAMODARAN, GOWTHAMI, JP, LEAD, NAMES, NOW, OTHER, PAVAN, SATHYA, keys, orderAt, primary, viewer } from './stepOrder'

describe('nextStep for the holder of a working stage', () => {
  it('not started: start is primary, finish and waiting are secondary', () => {
    const s = nextStep(orderAt('typing', { holder: PAVAN }), viewer(PAVAN), NOW, { names: NAMES })
    expect(s).toMatchObject({ kind: 'work', stage: 'typing', title: 'Your stage: Typing' })
    expect(primary(s)?.key).toBe('start')
    expect(primary(s)?.label).toBe('Start work')
    expect(keys(s)).toEqual(['start', 'finish'])
    expect(s.line).toBe('Checkpoint 4:30 AM IST')
  })

  it('without the grid, Move to waiting needs orders.move', () => {
    const s = nextStep(orderAt('typing', { holder: PAVAN }), viewer(PAVAN, ['orders.move']), NOW)
    expect(keys(s)).toEqual(['start', 'finish', 'wait'])
  })

  it('working: finish to the QC stage is primary and the line says since when in IST', () => {
    const s = nextStep(orderAt('search', { holder: SATHYA, working: true }), viewer(SATHYA), NOW)
    expect(s.kind).toBe('work')
    expect(primary(s)?.label).toBe('Finish & pass on to Search QC')
    expect(keys(s)).toEqual(['finish', 'pause'])
    expect(s.line).toBe('Working since 1:52 PM IST')
  })

  it('a Search holder is offered the five waits from the grid', () => {
    const s = nextStep(orderAt('search', { holder: SATHYA }), viewer(SATHYA), NOW, { waits: WAITS })
    expect(keys(s)).toEqual(['start', 'finish', 'wait'])
    expect(s.actions.find((a) => a.key === 'wait')?.codes).toEqual(['hold', 'doc_req', 'fee_approval', 'eff_date', 'clarification'])
  })

  it('a Typing holder is offered no wait', () => {
    expect(keys(nextStep(orderAt('typing', { holder: PAVAN }), viewer(PAVAN), NOW, { waits: WAITS }))).toEqual(['start', 'finish'])
  })

  it('a lead holding Typing is offered every wait', () => {
    const s = nextStep(orderAt('typing', { holder: PAVAN }), viewer(PAVAN, ['orders.move']), NOW, { waits: WAITS })
    expect(s.actions.find((a) => a.key === 'wait')?.codes).toEqual(['hold', 'doc_req', 'fee_approval', 'eff_date', 'clarification'])
  })

  it('names Typing QC after Typing', () => {
    const s = nextStep(orderAt('typing', { holder: PAVAN, working: true }), viewer(PAVAN), NOW)
    expect(primary(s)?.label).toBe('Finish & pass on to Typing QC')
  })
})

describe('nextStep for a QC holder', () => {
  it('checks the named person and offers rate and pass to the next stage', () => {
    const s = nextStep(orderAt('tqc', { holder: DAMODARAN, worked: { typing: PAVAN } }), viewer(DAMODARAN, ['quality.rate']), NOW, { names: NAMES })
    expect(s).toMatchObject({ kind: 'rate', stage: 'typing_qc', title: "Check Pavan Kumar's typing" })
    expect(primary(s)).toMatchObject({ key: 'rate-pass', label: 'Rate & pass to RTS', why: null })
  })

  it('a QC who has not pressed start can still rate', () => {
    const s = nextStep(orderAt('sq', { holder: JP, worked: { search: SATHYA } }), viewer(JP, ['quality.rate']), NOW)
    expect(s.actions.find((a) => a.key === 'rate-pass')?.why).toBeNull()
  })

  it('the person who worked the stage is refused with the sentence', () => {
    const s = nextStep(orderAt('sq', { holder: SATHYA, worked: { search: SATHYA } }), viewer(SATHYA, ['quality.rate']), NOW)
    expect(s.actions.find((a) => a.key === 'rate-pass')?.why).toMatch(/never rate your own work/)
  })

  it('start or pause sits beside the rating', () => {
    const idle = orderAt('sq', { holder: JP, worked: { search: SATHYA } })
    expect(keys(nextStep(idle, viewer(JP, ['quality.rate']), NOW))).toEqual(['rate-pass', 'start'])
    const busy = orderAt('sq', { holder: JP, working: true, worked: { search: SATHYA } })
    expect(keys(nextStep(busy, viewer(JP, ['quality.rate', 'orders.move']), NOW))).toEqual(['rate-pass', 'send-back', 'pause', 'wait'])
  })

  it('a Search QC holder is offered waits without orders.move', () => {
    const s = nextStep(orderAt('sq', { holder: JP, worked: { search: SATHYA } }), viewer(JP, ['quality.rate']), NOW, { waits: WAITS })
    expect(keys(s)).toEqual(['rate-pass', 'start', 'wait'])
    expect(s.actions.find((a) => a.key === 'wait')?.codes).toEqual(['hold', 'doc_req', 'fee_approval', 'eff_date', 'clarification'])
  })

  it('a Typing QC holder is offered no wait', () => {
    const s = nextStep(orderAt('tqc', { holder: DAMODARAN, worked: { typing: PAVAN } }), viewer(DAMODARAN, ['quality.rate']), NOW, { waits: WAITS })
    expect(keys(s)).toEqual(['rate-pass', 'start'])
  })

  it('send back is shown only to orders.move', () => {
    const base = orderAt('sq', { holder: JP, worked: { search: SATHYA } })
    expect(keys(nextStep(base, viewer(JP, ['quality.rate']), NOW))).not.toContain('send-back')
    const lead = nextStep(base, viewer(JP, ['quality.rate', 'orders.move']), NOW)
    expect(lead.actions.find((a) => a.key === 'send-back')?.label).toBe('Send back to Search')
  })
})

describe('nextStep for the RTS holder', () => {
  it('offers upload first, then mark sent with the unrated stage named', () => {
    const o = orderAt('rts', { holder: GOWTHAMI, worked: { search: SATHYA, typing: PAVAN } })
    const s = nextStep(o, viewer(GOWTHAMI), NOW, { ratingRequired: true, rated: { search: { score: 4, by: 'JP Ramesh' } } })
    expect(s).toMatchObject({ kind: 'deliver', stage: 'rts', title: 'Your stage: RTS' })
    expect(primary(s)?.key).toBe('upload')
    const sent = s.actions.find((a) => a.key === 'mark-sent')
    expect(sent?.why).toMatch(/Typing/)
    expect(s.line).toBe('Search rated 4 (Average) by JP Ramesh · Typing is not rated yet')
  })

  it('on Upload, mark sent is primary and open when every stage is rated', () => {
    const o = orderAt('upload', { holder: GOWTHAMI, worked: { search: SATHYA, typing: PAVAN } })
    const s = nextStep(o, viewer(GOWTHAMI), NOW, { ratingRequired: true, rated: { search: { score: 4, by: 'JP Ramesh' }, typing: { score: 5, by: 'Damodaran M' } } })
    expect(primary(s)).toMatchObject({ key: 'mark-sent', why: null })
    expect(s.line).toBe('Search rated 4 (Average) by JP Ramesh · Typing rated 5 (Good) by Damodaran M')
  })

  it('names each of the five scores', () => {
    const o = orderAt('upload', { holder: GOWTHAMI, worked: { search: SATHYA, typing: PAVAN } })
    const line = (score: number) => nextStep(o, viewer(GOWTHAMI), NOW, { rated: { search: { score, by: 'JP Ramesh' } } }).line.split(' · ')[0]
    expect([1, 2, 3, 4, 5].map(line)).toEqual([1, 2, 3, 4, 5].map((n) => `Search rated ${n} (${['Critical', 'Non critical', 'MIS', 'Average', 'Good'][n - 1]}) by JP Ramesh`))
    expect(SCALE).toEqual(['Critical', 'Non critical', 'MIS', 'Average', 'Good'])
  })

  it('prints the word from a renamed scale and offers RTS holders no wait', () => {
    const o = orderAt('upload', { holder: GOWTHAMI, worked: { search: SATHYA } })
    const s = nextStep(o, viewer(GOWTHAMI), NOW, { waits: WAITS, scale: SCALE.map((w) => w.toUpperCase()), rated: { search: { score: 2, by: 'JP Ramesh' } } })
    expect(s.line).toBe('Search rated 2 (NON CRITICAL) by JP Ramesh · Typing is not rated yet')
    expect(keys(s)).not.toContain('wait')
  })

  it('does not hold back mark sent when ratings are not required', () => {
    const o = orderAt('upload', { holder: GOWTHAMI, worked: { search: SATHYA, typing: PAVAN } })
    expect(primary(nextStep(o, viewer(GOWTHAMI), NOW))?.why).toBeNull()
  })
})

describe('nextStep for an order that waits', () => {
  it('the holder can resume', () => {
    const s = nextStep(orderAt('docreq', { holder: SATHYA, resume: 'search' }), viewer(SATHYA, ['orders.move']), NOW)
    expect(s).toMatchObject({ kind: 'waiting', stage: 'search', title: 'Waiting · Doc Req' })
    expect(primary(s)).toMatchObject({ key: 'resume', label: 'It is in: resume Search' })
  })

  it('without the grid, a holder cannot take it off', () => {
    const s = nextStep(orderAt('docreq', { holder: SATHYA, resume: 'search' }), viewer(SATHYA), NOW)
    expect(keys(s)).toEqual([])
  })

  it('the Search holder takes Fee Approval off', () => {
    const s = nextStep(orderAt('fee', { holder: SATHYA, resume: 'search' }), viewer(SATHYA), NOW, { waits: WAITS })
    expect(primary(s)).toMatchObject({ key: 'resume', label: 'It is in: resume Search' })
    expect(s.actions.find((a) => a.key === 'wait')?.codes).toEqual(['hold', 'doc_req', 'eff_date', 'clarification'])
  })

  it('the Search QC holder takes Fee Approval off', () => {
    const s = nextStep(orderAt('fee', { holder: JP, resume: 'search_qc' }), viewer(JP), NOW, { waits: WAITS })
    expect(s).toMatchObject({ kind: 'waiting', stage: 'search_qc', title: 'Waiting · Fee Approval' })
    expect(primary(s)).toMatchObject({ key: 'resume', label: 'It is in: resume Search QC' })
  })

  it('a Typing holder cannot take a wait off', () => {
    const s = nextStep(orderAt('hold', { holder: PAVAN, resume: 'typing' }), viewer(PAVAN), NOW, { waits: WAITS })
    expect(keys(s)).toEqual([])
  })

  it('a lead can take any off, Fee Approval included', () => {
    const s = nextStep(orderAt('fee', { holder: SATHYA, resume: 'search' }), viewer(LEAD, ['orders.move']), NOW)
    expect(keys(s)).toEqual(['resume', 'move-to'])
    expect(primary(s)?.label).toBe('Take off waiting')
  })

  it('a Department cell lets a worker of the stage take the wait off and switch it', () => {
    const waits = { search: { hold: 'department', doc_req: 'department' } } as const
    const s = nextStep(orderAt('hold', { holder: SATHYA, resume: 'search' }), viewer(OTHER), NOW, { waits, works: new Set(['search']) })
    expect(primary(s)).toMatchObject({ key: 'resume', label: 'Take off waiting' })
    expect(s.actions.find((a) => a.key === 'wait')).toMatchObject({ label: 'Switch waiting status', codes: ['doc_req'] })
    expect(keys(nextStep(orderAt('hold', { holder: SATHYA, resume: 'search' }), viewer(OTHER), NOW, { waits }))).toEqual([])
  })

  it('someone else sees the band and nothing to press', () => {
    const s = nextStep(orderAt('docreq', { holder: SATHYA, resume: 'search' }), viewer(OTHER), NOW)
    expect(s.kind).toBe('waiting')
    expect(keys(s)).toEqual([])
  })
})

describe('nextStep for a lead', () => {
  it('moves on is primary when someone holds the stage', () => {
    const o = orderAt('search', { holder: SATHYA, working: true })
    const s = nextStep(o, viewer(LEAD, ['orders.move', 'assign.manage']), NOW, { names: NAMES })
    expect(s).toMatchObject({ kind: 'lead', title: 'Search · Sathya Moorthy is working on it' })
    expect(primary(s)).toMatchObject({ key: 'move-on', label: 'Move on to Search QC' })
    expect(keys(s)).toEqual(['move-on', 'move-to', 'assign'])
  })

  it('nobody holds the stage: Assign is primary', () => {
    const s = nextStep(orderAt('typing', { holder: null }), viewer(LEAD, ['orders.move', 'assign.manage']), NOW)
    expect(s.kind).toBe('lead')
    expect(primary(s)?.key).toBe('assign')
  })

  it('with assign.manage alone, only Assign is offered', () => {
    const s = nextStep(orderAt('typing', { holder: PAVAN }), viewer(LEAD, ['assign.manage']), NOW, { names: NAMES })
    expect(keys(s)).toEqual(['assign'])
    expect(nextStep(orderAt('typing', { holder: null }), viewer(LEAD, ['assign.manage']), NOW).actions.map((a) => a.key)).toEqual(['assign'])
  })

  it('moving on from a QC stage names the missing rating', () => {
    const o = orderAt('sq', { holder: JP, worked: { search: SATHYA } })
    const lead = viewer(LEAD, ['orders.move'])
    expect(primary(nextStep(o, lead, NOW, { ratingRequired: true }))?.why).toMatch(/Search has no rating yet/)
    expect(primary(nextStep(o, lead, NOW, { ratingRequired: true, rated: { search: { score: 4, by: 'JP Ramesh' } } }))?.why).toBeNull()
    expect(primary(nextStep(o, lead, NOW))?.why).toBeNull()
  })

  it('marking an order sent names every unrated stage; moving to Upload is not held back', () => {
    const lead = viewer(LEAD, ['orders.move'])
    const worked = { search: SATHYA, typing: PAVAN }
    const ctx = { ratingRequired: true }
    expect(primary(nextStep(orderAt('upload', { holder: GOWTHAMI, worked }), lead, NOW, ctx))).toMatchObject({ label: 'Mark sent' })
    expect(primary(nextStep(orderAt('upload', { holder: GOWTHAMI, worked }), lead, NOW, ctx))?.why).toMatch(/Search and Typing have no rating yet/)
    expect(primary(nextStep(orderAt('rts', { holder: GOWTHAMI, worked }), lead, NOW, ctx))).toMatchObject({ label: 'Move on to Upload', why: null })
  })

  it('without assign.manage there is no Assign', () => {
    const s = nextStep(orderAt('typing', { holder: PAVAN }), viewer(LEAD, ['orders.move']), NOW, { names: NAMES })
    expect(keys(s)).not.toContain('assign')
  })
})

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
    expect(keys(s)).toEqual(['assign', 'wait'])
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
