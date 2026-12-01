import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { Held } from '@/shared/ui/Held'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { Select } from '@/shared/ui/Controls'
import { inBar } from '@/shared/ui/style'
import { billingSteps, monthAfter, STEP_COPY, stepText, type BillingFacts, type BillStep } from './billingMonth'

export interface BillRow { key: string; title: ReactNode; detail: ReactNode; amount: string; action?: ReactNode }

export interface Figure { title: string; value: string; detail: string; bad?: boolean }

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

export function BillingMonth({ month, facts, rows, blocked, figures, late, onAll, onOwed }: { month: string; onAll: () => void; onOwed: () => void; facts: BillingFacts; rows: Record<BillStep, BillRow[]>; blocked: BillRow[]; figures: Figure[]; late: string | null }) {
  const steps = billingSteps(facts)
  const [pick, setPick] = useState<BillStep | null>(null)
  const sel = steps.find((x) => x.id === pick) ?? steps.find((x) => x.state === 'now' && x.count) ?? steps.find((x) => x.count) ?? steps[0]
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
        <section data-step="" tabIndex={-1} aria-label={`Billing for ${month}`} className="tf-panel grid gap-3 p-(--card-pad)">
          <div className="flex flex-wrap items-center gap-3">
            <Select
              label={`Billing step for ${month}`}
              className={inBar}
              options={steps.map((x, i) => [x.id, `${i + 1}. ${STEP_COPY[x.id].title}${x.count ? ` · ${x.count} ${STEP_COPY[x.id].tag}` : ''}`] as const)}
              value={sel?.id ?? 'bill'}
              onChange={setPick}
            />
            {sel ? <Chip kind={STATE_WORD[sel.state][1]}>{STATE_WORD[sel.state][0]}</Chip> : null}
          </div>
          {sel ? (
            <>
              <p className="m-0 text-13 text-ink2">
                {sel.state === 'todo' && sel.count ? (
                  <>
                    Opens when the step before it is done. To work these now, open{' '}
                    <LinkButton className="pointer-coarse:min-h-11 max-sm:min-h-11" onClick={onAll}>
                      All invoices
                    </LinkButton>
                    .
                  </>
                ) : (
                  stepText(sel.id, sel.state === 'now' ? 'now' : 'done', month)
                )}
              </p>
              <Held onPress={press}>
                {rows[sel.id].length ? <Rows rows={rows[sel.id]} /> : null}
                {sel.count > SHOWN && sel.id !== 'bill' ? (
                  <LinkButton className="self-start pointer-coarse:min-h-11 max-sm:min-h-11" onClick={onAll}>
                    See all {sel.count} in All invoices
                  </LinkButton>
                ) : null}
                {sel.id === 'bill' && blocked.length ? (
                  <>
                    <h3 className="m-0 text-sm font-semibold">Cannot be billed yet</h3>
                    <Rows rows={blocked} />
                  </>
                ) : null}
              </Held>
            </>
          ) : null}
        </section>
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
