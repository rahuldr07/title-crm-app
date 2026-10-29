import type { ServerOrder } from '@/data/types'
import type { RatedStage, RatingBody, WireEntry, WireRating, Window } from './quality.api'
import { iso } from '@/shared/lib/format'
import type { Span } from '@/shared/lib/range'

export const DEFAULT_DEFECT_AT = 3

export const RATED_STAGES: readonly RatedStage[] = ['search', 'typing']

const CHECKER: Record<RatedStage, string> = { search: 'search_qc', typing: 'typing_qc' }

export const STAGE_TITLE: Record<string, string> = { search: 'Search', typing: 'Typing' }

export interface Figures {
  count: number
  accuracy: number | null
  completeness: number | null
  format: number | null
  overall: number | null
  defects: number
  defectRate: number | null
}

interface WireFigures {
  count: number
  accuracy: string | null
  completeness: string | null
  format: string | null
  overall: string | null
  defects: number
  defect_rate: string | null
}

const num = (v: string | null): number | null => (v === null ? null : Number(v))

export const figuresFrom = (w: WireFigures): Figures => ({
  count: w.count,
  accuracy: num(w.accuracy),
  completeness: num(w.completeness),
  format: num(w.format),
  overall: num(w.overall),
  defects: w.defects,
  defectRate: num(w.defect_rate),
})

export function combine(list: readonly Figures[]): Figures {
  const count = list.reduce((a, f) => a + f.count, 0)
  const defects = list.reduce((a, f) => a + f.defects, 0)
  const mean = (pick: (f: Figures) => number | null): number | null =>
    count ? Math.round((list.reduce((a, f) => a + (pick(f) ?? 0) * f.count, 0) / count) * 100) / 100 : null
  return {
    count,
    accuracy: mean((f) => f.accuracy),
    completeness: mean((f) => f.completeness),
    format: mean((f) => f.format),
    overall: mean((f) => f.overall),
    defects,
    defectRate: count ? Math.round((defects / count) * 10000) / 100 : null,
  }
}

export const scoreText = (v: number | null): string => (v === null ? '—' : v.toFixed(2))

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
  accuracy: number
  completeness: number
  format: number
  overall: number
  defect: boolean
  lowest: string | null
  note: string | null
  at: Date
}

export const entryFrom = (w: WireEntry): Entry => ({
  id: w.id,
  order: w.order_number,
  stage: w.stage,
  ratedId: w.rated_id,
  raterId: w.rater_id,
  accuracy: w.accuracy,
  completeness: w.completeness,
  format: w.format,
  overall: Number(w.overall),
  defect: w.defect,
  lowest: w.lowest_criterion,
  note: w.note,
  at: new Date(w.rated_at),
})

export interface Draft {
  accuracy: string
  completeness: string
  format: string
  note: string
}

export const EMPTY_DRAFT: Draft = { accuracy: '', completeness: '', format: '', note: '' }

const SCORE = /^[1-5]$/

export function draftProblem(d: Draft): string | null {
  const missing = (['accuracy', 'completeness', 'format'] as const).filter((k) => !SCORE.test(d[k]))
  if (missing.length) return `Score ${missing.join(', ')} from 1 to 5 first.`
  return null
}

export const draftBody = (stage: RatedStage, d: Draft): RatingBody => ({
  stage,
  accuracy: Number(d.accuracy),
  completeness: Number(d.completeness),
  format: Number(d.format),
  ...(d.note.trim() ? { note: d.note.trim() } : {}),
})

export const isDefectDraft = (d: Draft, threshold: number): boolean => {
  const scores = [d.accuracy, d.completeness, d.format]
  return scores.every((s) => SCORE.test(s)) && Math.min(...scores.map(Number)) <= threshold
}

export const draftFrom = (r: WireRating): Draft => ({
  accuracy: String(r.accuracy),
  completeness: String(r.completeness),
  format: String(r.format),
  note: r.note ?? '',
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

export const defectLine = (threshold: number): string => `A score of ${threshold} or below on any criterion counts as a defect.`

