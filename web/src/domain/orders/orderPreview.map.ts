import { etWall } from './orders.map'
import { stageLabel } from './stageLabel'
import { istClock, istDay, dayLabel } from '@/shared/lib/ist'
import type { LinkStatus } from '@/data/types'
import type { WirePreview } from './orderPreview.api'

export interface PreviewLine {
  label: string
  amount: string
}

interface PreviewWho {
  stage: string
  name: string | null
  why: string | null
}

interface PreviewCounty {
  name: string
  state: string
  links: { kind: string; status: LinkStatus }[]
  failing: number
  healthy: boolean
}

export interface PreviewView {
  dueEt: Date
  dueIst: string
  hours: number
  promiseHours: number
  fee: string | null
  lines: PreviewLine[]
  who: PreviewWho[]
  unplaced: number
  county: PreviewCounty | null
}

const HEALTH: Record<string, LinkStatus> = {
  unchecked: 'unchecked',
  ok: 'ok',
  broken: 'broken',
  moved: 'moved',
  login_required: 'auth',
  slow: 'slow',
}

const TIERS: Record<string, string> = { priority: 'Priority surcharge', rush: 'Rush surcharge' }

export function istDue(instant: string): string {
  const at = new Date(instant)
  return `${dayLabel(istDay(at))} ${istClock(at)}`
}

export function linesOf(p: WirePreview): PreviewLine[] {
  if (!p.pricing) return []
  const b = p.pricing.breakdown
  const text = (k: string): string => (typeof b[k] === 'string' ? b[k] : '0.00')
  const surcharge = text('surcharge')
  return [
    { label: 'Rate card', amount: text('base') },
    ...(Number(surcharge) > 0 ? [{ label: TIERS[p.tier] ?? 'Surcharge', amount: surcharge }] : []),
    { label: 'Total', amount: p.pricing.fee },
  ]
}

export function previewView(p: WirePreview, stageName: (stage: string) => string): PreviewView {
  return {
    dueEt: etWall(p.due_at),
    dueIst: istDue(p.due_at),
    hours: p.turnaround_hours,
    promiseHours: p.promise_hours,
    fee: p.pricing ? p.pricing.fee : null,
    lines: linesOf(p),
    who: p.assignees.map((a) => ({
      stage: stageName(stageLabel(a.stage)),
      name: a.placed ? a.name : null,
      why: a.placed ? a.reason : (a.detail ?? a.cause),
    })),
    unplaced: p.assignees.filter((a) => !a.placed).length,
    county: p.county
      ? {
          name: p.county.name,
          state: p.county.state,
          links: p.county.links.map((l) => ({ kind: l.kind, status: l.url ? (HEALTH[l.health] ?? 'unchecked') : 'none' })),
          failing: p.county.failing,
          healthy: p.county.healthy,
        }
      : null,
  }
}
