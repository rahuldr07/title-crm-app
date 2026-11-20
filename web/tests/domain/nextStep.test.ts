import { describe, expect, it } from 'vitest'
import { SCALE, WAITS } from '@/data/workflow'
import type { ServerViewer } from '@/data/types'
import { nextStep } from '@/domain/orders/nextStep'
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
    expect(s.actions.find((a) => a.key === 'wait')?.codes).toEqual(['doc_req', 'hold', 'fee_approval', 'eff_date', 'clarification'])
  })

  it('a Typing holder is offered no wait', () => {
    expect(keys(nextStep(orderAt('typing', { holder: PAVAN }), viewer(PAVAN), NOW, { waits: WAITS }))).toEqual(['start', 'finish'])
  })

  it('a lead holding Typing is offered every wait', () => {
    const s = nextStep(orderAt('typing', { holder: PAVAN }), viewer(PAVAN, ['orders.move']), NOW, { waits: WAITS })
    expect(s.actions.find((a) => a.key === 'wait')?.codes).toEqual(['doc_req', 'hold', 'fee_approval', 'eff_date', 'clarification'])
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
    expect(keys(nextStep(idle, viewer(JP, ['quality.rate']), NOW))).toEqual(['rate-pass', 'send-back', 'start'])
    const busy = orderAt('sq', { holder: JP, working: true, worked: { search: SATHYA } })
    expect(keys(nextStep(busy, viewer(JP, ['quality.rate', 'orders.move']), NOW))).toEqual(['rate-pass', 'send-back', 'pause', 'wait'])
  })

  it('a Search QC holder is offered waits without orders.move', () => {
    const s = nextStep(orderAt('sq', { holder: JP, worked: { search: SATHYA } }), viewer(JP, ['quality.rate']), NOW, { waits: WAITS })
    expect(keys(s)).toEqual(['rate-pass', 'send-back', 'start', 'wait'])
    expect(s.actions.find((a) => a.key === 'wait')?.codes).toEqual(['doc_req', 'hold', 'fee_approval', 'eff_date', 'clarification'])
  })

  it('a Typing QC holder is offered no wait', () => {
    const s = nextStep(orderAt('tqc', { holder: DAMODARAN, worked: { typing: PAVAN } }), viewer(DAMODARAN, ['quality.rate']), NOW, { waits: WAITS })
    expect(keys(s)).toEqual(['rate-pass', 'send-back', 'start'])
  })

  it('send back is shown to the QC holder and not to someone else', () => {
    const base = orderAt('sq', { holder: JP, worked: { search: SATHYA } })
    expect(keys(nextStep(base, viewer(JP, ['quality.rate']), NOW))).toContain('send-back')
    expect(keys(nextStep(base, viewer(SATHYA, ['quality.rate']), NOW))).not.toContain('send-back')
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
    expect(s.actions.find((a) => a.key === 'wait')?.codes).toEqual(['doc_req', 'hold', 'eff_date', 'clarification'])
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

describe('nextStep prefers the server viewer block', () => {
  const block = (over: Partial<ServerViewer> = {}): ServerViewer => ({ targets: [], mayStart: true, mayNote: true, mayRate: false, mayAddCharge: true, refusals: {}, ...over })
  const main = (code: string, needsRating = false) => ({ code, kind: 'main' as const, needsReason: false, needsRating })
  const wait = (code: string) => ({ code, kind: 'exception' as const, needsReason: true, needsRating: false })

  it('holds finish back with the server sentence when it offers no move', () => {
    const sv = block({ refusals: { move: 'You can open this order but not move it.' } })
    const s = nextStep(orderAt('search', { holder: SATHYA, working: true, viewer: sv }), viewer(SATHYA, ['orders.move']), NOW, { waits: WAITS })
    expect(primary(s)).toMatchObject({ key: 'finish', why: 'You can open this order but not move it.' })
    expect(keys(s)).toEqual(['finish', 'pause'])
  })

  it('offers the waits the server offers, in the workflow order, not the grid', () => {
    const sv = block({ targets: [main('search_qc'), wait('hold'), wait('doc_req')] })
    const s = nextStep(orderAt('typing', { holder: PAVAN, viewer: sv }), viewer(PAVAN), NOW, { waits: WAITS })
    expect(s.actions.find((a) => a.key === 'wait')?.codes).toEqual(['doc_req', 'hold'])
  })

  it('uses the server start refusal word for word', () => {
    const sv = block({ mayStart: false, refusals: { start: 'The clock is stopped while the order waits.' } })
    const s = nextStep(orderAt('typing', { holder: PAVAN, viewer: sv }), viewer(PAVAN), NOW)
    expect(primary(s)).toMatchObject({ key: 'start', why: 'The clock is stopped while the order waits.' })
  })

  it('lets a QC holder score a stage not yet open when the server lets them start it', () => {
    const sv = block({ targets: [main('typing')], refusals: { rate: 'Nobody can rate this order now; a stage is rated while its QC stage is open.' } })
    const s = nextStep(orderAt('sq', { holder: JP, worked: { search: SATHYA }, viewer: sv }), viewer(JP, ['quality.rate']), NOW)
    expect(primary(s)).toMatchObject({ key: 'rate-pass', why: null })
  })

  it('refuses the rating with the server sentence when it cannot be given', () => {
    const sv = block({ mayStart: false, targets: [main('typing')], refusals: { rate: 'Only the person who finished the QC stage can change its rating.' } })
    const s = nextStep(orderAt('sq', { holder: JP, working: true, worked: { search: SATHYA }, viewer: sv }), viewer(JP, ['quality.rate']), NOW)
    expect(primary(s)).toMatchObject({ key: 'rate-pass', why: 'Only the person who finished the QC stage can change its rating.' })
  })

  it('offers send back when the server offers the move, without orders.move', () => {
    const sv = block({ mayRate: true, targets: [main('typing'), { code: 'search', kind: 'main', needsReason: true, needsRating: false }] })
    const s = nextStep(orderAt('sq', { holder: JP, working: true, worked: { search: SATHYA }, viewer: sv }), viewer(JP, ['quality.rate']), NOW)
    expect(keys(s)).toContain('send-back')
  })

  it('never offers a lead rate and pass the server would refuse', () => {
    const o = orderAt('sq', { holder: null, worked: { search: SATHYA }, viewer: block({ targets: [main('typing')], refusals: { rate: 'Nobody can rate this order now.' } }) })
    const s = nextStep(o, viewer(LEAD, ['orders.move', 'quality.rate']), NOW, { ratingRequired: true })
    expect(keys(s)).not.toContain('rate-pass')
    expect(primary(s)?.key).toBe('move-on')
  })

  it('lets the holder take a wait off when the server offers the way back', () => {
    const sv = block({ targets: [main('search')] })
    const s = nextStep(orderAt('docreq', { holder: SATHYA, resume: 'search', viewer: sv }), viewer(SATHYA), NOW)
    expect(primary(s)).toMatchObject({ key: 'resume', label: 'It is in: resume Search' })
    expect(keys(nextStep(orderAt('docreq', { holder: SATHYA, resume: 'search', viewer: block() }), viewer(SATHYA), NOW, { waits: WAITS }))).toEqual([])
  })

  it('holds a lead move on back with the rating reason when the server says the move needs one', () => {
    const o = orderAt('sq', { holder: JP, worked: { search: SATHYA }, viewer: block({ mayRate: true, targets: [main('typing', true)] }) })
    expect(primary(nextStep(o, viewer(LEAD, ['orders.move']), NOW))).toMatchObject({ key: 'move-on', why: 'This stage needs its rating before the order moves on, so rate it first.' })
  })

  it('lets rate and pass carry the rating the move needs', () => {
    const o = orderAt('sq', { holder: JP, working: true, worked: { search: SATHYA }, viewer: block({ mayRate: true, targets: [main('typing', true)] }) })
    expect(primary(nextStep(o, viewer(JP, ['quality.rate']), NOW))).toMatchObject({ key: 'rate-pass', why: null })
  })
})
