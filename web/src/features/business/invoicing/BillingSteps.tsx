import { useEffect, useRef, type ReactNode } from 'react'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Card, CardHead } from '@/shared/ui/Card'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { Held } from '@/shared/ui/Held'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { useVariant } from '@/shared/lib/appearance'
import { MainBillingMonth } from './original/BillingSteps'
import { billingSteps, monthAfter, STEP_COPY, stepText, type BillingFacts, type BillStep } from './billingMonth'

export interface BillRow { key: string; title: ReactNode; detail: ReactNode; amount: string; action?: ReactNode }

interface Figure { title: string; value: string; detail: string; bad?: boolean }

const SHOWN = 5

const STATE_WORD = { done: ['Done', 'v'], now: ['Current step', 'b'], todo: ['Pending', 'n'] } as const

const Rows = ({ rows }: { rows: BillRow[] }) => (
  <MatrixTable label="Billing step" className="tf-table--num">
      <thead>
        <tr>
          <Th className="tf-table__no">S.No.</Th>
          <Th>Client</Th>
          <Th>Details</Th>
          <Th num>Amount</Th>
          <Th>Action</Th>
        </tr>
      </thead>
      <tbody>
        {rows.slice(0, SHOWN).map((r, n) => (
          <tr key={r.key}>
            <td className="tf-table__no">{n + 1}</td>
            <td>{r.title}</td>
            <td>{r.detail}</td>
            <td className="text-right font-mono tabular-nums">{r.amount}</td>
            <td>{r.action}</td>
          </tr>
        ))}
      </tbody>
  </MatrixTable>
)

export interface BillingMonthProps { month: string; onAll: () => void; onOwed: () => void; facts: BillingFacts; rows: Record<BillStep, BillRow[]>; blocked: BillRow[]; figures: Figure[]; late: string | null }

export function BillingMonth(p: BillingMonthProps) {
  return useVariant() === 'reference' ? <RefBillingMonth {...p} /> : <MainBillingMonth {...p} />
}

function RefBillingMonth({ month, facts, rows, blocked, figures, late, onAll, onOwed }: BillingMonthProps) {
  const steps = billingSteps(facts)
  const sel = steps.find((x) => x.state === 'now' && x.count) ?? steps.find((x) => x.count) ?? steps[0]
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
    last.current = at.closest('[data-step]')
  }
  return (
    <div className="flex flex-col gap-(--stack)">
      {late ? (
        <Banner
          tone="danger"
          margin={0}
          title={late}
          action={
            <Btn size="sm" variant="outline" onClick={onOwed}>
              See outstanding payments
            </Btn>
          }
        />
      ) : null}
      <Kpis label={`${month} in figures`}>
        {figures.map((f) => (
          <Kpi key={f.title} title={f.title} value={f.value} detail={f.detail} {...(f.bad ? { valueTone: 'bad' as const } : {})} />
        ))}
      </Kpis>
      {steps.some((s) => s.count) ? (
        <div className="grid gap-3" aria-label={`Billing for ${month}`}>
          {steps.map((x, i) => (
            <div key={x.id} data-step="" tabIndex={-1}>
              <Card collapsible defaultOpen={x.id === sel?.id}>
                <CardHead
                  title={`${i + 1}. ${STEP_COPY[x.id].title}`}
                  actions={
                    <>
                      {x.count ? <span className="text-13 text-ink2">{x.count} {STEP_COPY[x.id].tag}</span> : null}
                      <Chip kind={STATE_WORD[x.state][1]}>{STATE_WORD[x.state][0]}</Chip>
                    </>
                  }
                />
                <div className="tf-panel__body pt-0">
                <div className="grid gap-3">
                  <p className="m-0 text-13 text-ink2">
                    {x.state === 'todo' && x.count ? (
                      <>
                        Opens when the step before it is done. To work these now, open{' '}
                        <LinkButton className="pointer-coarse:min-h-11 max-sm:min-h-11" onClick={onAll}>
                          All invoices
                        </LinkButton>
                        .
                      </>
                    ) : (
                      stepText(x.id, x.state === 'now' ? 'now' : 'done', month)
                    )}
                  </p>
                  <Held onPress={press}>
                    {rows[x.id].length ? <Rows rows={rows[x.id]} /> : null}
                    {x.count > SHOWN && x.id !== 'bill' ? (
                      <LinkButton className="self-start pointer-coarse:min-h-11 max-sm:min-h-11" onClick={onAll}>
                        See all {x.count} in All invoices
                      </LinkButton>
                    ) : null}
                    {x.id === 'bill' && blocked.length ? (
                      <>
                        <h3 className="m-0 text-sm font-semibold">Cannot be billed yet</h3>
                        <Rows rows={blocked} />
                      </>
                    ) : null}
                  </Held>
                </div>
                </div>
              </Card>
            </div>
          ))}
        </div>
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
