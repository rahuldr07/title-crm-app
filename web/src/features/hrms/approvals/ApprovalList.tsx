import { useEffect, useRef, useState, type ReactNode } from 'react'
import { rowLabel, type ApprovalRow } from '@/domain/approvals/approvals'
import { useVariant } from '@/shared/lib/appearance'
import { DecideButtons } from '@/shared/ui/DecideButtons'
import { ApprovalCard } from '@/shared/ui/RequestCard'
import { KIND_NOUN, nextFocus } from './approvalsView'

export type Outcome = 'approved' | 'declined'

export function ApprovalList({
  rows,
  busy,
  server,
  empty,
  onDecided,
  onRefused,
}: {
  rows: readonly ApprovalRow[]
  busy: boolean
  server: boolean
  empty: ReactNode
  onDecided: (row: ApprovalRow, outcome: Outcome, note?: string) => void
  onRefused: (fault: string) => void
}) {
  const ui = useVariant()
  const reference = ui === 'reference'
  const box = useRef<HTMLDivElement>(null)
  const left = useRef<{ id: string; index: number; at: number } | null>(null)
  const [, wake] = useState(0)
  useEffect(() => {
    const was = left.current
    if (!was) return
    const late = performance.now() - was.at > 5000
    if (!late && rows.some((r) => r.id === was.id)) return
    left.current = null
    if (late) return
    const cards = box.current?.querySelectorAll<HTMLElement>(':scope > article') ?? []
    const next = nextFocus(was.index, cards.length)
    ;(next === null ? box.current : cards[next])?.focus()
  })
  return (
    <div ref={box} tabIndex={-1} aria-label="Requests waiting" className={rows.length && reference ? 'tf-reqs' : 'grid gap-3'}>
      {rows.length
        ? rows.map((row, index) => {
            const sent: { outcome: Outcome; note?: string } = { outcome: 'approved' }
            return (
              <ApprovalCard
                key={row.id}
                line={reference}
                who={row.who}
                kind={rowLabel(row, ui)}
                {...(row.flags.length ? { status: { kind: 'r' as const, label: row.flags.join(' · ') } } : {})}
                fact={row.fact}
                facts={row.facts}
                {...(row.note ? { note: { from: row.who.split(' ')[0] ?? row.who, text: row.note } } : {})}
                actions={
                  <DecideButtons
                    inline={!reference}
                    can
                    {...(reference ? { about: `${row.who} · ${row.label}` } : {})}
                    why=""
                    busy={busy}
                    noun={KIND_NOUN[row.kind]}
                    rec={row.who}
                    {...(server ? {} : { ask: 'Reason (optional)' })}
                    onSettled={(fault) => {
                      if (fault) return onRefused(fault)
                      left.current = { id: row.id, index, at: performance.now() }
                      wake((n) => n + 1)
                      onDecided(row, sent.outcome, sent.note)
                    }}
                    onDecide={(d, note) => {
                      sent.outcome = d === 'approved' ? 'approved' : 'declined'
                      if (note) sent.note = note
                      return row.decide(sent.outcome, note)
                    }}
                  />
                }
              />
            )
          })
        : empty}
    </div>
  )
}
