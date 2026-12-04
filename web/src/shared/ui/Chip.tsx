import { Icon } from '@/shared/ui/Icon'
import type { ReactNode } from 'react'
import { dueMeta, type Standing } from '@/domain/orders/orderState'
import { statusGlyph, type StatusGlyph } from '@/domain/orders/statusGlyph'
import { statusColour, statusName, useStatuses } from '@/domain/company/statuses'
import type { ChipKind } from '@/data/types'
import type { WireTier } from '@/domain/assignment/giveOut.api'
import { now } from '@/shared/lib/clock'
import { leftWhenStopped } from '@/shared/lib/due'
import { fmtDate, fmtTime, toIst, usDate } from '@/shared/lib/format'
import { hueOf } from '@/shared/lib/hue'
import { Zone } from './Zone'
import { PauseMark } from './IntentIcon'
import { Tip } from './Tip'

const TONE: Record<ChipKind, string> = { n: 'secondary', b: 'info', v: 'success', r: 'warning', d: 'danger' }

export function Chip({ children, kind = 'n', plain }: { children: ReactNode; kind?: ChipKind; plain?: boolean }) {
  return (
    <span className={`tf-badge tf-badge--${TONE[kind]}`}>
      {plain ? null : <i className="tf-badge__dot" />}
      {children}
    </span>
  )
}

const MARK = { done: 'M2 5.5l2.5 2.5L8 3', canceled: 'M2.5 2.5l5 5M7.5 2.5l-5 5' } as const

function StatusMark({ g }: { g: StatusGlyph }) {
  if (g.kind === 'step') return null
  if (g.kind === 'pause') return <PauseMark />
  return (
    <svg viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d={MARK[g.kind]} />
    </svg>
  )
}

const TIER: Record<WireTier, [string, ChipKind]> = { rush: ['Rush', 'd'], priority: ['Priority', 'r'], standard: ['Standard', 'n'] }

export function TierChip({ tier }: { tier: WireTier }) {
  const [label, kind] = TIER[tier]
  return <Chip kind={kind}>{label}</Chip>
}

export function Status({ code, name }: { code: string; name?: string }) {
  const statuses = useStatuses()
  const map = { [code]: [code, ''] as [string, string], ...Object.fromEntries(statuses) }
  return (
    <span className="tf-status" data-hue={hueOf(statusColour(code, statuses)) ?? undefined}>
      <span className="tf-status__dot" aria-hidden="true">
        <StatusMark g={statusGlyph(code, map)} />
      </span>
      {name ?? statusName(code, statuses)}
    </span>
  )
}

export function LateChip({ for: late }: { for: string }) {
  return (
    <span className="tf-badge tf-badge--danger tf-due__late">
      <Icon name="clock" />
      Late · {late}
    </span>
  )
}

export function Due({
  at,
  sent,
  standing,
  zone,
  days,
  bare,
  note,
  both,
  inline,
  pausedAt,
}: {
  at: Date
  sent?: Date | null | undefined
  standing?: Standing | undefined
  zone: 'ET' | 'IST'
  days?: boolean
  bare?: boolean
  note?: string | undefined
  both?: boolean
  inline?: boolean
  pausedAt?: Date | null | undefined
}) {
  const { tone, rel, late } = dueMeta(at, sent, standing, now(), days)
  const shown = zone === 'IST' ? toIst(at) : at
  const other = zone === 'IST' ? at : toIst(at)
  if (inline) {
    const otherZone = zone === 'IST' ? 'ET' : 'IST'
    return (
      <Tip text={note}>
        <span className={`tf-due tf-due--${tone} flex-row! flex-wrap items-center gap-x-2.5 gap-y-0.5`} tabIndex={note ? 0 : undefined}>
          {late && tone === 'late' ? <LateChip for={late} /> : <span className="tf-due__rel">{tone === 'paused' && pausedAt ? `Clock paused · ${leftWhenStopped(at, pausedAt)}` : rel}</span>}
          <span className="tf-due__when font-medium text-foreground">
            Due {fmtDate(shown)} {fmtTime(shown)}
            <Zone z={zone} />
          </span>
          <span className="tf-due__when">
            {usDate(other) === usDate(shown) ? '' : `${fmtDate(other)} `}
            {fmtTime(other)}
            <Zone z={otherZone} />
          </span>
          {note ? <span className="tf-due__note">{note}</span> : null}
        </span>
      </Tip>
    )
  }
  return (
    <Tip text={note}>
      <span className={`tf-due tf-due--${tone}`} tabIndex={note ? 0 : undefined}>
        {late && tone === 'late' ? <LateChip for={late} /> : <span className="tf-due__rel">{tone === 'paused' && pausedAt ? `Clock paused · ${leftWhenStopped(at, pausedAt)}` : rel}</span>}
        <span className="tf-due__when">
          {fmtDate(shown)} {fmtTime(shown)}
          {bare && !both ? null : <Zone z={zone} />}
        </span>
        {both ? (
          <span className="tf-due__when">
            {fmtDate(other)} {fmtTime(other)}
            <Zone z={zone === 'IST' ? 'ET' : 'IST'} />
          </span>
        ) : null}
        {note ? <span className="tf-due__note">{note}</span> : null}
      </span>
    </Tip>
  )
}
