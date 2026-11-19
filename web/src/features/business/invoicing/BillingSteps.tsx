import { useEffect, useRef, type ReactNode } from 'react'
import { Empty } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { List, ListItem } from '@/shared/ui/List'
import { Held } from '@/shared/ui/Held'
import { LinkButton } from '@/shared/ui/Button'
import { Steps } from '@/shared/ui/Steps'
import { billingSteps, monthAfter, STEP_COPY, stepText, type BillingFacts, type BillStep } from './billingMonth'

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

export function BillingMonth({ month, facts, rows, blocked, figures, onAll }: { month: string; onAll: () => void; facts: BillingFacts; rows: Record<BillStep, BillRow[]>; blocked: BillRow[]; figures: Figure[] }) {
  const steps = billingSteps(facts)
  const next = monthAfter(month)
  const last = useRef<HTMLElement | null>(null)
  const shape = steps.map((s) => `${s.id}${s.count}${s.state}`).join()
  useEffect(() => {
    const li = last.current
    last.current = null
    if (!li) return
    const fallen = () => document.activeElement === document.body || document.activeElement?.tagName === 'MAIN'
    const ts = [0, 150, 400].map((ms) => window.setTimeout(() => {
      if (li.isConnected && fallen()) li.focus({ preventScroll: true })
    }, ms))
    return () => ts.forEach((t) => window.clearTimeout(t))
  }, [shape])
  const press = (at: Element) => {
    last.current = at.closest('ol > li')
  }
  return (
    <div className="flex flex-col gap-(--stack)">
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
            text:
              s.state === 'todo' && s.count ? (
                <>
                  Comes after the step above. To work these now, open{' '}
                  <LinkButton className="pointer-coarse:min-h-11 max-sm:min-h-11" onClick={onAll}>
                    All invoices
                  </LinkButton>
                  .
                </>
              ) : (
                stepText(s.id, s.state, month)
              ),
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
