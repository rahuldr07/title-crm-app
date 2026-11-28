import { useEffect, useRef, type ReactNode } from 'react'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { NoHead } from '@/shared/ui/TableCells'
import { Held } from '@/shared/ui/Held'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Steps } from '@/shared/ui/Steps'
import { billingSteps, monthAfter, STEP_COPY, stepText, type BillingFacts, type BillStep } from './billingMonth'

export interface BillRow { key: string; title: ReactNode; detail: ReactNode; amount: string; action?: ReactNode }

export interface Figure { title: string; value: string; detail: string; bad?: boolean }

const SHOWN = 5

const Rows = ({ rows }: { rows: BillRow[] }) => (
  <MatrixTable label="Billing step" className="tf-table--num">
      <thead>
        <tr>
          <NoHead />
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

export function BillingMonth({ month, facts, rows, blocked, figures, late, onAll, onOwed }: { month: string; onAll: () => void; onOwed: () => void; facts: BillingFacts; rows: Record<BillStep, BillRow[]>; blocked: BillRow[]; figures: Figure[]; late: string | null }) {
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
      {late ? (
        <Banner
          tone="danger"
          margin={0}
          title={late}
          action={
            <Btn size="sm" variant="outline" onClick={onOwed}>
              See who owes what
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
                  Opens when the step above is done. To work these now, open{' '}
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
                {s.count > SHOWN && s.id !== 'bill' ? (
                  <LinkButton className="self-start pointer-coarse:min-h-11 max-sm:min-h-11" onClick={onAll}>
                    See all {s.count} in All invoices
                  </LinkButton>
                ) : null}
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
