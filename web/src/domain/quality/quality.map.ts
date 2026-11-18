import type { ServerOrder } from '@/data/types'
import type { LoggedQc, QcEntry } from '@/data/quality'
import type { RatedStage, WireEntry, Window } from './quality.api'
import { iso } from '@/shared/lib/format'
import type { Span } from '@/shared/lib/range'

export const DEFAULT_DEFECT_AT = 3

const CHECKER: Record<RatedStage, string> = { search: 'search_qc', typing: 'typing_qc' }

export const STAGE_TITLE: Record<string, string> = { search: 'Search', typing: 'Typing' }

export interface Figures {
  count: number
  score: number | null
  defects: number
  defectRate: number | null
}

interface WireFigures {
  count: number
  score: string | null
  defects: number
  defect_rate: string | null
}

const num = (v: string | null): number | null => (v === null ? null : Number(v))

export const figuresFrom = (w: WireFigures): Figures => ({
  count: w.count,
  score: num(w.score),
  defects: w.defects,
  defectRate: num(w.defect_rate),
})

export function combine(list: readonly Figures[]): Figures {
  const count = list.reduce((a, f) => a + f.count, 0)
  const defects = list.reduce((a, f) => a + f.defects, 0)
  return {
    count,
    score: count ? Math.round((list.reduce((a, f) => a + (f.score ?? 0) * f.count, 0) / count) * 100) / 100 : null,
    defects,
    defectRate: count ? Math.round((defects / count) * 10000) / 100 : null,
  }
}

export const scoreOf = (e: { score?: number; acc: number; comp: number; fmt: number }): number => e.score ?? Math.min(e.acc, e.comp, e.fmt)

export const scoreWord = (v: number, scale: readonly string[]): string => scale[Math.round(v) - 1] ?? ''

export function scoreText(v: number | null, scale: readonly string[]): string {
  if (v === null) return '—'
  const shown = v.toFixed(1)
  return `${shown} ${scoreWord(Number(shown), scale)}`.trim()
}

export const seedEntry = (r: LoggedQc): QcEntry => ({ ...r, score: scoreOf(r) })

export const rateText = (v: number | null): string => (v === null ? '—' : `${v.toFixed(v % 1 === 0 ? 0 : 1)}%`)

export function windowFor(range: Span, extra: Pick<Window, 'stage' | 'person_id' | 'limit'> = {}): Window {
  return { since: iso(range.from), until: iso(range.to), ...extra }
}

export interface Entry {
  id: string
  order: string
  stage: RatedStage
  ratedId: string
  raterId: string
  score: number
  defect: boolean
  note: string | null
  at: Date
}

export const entryFrom = (w: WireEntry): Entry => ({
  id: w.id,
  order: w.order_number,
  stage: w.stage,
  ratedId: w.rated_id,
  raterId: w.rater_id,
  score: w.score,
  defect: w.defect,
  note: w.note,
  at: new Date(w.rated_at),
})

export interface Chance {
  ok: boolean
  why: string | null
  ratedId: string | null
}

export function rateChance(srv: ServerOrder, stage: RatedStage, me: string | null, ratesAny: boolean): Chance {
  const work = srv.stages.find((s) => s.stage === stage)
  const checker = srv.stages.find((s) => s.stage === CHECKER[stage])
  const title = STAGE_TITLE[stage] ?? stage
  if (srv.code === 'canceled') return { ok: false, why: 'A canceled order cannot be rated.', ratedId: null }
  if (!work || work.status !== 'finished' || !work.finishedBy)
    return { ok: false, why: `${title} is not finished yet, so there is nothing to rate.`, ratedId: null }
  if (!checker || (checker.status !== 'in_progress' && checker.status !== 'finished'))
    return { ok: false, why: `${title} is rated while its QC stage is open. That stage has not started.`, ratedId: work.finishedBy }
  if (me && work.finishedBy === me) return { ok: false, why: `${title} is your own work, and nobody rates their own stage.`, ratedId: work.finishedBy }
  const holder = checker.status === 'finished' ? checker.finishedBy : checker.assignee
  if (holder ? holder !== me : !ratesAny) {
    const why = !holder
      ? `Nobody holds the QC stage yet, so a lead or an admin rates ${title}.`
      : checker.status === 'finished'
        ? `Only the person who finished the QC stage can change the ${title} rating.`
        : `${title} is rated by the person holding the QC stage; a lead can take the QC stage first.`
    return { ok: false, why, ratedId: work.finishedBy }
  }
  return { ok: true, why: null, ratedId: work.finishedBy }
}

export const defectLine = (threshold: number): string => `A score of ${threshold} or below counts as a defect.`

