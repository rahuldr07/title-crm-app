import { describe, expect, it } from 'vitest'
import { WAITS } from '@/data/workflow'
import { nextStep } from '@/domain/orders/nextStep'
import { seedRated, seedServer, seedStep, stageKeyOf } from '@/domain/orders/stepView'
import { moveChoices, railSteps, tabOf } from '@/features/production/orders/detail/orderView'

const names: Record<string, string> = { us: 'Uma Sankar', jp: 'JP Ramesh', ak: 'Ashok S' }
const name = (id: string) => names[id] ?? id
const title = (k: string) => ({ search: 'Search', search_qc: 'Search QC', typing: 'Typing', typing_qc: 'Typing QC', rts: 'RTS' })[k] ?? k
const cp = { Search: new Date(2026, 7, 3, 18, 0) }
const seed = (stt: string, at: number, extra: { was?: string } = {}) =>
  seedServer({ stt, a: { Search: 'us', 'Search QC': 'jp', Typing: 'ak' }, at, checkpoints: cp, name, ...extra })

describe('seedServer', () => {
  it('maps the seed status and stages to the server shape nextStep reads', () => {
    const srv = seed('sq', 1)
    expect(srv.code).toBe('search_qc')
    expect(srv.stages.map((s) => [s.stage, s.status, s.assignee])).toEqual([
      ['search', 'finished', 'us'],
      ['search_qc', 'assigned', 'jp'],
      ['typing', 'assigned', 'ak'],
      ['typing_qc', 'unplaced', null],
      ['rts', 'unplaced', null],
    ])
    expect(srv.stages[0]).toMatchObject({ finishedBy: 'us', assigneeName: 'Uma Sankar', checkpoint: cp.Search })
  })

  it('a waiting order remembers the stage it left', () => {
    expect(seed('docreq', 0, { was: 'search' })).toMatchObject({ code: 'doc_req', resume: 'search' })
    expect(seed('search', 0, { was: 'hold' }).resume).toBeNull()
    expect(seed('docreq', 2).resume).toBe('typing')
  })

  it('names stages by the server key', () => {
    expect(stageKeyOf('Typing QC')).toBe('typing_qc')
  })
})

describe('seedStep', () => {
  it('drops start and pause, which the seed has no timer for, and makes Finish the primary', () => {
    const srv = seed('search', 0)
    const step = seedStep(nextStep({ id: 'X', cl: '', pr: '', stt: 'search', st: '', co: '', prop: '', a: {}, due: new Date(2026, 7, 4), recv: new Date(2026, 7, 3), fee: 0, age: '', srv }, { id: 'us', caps: new Set() }, new Date(2026, 7, 3, 12), { waits: WAITS }))
    expect(step.actions.map((a) => [a.key, !!a.primary])).toEqual([
      ['finish', true],
      ['wait', false],
    ])
  })
})

describe('railSteps', () => {
  it('shows the holder, done stages, the current one and who comes next with their checkpoint', () => {
    const steps = railSteps({ srv: seed('sq', 1), me: 'jp', title, rated: { search: { score: 4, by: 'JP Ramesh' } }, now: new Date(2026, 7, 3, 12) })
    expect(steps.map((s) => [s.label, s.state, s.who, s.meta])).toEqual([
      ['Search', 'done', 'Uma Sankar', 'Rated 4'],
      ['Search QC', 'now', 'You', 'Not started'],
      ['Typing', 'todo', 'Ashok S', undefined],
      ['Typing QC', 'todo', undefined, 'Nobody yet'],
      ['RTS', 'todo', undefined, 'Nobody yet'],
    ])
  })

  it('marks the stage a waiting order left with the pause', () => {
    const steps = railSteps({ srv: seed('hold', 0, { was: 'search' }), me: null, title, rated: undefined, now: new Date(2026, 7, 3, 12) })
    expect(steps[0]).toMatchObject({ state: 'blocked', tone: 'waiting', meta: 'Waiting' })
  })

  it('a sent order is done throughout', () => {
    const steps = railSteps({ srv: seed('sent', 5), me: null, title, rated: undefined, now: new Date(2026, 7, 3, 12) })
    expect(steps.every((s) => s.state === 'done')).toBe(true)
  })
})

describe('moveChoices', () => {
  const every = ['search', 'search_qc', 'typing', 'hold', 'doc_req', 'fee_approval', 'eff_date', 'clarification', 'canceled']

  it('groups earlier stages, the other waiting statuses and cancel', () => {
    expect(moveChoices(seed('typing', 2), every).map((c) => `${c.group}:${c.code}`)).toEqual([
      'Back:search_qc',
      'Back:search',
      'Waiting:hold',
      'Waiting:doc_req',
      'Waiting:fee_approval',
      'Waiting:eff_date',
      'Waiting:clarification',
      'Close it:canceled',
    ])
  })

  it('on a waiting order, the stage it left comes first and the current status is left out', () => {
    const list = moveChoices(seed('hold', 1, { was: 'sq' }), every).map((c) => `${c.group}:${c.code}`)
    expect(list.slice(0, 2)).toEqual(['Back:search_qc', 'Back:search'])
    expect(list).not.toContain('Waiting:hold')
  })

  it('offers only what the allowed targets hold: no earlier stage from a waiting order, no cancel without the permission', () => {
    const allowed = ['search_qc', 'doc_req', 'fee_approval', 'eff_date', 'clarification']
    expect(moveChoices(seed('hold', 1, { was: 'sq' }), allowed).map((c) => `${c.group}:${c.code}`)).toEqual([
      'Back:search_qc',
      'Waiting:doc_req',
      'Waiting:fee_approval',
      'Waiting:eff_date',
      'Waiting:clarification',
    ])
  })
})

describe('seedRated', () => {
  it('reads the one score as the least of the three and names the rater', () => {
    expect(seedRated({ Search: { scores: { acc: 5, comp: 3, fmt: 4 }, by: 'jp' } }, name)).toEqual({ search: { score: 3, by: 'JP Ramesh' } })
  })
})

describe('tabOf', () => {
  it('opens the tab an old or new link names, and Details for anything else', () => {
    expect(['Details', 'Assignment', 'Quality', 'Costs', 'History', 'Notes', 'County links', 'county', 'Documents', 'credit card', 'Pricing', 'Nope', undefined].map((t) => tabOf(t, true))).toEqual([
      'Details',
      'Details',
      'QC Rating',
      'Credit Card',
      'History',
      'Notes',
      'County Links',
      'County Links',
      'Documents',
      'Credit Card',
      'Pricing',
      'Details',
      'Details',
    ])
  })

  it('keeps Pricing closed to someone without pricing', () => {
    expect(tabOf('Pricing', false)).toBe('Details')
  })
})
