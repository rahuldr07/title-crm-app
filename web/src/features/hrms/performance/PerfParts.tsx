import type { ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import { DataTable } from '@/shared/ui/DataTable'
import type { Award, Best, Step } from './perfCoach'
import { periodText, RULES, WEIGHTS, WORKFLOW, labelOf, type Measure, type Mode, type Namer, type PillTone } from '@/domain/performance/perfModel'

export function Fold({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details className="my-2.5 min-w-0 rounded-card border border-(--wm-line2) bg-card" open={open}>
      <summary className="cursor-pointer px-3.5 py-3 text-13 font-semibold text-(--wm-tile-ink)">{title}</summary>
      <div className="min-w-0 border-t border-(--wm-line2) px-3 py-2.5">{children}</div>
    </details>
  )
}

const PILL: Record<PillTone, string> = {
  good: 'bg-success-soft text-success-text',
  review: 'bg-warning-soft text-warning-text',
  pending: 'bg-surface2 text-ink2',
}

export const SnapPill = ({ tone, children }: { tone: PillTone; children: ReactNode }) => (
  <span className={cn('inline-flex w-fit max-w-full rounded-xs px-1.5 py-1 text-xs font-semibold', PILL[tone])}>{children}</span>
)

export const AwardTag = ({ award, period }: { award: Award | undefined; period?: boolean }) =>
  award ? (
    <span
      className={cn('mt-1 inline-flex w-fit max-w-full items-center gap-1 rounded-full border px-1.5 py-1 text-xs font-semibold', award.gold ? 'border-(--wm-note-line) bg-(--wm-warn) text-(--wm-warn-ink)' : 'border-(--wm-line2) bg-(--wm-tile) text-(--wm-tile-ink)')}
      title={`${periodText(award.period)} · ${award.score.toFixed(1)} / 100`}
    >
      <span aria-hidden>{award.gold ? '★' : '◆'}</span>
      {award.label}
      {period ? ` · ${periodText(award.period)}` : ''}
    </span>
  ) : null

export const BestTag = ({ best }: { best: Best | null }) =>
  best ? (
    <span className="mt-1 inline-flex w-fit max-w-full items-center gap-1 rounded-full border border-(--wm-clear-line) bg-(--wm-good) px-1.5 py-1 text-xs font-semibold text-(--wm-good-ink)" title={`Best Performance · ${periodText(best.period)}`}>
      <span aria-hidden>★</span> Best · {best.label}
    </span>
  ) : (
    <span className="text-xs text-ink2">Badge pending</span>
  )

export function BestCard({ best }: { best: Best | null }) {
  return (
    <div className="flex items-center gap-2.5 rounded-ctl border border-(--wm-clear-line) bg-(--wm-clear) px-3 py-2.5 text-(--wm-clear-ink)">
      {best ? (
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-(--wm-good) text-lg" aria-hidden>
          ★
        </span>
      ) : null}
      <div>
        <h3 className="text-sm font-semibold">{best ? `Best Performance · ${best.label}` : 'Best Performance badge pending'}</h3>
        <p className="text-xs">{best ? `${periodText(best.period)} · ${best.value} · ${best.evidence}` : 'A badge appears when a closed reporting period has measured work.'}</p>
      </div>
    </div>
  )
}

export const Bar = ({ pct, strong }: { pct: number; strong?: boolean }) => (
  <span className="block h-1.5 overflow-hidden rounded-full bg-(--wm-track)" aria-hidden>
    <span className={cn('block h-full rounded-full', strong ? 'bg-(--wm-done)' : 'bg-(--wm-h12)')} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
  </span>
)

export const TINT: Record<PillTone, string> = { good: 'bg-(--wm-good)', review: 'bg-(--wm-warn)', pending: 'bg-(--wm-tile)' }

export function Facts({ items }: { items: readonly (readonly [string, ReactNode, (ReactNode | undefined)?, (PillTone | undefined)?])[] }) {
  return (
    <dl className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-2">
      {items.map(([t, v, s, tone]) => (
        <div key={t} className={cn('min-w-0 rounded-ctl border border-(--wm-line2) p-2', TINT[tone ?? 'pending'])}>
          <dt className="text-xs text-ink2">{t}</dt>
          <dd className="my-0.5 text-base font-semibold">{v}</dd>
          {s ? <dd className="text-xs text-ink2">{s}</dd> : null}
        </div>
      ))}
    </dl>
  )
}

export const Box = ({ children, className }: { children: ReactNode; className?: string }) => (
  <section className={cn('min-w-0 rounded-card border border-(--wm-line2) bg-card', className)}>{children}</section>
)

export function Plan({ who, month, steps, missing, follow }: { who: string; month: string; steps: Step[]; missing: string[]; follow: string }) {
  return (
    <section aria-label="Monthly improvement plan">
      <h3 className="text-sm font-semibold">Monthly improvement plan · {periodText(month)}</h3>
      <p className="text-xs text-ink2">{who}</p>
      {steps.length ? (
        <ol className="mt-2 grid list-decimal gap-2 pl-6">
          {steps.map((s) => (
            <li key={s.label} className="rounded-ctl border border-(--wm-line2) px-2.5 py-2 text-xs">
              <h4 className="text-13 font-semibold">{s.label}</h4>
              <p className="my-1"><strong>Starting point</strong> {s.value} · {s.evidence}</p>
              <p className="my-1"><strong>Target</strong> {s.target}</p>
              <p className="my-1">{s.action}</p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="my-2 text-13">
          {missing.length
            ? 'The recorded metrics meet their targets or need more evidence. Gather the missing review, delivery or checkpoint data to complete the plan.'
            : 'All applicable measures meet their targets. Keep the current checks in place and review progress for any changes.'}
        </p>
      )}
      {missing.length ? <p className="text-xs text-ink2">Missing evidence · {missing.join(', ')}</p> : null}
      <p className="mt-2 rounded-ctl bg-(--wm-tile) px-2.5 py-2 text-xs"><strong>Follow-up</strong> {follow}</p>
    </section>
  )
}

export const followOf = (missing: string[]): string =>
  missing.length
    ? 'Record the missing measures as work is reviewed, then check progress after five worked days.'
    : 'After five worked days, review the same measures with the lead and compare them with this month’s baseline.'

export function Scoring({ mode, nm }: { mode: Mode; nm: Namer }) {
  const rule = mode === 'daily' ? null : RULES[mode]
  return (
    <Fold title="How badges and scores work">
      <p className="mb-2 text-13">Each employee earns a Best Performance badge for their strongest measured area in a completed period.</p>
      <DataTable
        noun="stages"
        paged={false}
        serial={false}
        frame={false}
        features={{ menu: false, resize: false, keys: false }}
        emptyText="No stages to score."
        cols={[{ l: 'Stage', w: 120, f: 0 }, { l: 'Measures', w: 260, f: 0 }, { l: 'How it works' }]}
        rows={Object.entries(WEIGHTS).map(([st, w]) => ({
          id: st,
          c: [{ raw: <b className="text-15 font-semibold text-accent-text">{nm(st)}</b>, sort: nm(st) }, { v: Object.entries(w).map(([k, n]) => `${labelOf(st, k as Measure, nm)} ${n}%`).join(' · ') }, { v: WORKFLOW[st]?.(nm) ?? '' }],
        }))}
      />
      <p className="mt-2 text-13">{nm('Search')} errors are the ratings where {nm('Search QC')} marked a defect, counted for the person who did the search.</p>
      <p className="mt-2 text-13">QC is the average of recorded reviews on a 1–5 scale. Timing counts a stage as on time when it finished within its stage budget.</p>
      <p className="mt-2 text-13">
        {rule
          ? `The ${rule.label.toLowerCase()} score uses the weights above. Eligibility requires ${rule.days} worked days, ${rule.assigned} scored assignments and data for each applicable measure. Employees tied for the top rounded score share the award.`
          : 'Daily rankings use the measured on-time percentage.'}
      </p>
    </Fold>
  )
}
