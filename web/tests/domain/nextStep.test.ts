import { fmtDT } from '@/shared/lib/format'
import { describe, expect, it } from 'vitest'
import type { Order, ServerStage } from '@/data/types'
import { nextStep, type NextStep, type Viewer } from '@/domain/orders/nextStep'

const SATHYA = 'acc-sathya'
const JP = 'acc-jp'
const PAVAN = 'acc-pavan'
const DAMODARAN = 'acc-damodaran'
const GOWTHAMI = 'acc-gowthami'
const LEAD = 'acc-lead'
const OTHER = 'acc-other'

const NAMES = new Map([
  [SATHYA, 'Sathya Moorthy'],
  [JP, 'JP Ramesh'],
  [PAVAN, 'Pavan Kumar'],
  [DAMODARAN, 'Damodaran M'],
  [GOWTHAMI, 'Gowthami K'],
])

const NOW = new Date(Date.UTC(2026, 10, 17, 9, 30))
const WORKING_SINCE = new Date(Date.UTC(2026, 10, 17, 8, 22))

const ORDER = ['search', 'search_qc', 'typing', 'typing_qc', 'rts'] as const
const TITLE: Record<string, string> = { search: 'Search', search_qc: 'Search QC', typing: 'Typing', typing_qc: 'Typing QC', rts: 'RTS' }
const CODE: Record<string, string> = { sq: 'search_qc', tqc: 'typing_qc', docreq: 'doc_req', fee: 'fee_approval' }

interface Spec {
  holder?: string | null
  working?: boolean
  worked?: Partial<Record<string, string>>
  resume?: string
  sentAt?: Date
  cancelReason?: string
  due?: Date
}

function orderAt(at: string, spec: Spec = {}): Order {
  const code = CODE[at] ?? at
  const waiting = ['doc_req', 'fee_approval', 'hold', 'eff_date', 'clarification'].includes(code)
  const where = waiting ? (spec.resume ?? 'search') : code === 'upload' ? 'rts' : code === 'sent' || code === 'canceled' ? 'rts' : code
  const here = ORDER.indexOf(where as (typeof ORDER)[number])
  const stages: ServerStage[] = ORDER.map((stage, i) => {
    const isHere = i === here
    const done = i < here || code === 'sent'
    return {
      stage,
      name: TITLE[stage] ?? stage,
      status: done ? 'finished' : isHere ? (spec.working ? 'in_progress' : 'assigned') : 'unplaced',
      checkpoint: new Date(2026, 10, 17, 18, 0),
      finished: done ? new Date(2026, 10, 17, 9, 0) : null,
      finishedBy: done ? (spec.worked?.[stage] ?? 'someone-else') : null,
      assignee: isHere ? (spec.holder === undefined ? SATHYA : spec.holder) : (spec.worked?.[stage] ?? null),
      assigneeName: null,
      workingSince: isHere && spec.working ? WORKING_SINCE : null,
    }
  })
  return {
    id: 'ORD-00042',
    cl: 'Meridian Group',
    pr: 'FS',
    stt: 'search',
    st: 'PA',
    co: 'Cambria',
    prop: '12 Main St',
    a: {},
    due: spec.due ?? new Date(2026, 10, 18, 12, 0),
    recv: new Date(2026, 10, 16, 9, 0),
    fee: 0,
    age: '',
    ...(spec.sentAt ? { sentAt: spec.sentAt } : {}),
    srv: {
      uuid: 'u1',
      version: 1,
      code,
      resume: waiting ? where : null,
      standing: 'open',
      slaStanding: 'on_track',
      tier: 'standard',
      promiseHours: 24,
      turnaroundHours: 24,
      clientId: 'c1',
      productId: 'p1',
      feeText: null,
      dueIso: '',
      pausedIso: null,
      stages,
      cancelReason: spec.cancelReason ?? null,
      cancelNote: null,
      reopenReason: null,
      reopenNote: null,
    },
  }
}

const viewer = (id: string, caps: string[] = []): Viewer => ({ id, caps: new Set(caps) })
const keys = (s: NextStep): string[] => s.actions.map((a) => a.key)
const primary = (s: NextStep) => s.actions.find((a) => a.primary)

describe('nextStep for the holder of a working stage', () => {
  it('not started: start is primary, finish and waiting are secondary', () => {
    const s = nextStep(orderAt('typing', { holder: PAVAN }), viewer(PAVAN), NOW, { names: NAMES })
    expect(s).toMatchObject({ kind: 'work', stage: 'typing', title: 'Your stage: Typing' })
    expect(primary(s)?.key).toBe('start')
    expect(primary(s)?.label).toBe('Start work')
    expect(keys(s)).toEqual(['start', 'finish'])
    expect(s.line).toBe('Checkpoint 4:30 AM IST')
  })

  it('offers Move to waiting only with orders.move', () => {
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
    const s = nextStep(o, viewer(GOWTHAMI), NOW, { ratingRequired: true, rated: { search: { score: 4.3, by: 'JP Ramesh' } } })
    expect(s).toMatchObject({ kind: 'deliver', stage: 'rts', title: 'Your stage: RTS' })
    expect(primary(s)?.key).toBe('upload')
    const sent = s.actions.find((a) => a.key === 'mark-sent')
    expect(sent?.why).toMatch(/Typing/)
    expect(s.line).toBe('Search rated 4.3 by JP Ramesh · Typing is not rated yet')
  })

  it('on Upload, mark sent is primary and open when every stage is rated', () => {
    const o = orderAt('upload', { holder: GOWTHAMI, worked: { search: SATHYA, typing: PAVAN } })
    const s = nextStep(o, viewer(GOWTHAMI), NOW, { ratingRequired: true, rated: { search: { score: 4.3, by: 'JP Ramesh' }, typing: { score: 4.7, by: 'Damodaran M' } } })
    expect(primary(s)).toMatchObject({ key: 'mark-sent', why: null })
    expect(s.line).toBe('Search rated 4.3 by JP Ramesh · Typing rated 4.7 by Damodaran M')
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

  it('a holder without orders.move cannot take it off', () => {
    const s = nextStep(orderAt('docreq', { holder: SATHYA, resume: 'search' }), viewer(SATHYA), NOW)
    expect(keys(s)).toEqual([])
  })

  it('the holder cannot take Fee Approval off', () => {
    const s = nextStep(orderAt('fee', { holder: SATHYA, resume: 'search' }), viewer(SATHYA), NOW)
    expect(s.kind).toBe('waiting')
    expect(keys(s)).toEqual([])
  })

  it('a lead can take any off, Fee Approval included', () => {
    const s = nextStep(orderAt('fee', { holder: SATHYA, resume: 'search' }), viewer(LEAD, ['orders.move']), NOW)
    expect(keys(s)).toEqual(['resume', 'move-to'])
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
