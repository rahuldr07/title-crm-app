import type { ReactNode } from 'react'
import { DetailRow } from '@/shared/ui/DetailList'
import { List, ListItem } from '@/shared/ui/List'
import { Inline } from '@/shared/ui/Layout'
import { Label } from '@/shared/ui/Card'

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

export function NetPay({ title, words }: { title: string; words: ReactNode }) {
  return (
    <div className="mt-4.5 rounded-md bg-tone-success-soft px-4 py-3.5">
      <Inline gap={12} align="flex-start">
        <span className="text-success-strong text-base">✓</span>
        <div>
          <b className="text-base">{title}</b>
          <div className="tf-muted text-13">{words}</div>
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
