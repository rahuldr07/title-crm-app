import { ASSIGN_STAGES } from '@/data/org'
import { currentBudget, currentClock, currentSla } from '@/domain/assignment/turnaround'
import { promisedSla } from '@/domain/company/companyStore'
import type { SlaRule } from '@/data/budget'

export type { SlaRule }
import { fmtDT, hrs, r2, TZ } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import type { Assignments, Order, OrderStatus, Tier } from '@/data/types'

const anyClient = (r: SlaRule) => r.cl.startsWith('—')

export const isDefaultRule = (r: SlaRule) => anyClient(r) && r.pr === 'Any'

const DEFAULT_RULE: SlaRule = { cl: '—  (default)', pr: 'Any', h: 24 }

export const defaultRule = (sla: readonly SlaRule[]): SlaRule => sla.find(isDefaultRule) ?? DEFAULT_RULE

export function slaRuleFor(client: string, product: string, SLA: readonly SlaRule[] = currentSla()): SlaRule {
  return (
    SLA.find((x) => x.cl === client && x.pr === product) ??
    SLA.find((x) => x.cl === client && x.pr === 'Any') ??
    SLA.find((x) => x.pr === product && anyClient(x)) ??
    defaultRule(SLA)
  )
}

export const slaText = (r: SlaRule, due: Date, lead = ''): string =>
  `SLA ${r.cl} × ${r.pr} = ${r.h}h → ${lead}${fmtDT(due)} ${TZ}`

export const slaHours = (o: Pick<Order, 'cl' | 'pr'>): number => slaRuleFor(o.cl, o.pr).h

export const arrivalHours = (o: Pick<Order, 'cl' | 'pr'>): number => slaRuleFor(o.cl, o.pr, promisedSla()).h

const STANDARD: Tier = { id: 'standard', n: 'Standard', mult: 1, up: 0 }

export const TIERS: Tier[] = [
  STANDARD,
  { id: 'priority', n: 'Priority', mult: 0.5, up: 4 },
  { id: 'rush', n: 'Rush', mult: 0.25, up: 9 },
]

export const tierOf = (id: string): Tier => TIERS.find((t) => t.id === id) ?? STANDARD

export interface Due {
  h: number
  at: Date
  base: number
}

export const TIER_MINIMUM_HOURS = 4
export const PRIORITY_DIVISOR = 2
export const RUSH_DIVISOR = 4

export interface TierTerms {
  priorityDivisor?: number | null | undefined
  rushDivisor?: number | null | undefined
  rushMinimumHours?: number | null | undefined
}

const divided = (base: number, divisor: number): number => Math.floor(base / divisor + 0.5)

export function tierHours(base: number, tier: string, terms: TierTerms = {}): number {
  if (tierOf(tier).mult >= 1) return Math.max(1, Math.round(base))
  const priority = Math.max(Math.min(base, TIER_MINIMUM_HOURS), divided(base, terms.priorityDivisor || PRIORITY_DIVISOR))
  if (tier === 'priority') return priority
  const floor = Math.min(base, terms.rushMinimumHours || TIER_MINIMUM_HOURS)
  const rush = Math.max(floor, divided(base, terms.rushDivisor || RUSH_DIVISOR))
  return Math.max(Math.min(rush, priority), floor)
}

export function minimumFor(tier: string, terms: TierTerms = {}): number {
  return tier === 'rush' ? terms.rushMinimumHours || TIER_MINIMUM_HOURS : TIER_MINIMUM_HOURS
}

export function divisorFor(tier: string, terms: TierTerms = {}): number {
  if (tier === 'priority') return terms.priorityDivisor || PRIORITY_DIVISOR
  if (tier === 'rush') return terms.rushDivisor || RUSH_DIVISOR
  return 1
}

export function dueFor(client: string, product: string, tier: string, terms: TierTerms = {}, from?: Date): Due {
  const base = slaRuleFor(client, product).h
  const h = tierHours(base, tier, terms)
  return { h, at: hrs(h, from), base }
}

const sharesFor = (pr: string): Record<string, number> => {
  const b = currentBudget()
  return b.over.find((x) => x.pr === pr)?.shares ?? b.base
}

export const shareTotal = (sh: Record<string, number>) =>
  ASSIGN_STAGES.reduce((a, st) => a + (sh[st] ?? 0), 0)

export const budgetOK = (sh: Record<string, number>) => Math.round(shareTotal(sh)) === 100

export interface Checkpoint {
  stage: string
  pct: number
  hours: number
  by: number
}

const cpCache = new Map<string, Checkpoint[]>()

export function stageWindows(slaH: number, buffer: number, shares: Record<string, number>): Checkpoint[] {
  const win = slaH * (1 - buffer / 100)
  let cum = 0
  return ASSIGN_STAGES.map((st) => {
    const h = (win * (shares[st] ?? 0)) / 100
    cum += h
    return { stage: st, pct: shares[st] ?? 0, hours: h, by: cum }
  })
}

export function checkpoints(slaH: number, pr: string): Checkpoint[] {
  const sh = sharesFor(pr)
  const buffer = currentBudget().buffer
  const key = `${slaH}|${pr}|${buffer}|${JSON.stringify(sh)}`
  const hit = cpCache.get(key)
  if (hit) return hit
  const out = stageWindows(slaH, buffer, sh)
  cpCache.set(key, out)
  return out
}

export type Plannable = Pick<Order, 'cl' | 'pr' | 'recv'> & {
  done?: boolean
  a?: Assignments
  stt?: OrderStatus
  was?: OrderStatus
}

export const STAGE_STATUS: Record<string, OrderStatus> = {
  Search: 'search',
  'Search QC': 'sq',
  Typing: 'typing',
  'Typing QC': 'tqc',
  RTS: 'rts',
  'Doc Req': 'docreq',
}

const PAST_EVERY_STAGE: OrderStatus[] = ['upload', 'sent', 'canc']

export const DOC_REQ = 'Doc Req'

const HELD_STATUSES: readonly OrderStatus[] = ['hold', 'docreq', 'fee', 'eff', 'clar']

export const isHeld = (stt: OrderStatus | undefined): boolean => !!stt && HELD_STATUSES.includes(stt)

const PAUSE_KEY: Partial<Record<OrderStatus, string>> = { hold: 'Hold', docreq: 'Doc Req', fee: 'Fee Approval', eff: 'Eff Date', clar: 'Clarification' }

export const pausesClock = (stt: OrderStatus | undefined): boolean => {
  const key = stt ? PAUSE_KEY[stt] : undefined
  return !!key && currentClock().pause[key] === true
}

const ownersOf = (o: Plannable) => o.a ?? {}

export function curIdx(o: Plannable): number {
  if (o.done) return ASSIGN_STAGES.length
  if (o.stt) {
    if (PAST_EVERY_STAGE.includes(o.stt)) return ASSIGN_STAGES.length
    const on = isHeld(o.stt) && o.was ? o.was : o.stt
    const at = ASSIGN_STAGES.findIndex((st) => STAGE_STATUS[st] === on)
    if (at >= 0) return at
  }
  const own = ownersOf(o)
  let last = -1
  ASSIGN_STAGES.forEach((st, i) => {
    if (own[st]) last = i
  })
  return last
}

export const curStageOf = (o: Plannable): string | null => {
  const i = curIdx(o)
  return i < 0 ? (ASSIGN_STAGES[0] ?? null) : i >= ASSIGN_STAGES.length ? null : (ASSIGN_STAGES[i] ?? null)
}

interface PlanRow extends Checkpoint {
  at: Date
  done: boolean
  current: boolean
  behind: boolean
}

export interface OrderPlan {
  rule: SlaRule
  buffer: number
  slaH: number
  rows: PlanRow[]
  elapsed: number
  needs: number
  remaining: number
  behind: boolean
  doomed: boolean
  short: number
}

export function orderPlan(o: Plannable): OrderPlan {
  const rule = slaRuleFor(o.cl, o.pr)
  const h = rule.h
  const cps = checkpoints(h, o.pr)
  const i = curIdx(o)
  const elapsed = (now().getTime() - o.recv.getTime()) / 36e5

  const rows: PlanRow[] = cps.map((c, idx) => ({
    ...c,
    at: new Date(o.recv.getTime() + c.by * 36e5),
    done: idx < i,
    current: idx === i,
    behind: idx >= i && elapsed > c.by,
  }))

  const at = Math.max(0, i)
  const cur = cps[at]
  const left = cur ? Math.max(0, cur.by - elapsed) + cps.slice(at + 1).reduce((a, c) => a + c.hours, 0) : 0
  const remaining = h - elapsed

  return {
    rule,
    buffer: currentBudget().buffer,
    slaH: h,
    rows,
    elapsed,
    needs: left,
    remaining,
    behind: rows.some((r) => r.behind),
    doomed: !o.done && left > remaining,
    short: r2(left - remaining),
  }
}

export const orderAtRisk = (o: Plannable) => !o.done && orderPlan(o).doomed

export const hh = (h: number) => (h >= 1 ? `${Math.round(h * 10) / 10}h` : `${Math.round(h * 60)}m`)

export const timeAllowed = (h: number): string => {
  const m = Math.round(Math.abs(h) * 60)
  const whole = Math.floor(m / 60)
  const left = m % 60
  return whole && left ? `${whole} h ${left} min` : whole ? `${whole} h` : `${left} min`
}
