import { useEffect, useRef, type ReactNode, type SyntheticEvent } from 'react'
import { Empty } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { List, ListItem } from '@/shared/ui/List'
import { Steps } from '@/shared/ui/Steps'
import { billingSteps, monthAfter, STEP_COPY, stepText, type BillingFacts, type BillStep } from './billingSteps'

const HOLD = 700

const pressable = (e: SyntheticEvent) => (e.target as Element).closest('button, a')

export function Held({ children, onPress }: { children: ReactNode; onPress?: (at: Element) => void }) {
  const pressed = useRef(-Infinity)
  const held = (e: SyntheticEvent) => {
    if (!pressable(e) || e.timeStamp - pressed.current >= HOLD) return false
    e.preventDefault()
    e.stopPropagation()
    return true
  }
  return (
    <div
      className="contents"
      onPointerDownCapture={held}
      onClickCapture={(e) => {
        const hit = pressable(e)
        if (held(e) || !hit || hit.hasAttribute('aria-haspopup')) return
        pressed.current = e.timeStamp
        onPress?.(hit)
      }}
    >
      {children}
    </div>
  )
}

export interface BillRow { key: string; title: ReactNode; detail: ReactNode; amount: string; action?: ReactNode }

export interface Figure { title: string; value: string; detail: string; bad?: boolean }

const Rows = ({ rows }: { rows: BillRow[] }) => (
  <List>
    {rows.map((r) => (
      <ListItem
        key={r.key}
        wrap
        title={r.title}
        detail={r.detail}
        right={
          <span className="flex flex-wrap items-center justify-end gap-3">
            <span className="font-mono tabular-nums">{r.amount}</span>
            {r.action}
          </span>
        }
      />
    ))}
  </List>
)

export function BillingMonth({ month, facts, rows, blocked, figures }: { month: string; facts: BillingFacts; rows: Record<BillStep, BillRow[]>; blocked: BillRow[]; figures: Figure[] }) {
  const steps = billingSteps(facts)
  const next = monthAfter(month)
  const last = useRef<HTMLElement | null>(null)
  const shape = steps.map((s) => `${s.id}${s.count}${s.state}`).join()
  useEffect(() => {
    const li = last.current
    last.current = null
    if (!li) return
    const t = window.setTimeout(() => {
      if (li.isConnected && document.activeElement === document.body) li.focus({ preventScroll: true })
    }, 0)
    return () => window.clearTimeout(t)
  }, [shape])
  const press = (at: Element) => {
    last.current = at.closest('li')
  }
  return (
    <div className="flex flex-col gap-6">
      <Kpis label={`${month} in figures`}>
        {figures.map((f) => (
          <Kpi key={f.title} title={f.title} value={f.value} detail={f.detail} {...(f.bad ? { valueTone: 'bad' as const } : {})} />
        ))}
      </Kpis>
      {steps.some((s) => s.count) ? (
        <Steps
          label={`Billing for ${month}`}
          steps={steps.map((s) => ({
            id: s.id,
            state: s.state,
            title: STEP_COPY[s.id].title,
            ...(s.count ? { tag: `${s.count} ${STEP_COPY[s.id].tag}` } : {}),
            text: stepText(s.id, s.state, s.count, month),
            body: (
              <Held onPress={press}>
                {rows[s.id].length ? <Rows rows={rows[s.id]} /> : null}
                {s.id === 'bill' && blocked.length ? (
                  <>
                    <h3 className="m-0 text-sm font-semibold">Cannot be billed yet</h3>
                    <Rows rows={blocked} />
                  </>
                ) : null}
              </Held>
            ),
          }))}
        />
      ) : (
        <Card>
          <Empty good title={`${month} is fully drafted`}>
            Every order sent in {month} is on a draft or an invoice. {next}’s orders can be billed from 1 {monthAfter(next).split(' ')[0]}.
          </Empty>
        </Card>
      )}
    </div>
  )
}
