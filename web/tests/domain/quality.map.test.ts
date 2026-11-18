import { describe, expect, it } from 'vitest'
import {
  combine,
  entryFrom,
  figuresFrom,
  rateChance,
  rateText,
  scoreOf,
  scoreText,
  scoreWord,
  seedEntry,
  windowFor,
} from '@/domain/quality/quality.map'
import { setClock } from './clock'
import { windowOf } from '@/domain/quality/qualityView'
import type { WireEntry } from '@/domain/quality/quality.api'
import type { ServerOrder, ServerStage } from '@/data/types'
import type { LoggedQc } from '@/data/quality'
import { SCALE } from '@/data/workflow'

const stage = (name: string, status: ServerStage['status'], by: string | null = null, assignee: string | null = null): ServerStage => ({ stage: name, name, status, checkpoint: null, finished: null, finishedBy: by, assignee, workingSince: null })

const order = (stages: ServerStage[], code = 'typing'): ServerOrder =>
  ({ uuid: 'o1', version: 1, code, resume: null, standing: 'open', slaStanding: null, tier: 'standard', promiseHours: 24, turnaroundHours: 24, clientId: 'c', productId: 'p', feeText: null, dueIso: '', pausedIso: null, stages, cancelReason: null, cancelNote: null, reopenReason: null, reopenNote: null, waiting: null, holder: null, sentBack: false, charges: 0, viewer: null })

describe('figuresFrom and combine', () => {
  it('reads the server decimals and keeps absent figures absent', () => {
    expect(figuresFrom({ count: 4, score: '4.50', defects: 1, defect_rate: '25.00' })).toEqual({ count: 4, score: 4.5, defects: 1, defectRate: 25 })
    expect(figuresFrom({ count: 0, score: null, defects: 0, defect_rate: null }).score).toBeNull()
  })
  it('weights groups by how many ratings each holds', () => {
    const a = { count: 1, score: 5, defects: 0, defectRate: 0 }
    const b = { count: 3, score: 3, defects: 3, defectRate: 100 }
    expect(combine([a, b])).toMatchObject({ count: 4, score: 3.5, defects: 3, defectRate: 75 })
    expect(combine([]).score).toBeNull()
  })
  it('prints a score to one decimal with the word of its rounded value', () => {
    expect(scoreText(null, SCALE)).toBe('—')
    expect(scoreText(4.46, SCALE)).toBe('4.5 Good')
    expect(scoreText(3.2, SCALE)).toBe('3.2 MIS')
    expect(scoreText(4, ['Bad', 'Poor', 'Fair', 'Fine', 'Great'])).toBe('4.0 Fine')
    expect(rateText(25)).toBe('25%')
    expect(rateText(12.5)).toBe('12.5%')
    expect(rateText(null)).toBe('—')
  })
})

describe('scoreOf', () => {
  it('scoreOf takes the least of three seed criteria', () => {
    expect(scoreOf({ acc: 5, comp: 2, fmt: 4 })).toBe(2)
    expect(scoreOf({ acc: 5, comp: 5, fmt: 5 })).toBe(5)
  })
  it('scoreOf prefers the server score', () => {
    expect(scoreOf({ score: 4, acc: 2, comp: 5, fmt: 5 })).toBe(4)
  })
  it('scores an old seed rating as the least of its three criteria', () => {
    const r = { acc: 5, comp: 3, fmt: 4 } as LoggedQc
    expect(seedEntry(r).score).toBe(3)
    expect(seedEntry({ ...r, comp: 5, fmt: 5 }).score).toBe(5)
  })
  it('scoreWord gives nothing outside 1 to 5 and rounds between', () => {
    expect(scoreWord(0, SCALE)).toBe('')
    expect(scoreWord(6, SCALE)).toBe('')
    expect(scoreWord(3.4, SCALE)).toBe('MIS')
    expect(scoreWord(4.5, SCALE)).toBe('Good')
  })
})

describe('entryFrom', () => {
  it('maps a rating entry with its one score', () => {
    const w: WireEntry = { id: 'e', order_id: 'o', order_number: 'ORD-7', client_id: 'c', stage: 'typing', rated_id: 'p', rater_id: 'q', score: 3, defect: true, note: null, rated_at: '2026-08-03T10:00:00Z' }
    expect(entryFrom(w)).toMatchObject({ order: 'ORD-7', score: 3, defect: true, ratedId: 'p', raterId: 'q' })
  })
})

describe('rateChance', () => {
  const done = [stage('search', 'finished', 'p1'), stage('search_qc', 'in_progress', null, 'q'), stage('typing', 'assigned'), stage('typing_qc', 'unplaced')]
  it('allows a finished stage whose QC is open, to someone else', () => {
    expect(rateChance(order(done), 'search', 'q', true)).toEqual({ ok: true, why: null, ratedId: 'p1' })
  })
  it('refuses your own work', () => {
    expect(rateChance(order(done), 'search', 'p1', true)).toMatchObject({ ok: false, why: expect.stringMatching(/your own work/) })
  })
  it('refuses a stage that is not finished or whose QC has not opened', () => {
    expect(rateChance(order(done), 'typing', 'q', true)).toMatchObject({ ok: false, why: expect.stringMatching(/not finished/) })
    const early = [stage('search', 'finished', 'p1'), stage('search_qc', 'assigned')]
    expect(rateChance(order(early), 'search', 'q', true)).toMatchObject({ ok: false, why: expect.stringMatching(/QC stage is open/), ratedId: 'p1' })
  })
  it('refuses a canceled order', () => {
    expect(rateChance(order(done, 'canceled'), 'search', 'q', true).ok).toBe(false)
  })
  it('lets only the QC holder rate while QC is open, and only its finisher once it is done', () => {
    expect(rateChance(order(done), 'search', 'lead', true)).toMatchObject({ ok: false, why: expect.stringMatching(/holding the QC stage/) })
    const empty = [stage('search', 'finished', 'p1'), stage('search_qc', 'in_progress')]
    expect(rateChance(order(empty), 'search', 'q', false)).toMatchObject({ ok: false, why: expect.stringMatching(/Nobody holds/) })
    expect(rateChance(order(empty), 'search', 'lead', true).ok).toBe(true)
    const closed = [stage('search', 'finished', 'p1'), stage('search_qc', 'finished', 'q', 'q')]
    expect(rateChance(order(closed), 'search', 'q', false).ok).toBe(true)
    expect(rateChance(order(closed), 'search', 'lead', true)).toMatchObject({ ok: false, why: expect.stringMatching(/finished the QC stage/) })
  })
})

describe('windows', () => {
  it('sends the range as days', () => {
    expect(windowFor({ from: new Date(2026, 7, 1), to: new Date(2026, 7, 3) }, { stage: 'search' })).toEqual({ since: '2026-08-01', until: '2026-08-03', stage: 'search' })
  })
  it('counts a period back from the real day, not the pinned seed day', () => {
    setClock(() => new Date(2026, 9, 14, 9, 0))
    expect(windowOf('all')).toEqual({})
    expect(windowOf('30')).toEqual({ since: '2026-09-15', until: '2026-10-14' })
    expect(windowOf('90')).toEqual({ since: '2026-07-17', until: '2026-10-14' })
  })
})
