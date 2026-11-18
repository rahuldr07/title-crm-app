import type { CSSProperties, ReactNode } from 'react'
import { dueMeta, type Standing } from '@/domain/orders/orderState'
import { statusGlyph, type StatusGlyph } from '@/domain/orders/statusGlyph'
import { statusColour, statusName, useStatuses } from '@/domain/company/statuses'
import type { ChipKind } from '@/data/types'
import { now } from '@/shared/lib/clock'
import { fmtDate, fmtTime, toIst } from '@/shared/lib/format'
import { Zone } from './Zone'

export const cellChips = '[&_.tf-badge]:max-w-full [&_.tf-badge]:whitespace-normal [&_.tf-badge]:wrap-anywhere'

const TONE: Record<ChipKind, string> = { n: 'secondary', b: 'info', v: 'success', r: 'warning', d: 'danger' }

export const KIND_VAR: Record<ChipKind, string> = { n: 'var(--primary)', b: 'var(--info)', v: 'var(--success)', r: 'var(--warning)', d: 'var(--destructive)' }

export function Chip({ children, kind = 'n', plain }: { children: ReactNode; kind?: ChipKind; plain?: boolean }) {
  return (
    <span className={`tf-badge tf-badge--${TONE[kind]}`}>
      {plain ? null : <i className="tf-badge__dot" />}
      {children}
    </span>
  )
}

const MARK = { pause: 'M3 2v6M7 2v6', done: 'M2 5.5l2.5 2.5L8 3', canceled: 'M2.5 2.5l5 5M7.5 2.5l-5 5' } as const

function StatusMark({ g }: { g: StatusGlyph }) {
  if (g.kind === 'step') return <>{g.n}</>
  return (
    <svg viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d={MARK[g.kind]} />
    </svg>
  )
}

export function Status({ code }: { code: string }) {
  const statuses = useStatuses()
  const map = { [code]: [code, ''] as [string, string], ...Object.fromEntries(statuses) }
  return (
    <span className="tf-status" style={{ '--c': statusColour(code, statuses) } as CSSProperties}>
      <span className="tf-status__glyph" aria-hidden="true">
        <StatusMark g={statusGlyph(code, map)} />
      </span>
      {statusName(code, statuses)}
    </span>
  )
}

export function Due({
  at,
  sent,
  standing,
  zone,
  days,
}: {
  at: Date
  sent?: Date | null | undefined
  standing?: Standing | undefined
  zone: 'ET' | 'IST'
  days?: boolean
}) {
  const { tone, rel } = dueMeta(at, sent, standing, now(), days)
  const shown = zone === 'IST' ? toIst(at) : at
  return (
    <span className={`tf-due tf-due--${tone}`}>
      <span className="tf-due__when">
        {fmtDate(shown)} {fmtTime(shown)}{' '}
        <Zone z={zone} />
      </span>
      <span className="tf-due__rel">{rel}</span>
    </span>
  )
}
