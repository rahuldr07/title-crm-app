import type { ReactNode } from 'react'
import { DetailRow } from '@/shared/ui/DetailList'
import { List, ListItem } from '@/shared/ui/List'
import { Inline } from '@/shared/ui/Layout'
import { Label } from '@/shared/ui/Card'
import { Banner } from '@/shared/ui/Banner'

export const SPLIT = 'grid items-start gap-5 min-[1081px]:grid-cols-2'

type Tone = 'warn' | 'ok'

const FIGURE = 'font-mono tabular-nums whitespace-nowrap'

const toneClass = (tone: Tone | undefined) => (tone ? `text-${tone}` : '')

export function Money({ label, value, tone }: { label: string; value: string; tone?: Tone | undefined }) {
  return <DetailRow label={label} value={<b className={`${FIGURE} ${toneClass(tone)}`}>{value}</b>} />
}

export function Total({ label, value, tone }: { label: string; value: string; tone?: Tone | undefined }) {
  return (
    <Inline align={false} justify="space-between" className="pt-3 pb-0 px-0 text-base">
      <b>{label}</b>
      <b className={`${FIGURE} ${toneClass(tone)}`}>{value}</b>
    </Inline>
  )
}

export function NetPay({ title, words, paid }: { title: string; words: ReactNode; paid: boolean }) {
  return (
    <div className={`mt-4.5 rounded-md px-4 py-3.5 ${paid ? 'bg-tone-success-soft' : 'bg-muted'}`}>
      <Inline gap={12} align="flex-start">
        <span className={`text-base ${paid ? 'text-success-strong' : ''}`} aria-hidden="true">{paid ? '✓' : '○'}</span>
        <div>
          <b className="text-base">{title}</b>
          <div className="text-13">{words}</div>
        </div>
      </Inline>
    </div>
  )
}

export function Reasons({ rows }: { rows: { head: string; detail: string }[] }) {
  return (
    <>
      <Label>How these figures were arrived at</Label>
      <List bare>
        {rows.map((w) => (
          <ListItem key={w.head} title={w.head} detail={w.detail} />
        ))}
      </List>
    </>
  )
}

export function DraftMark({ state }: { state: string }) {
  return (
    <>
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 h-full w-full" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid meet">
        <text x="200" y="170" textAnchor="middle" transform="rotate(-28 200 150)" fill="var(--warning-strong)" fillOpacity="0.12" fontSize="110" fontWeight="800">
          DRAFT
        </text>
      </svg>
      <Banner tone="warning" title="DRAFT — not final">
        This payroll run is {state}. The figures can still change, nothing has been paid on them, and the person cannot see this payslip yet.
      </Banner>
    </>
  )
}
