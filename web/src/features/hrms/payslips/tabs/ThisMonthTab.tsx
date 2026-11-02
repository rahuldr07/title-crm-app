import { inBar } from '@/shared/ui/style'
import { useStageName } from '@/domain/company/naming'
import { useMemo, useRef, useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Avatar } from '@/shared/ui/Avatar'
import { Btn, Pill } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Row, Rows } from '@/shared/ui/DetailList'
import { focusElement } from '@/shared/ui/focus'
import { useUi } from '@/shared/ui/UiProvider'
import { PAYMONTHS } from '@/data/hrms'
import { runStateOf, useRuns } from '@/domain/payroll/payruns'
import type { PayTotals } from '@/domain/payroll/payroll'
import { inr } from '@/domain/company/money'
import { usePayslipDownloads } from '@/features/hrms/payslips/usePayslipDownloads'
import { filterPayslips } from '@/features/hrms/payslips/payslips'
import { DataTable } from '@/shared/ui/DataTable'
import { fmtUsDate } from '@/shared/lib/format'
import { Inline, Note } from '@/shared/ui/Layout'
import { Input } from '@/shared/ui/Controls'

export function ThisMonthTab({
  month,
  setMonth,
  totals,
}: {
  month: string
  setMonth: (m: string) => void
  totals: PayTotals
}) {
  const navigate = useGo()
  const stageName = useStageName()
  const runs = useRuns()
  const { openModal, closeModal } = useUi()
  const download = usePayslipDownloads()
  const [only, setOnly] = useState<'all' | 'lop'>('all')
  const [query, setQuery] = useState('')
  const list = useRef<HTMLDivElement>(null)

  const run = runs[month]

  const openPayslip = (personId: string) =>
    navigate({ to: '/payslips/$personId', params: { personId }, search: { m: month } })

  const rows = useMemo(() => filterPayslips(totals.list, only, query), [totals.list, only, query])

  const focusList = () => focusElement(list.current)

  const showCredited = () =>
    openModal({
      title: `What was credited — ${month}`,
      body: (
        <>
          <Rows>
            <Row
              icon={<span className="gr text-lead">·</span>}
              title="Gross earnings"
              detail="before anything is taken off"
              right={<span className="mono">{inr(totals.gross)}</span>}
            />
            <Row
              icon={<span className="bad text-lead">⚑</span>}
              title="Less deductions"
              detail="PF, PT, ESI and tax"
              right={<span className="mono bad">−{inr(totals.ded)}</span>}
            />
          </Rows>
          <Inline align={false} justify="space-between" className="pt-3 pb-0 px-0.5 text-lead border-t border-t-hair mt-2.5">
            <b>Credited to {totals.list.length} accounts</b>
            <b className="mono ok">{inr(totals.net)}</b>
          </Inline>
          <Note margin="14px 0 0">
            The same figures the payroll register was approved on. A payslip is not recomputed when
            it is opened.
          </Note>
        </>
      ),
      footer: (
        <>
          <Btn
            variant="outline"
            onClick={() => {
              closeModal()
              navigate({ to: '/payroll' })
            }}
          >
            The run
          </Btn>
          <Btn onClick={closeModal}>Close</Btn>
        </>
      ),
    })

  return (
    <>
      <div className="fbar" role="group" aria-label="Month">
        {PAYMONTHS.map((m) => {
          const r = runs[m]
          return (
            <Pill key={m} on={month === m} onClick={() => setMonth(m)}>
              {m} <Chip kind={r?.published ? 'v' : 'n'}>{r?.published ? 'Published' : 'Not out'}</Chip>
            </Pill>
          )
        })}
      </div>

      {!run?.published ? (
        <Card padded>
          <Note margin={0}>
            {month} is <b>{runStateOf(run?.state ?? 'draft')[0].toLowerCase()}</b>. Payslips are
            produced when the run is published — until then there is nothing to show, and showing a
            draft to anyone would be worse than showing nothing.
          </Note>
          <div className="mt-3.5">
            <Btn onClick={() => navigate({ to: '/payroll' })}>Open the run</Btn>
          </div>
        </Card>
      ) : (
        <>
          <Kpis>
            <Kpi
              title="Payslips out"
              value={totals.list.length}
              detail="visible to each person"
              icon="›"
              hint="Show everyone, filters cleared"
              onClick={() => {
                setOnly('all')
                setQuery('')
                focusList()
              }}
            />
            <Kpi
              title="Total net"
              value={
                <span className="ok text-h1">
                  {inr(totals.net)}
                </span>
              }
              detail="as credited"
              icon="›"
              hint="Gross less deductions"
              onClick={showCredited}
            />
            <Kpi
              title="With a deduction for unpaid days"
              value={<span className={totals.lop.length ? 'warn' : 'ok'}>{totals.lop.length}</span>}
              tone={totals.lop.length ? 'warn' : undefined}
              detail="the ones people query"
              icon="›"
              hint="Filter the list to just these"
              onClick={() => {
                setOnly('lop')
                focusList()
              }}
            />
            <Kpi
              title="Approved by"
              value={<span className="text-h3">{(run.by ?? '—').split(' ')[0]}</span>}
              detail={run.at ? fmtUsDate(run.at) : ''}
              icon="›"
              hint="Open the run it was approved on"
              onClick={() => navigate({ to: '/payroll' })}
            />
          </Kpis>

          <div className="fbar" role="group" aria-label="Which payslips">
            <Pill on={only === 'all'} onClick={() => setOnly('all')}>
              Everyone
            </Pill>
            <Pill on={only === 'lop'} onClick={() => setOnly('lop')}>
              With a deduction — {totals.lop.length}
            </Pill>
            <div className="sp">
              <Input
                className={inBar}
                type="search"
                placeholder="Find a person or department"
                label="Find a payslip"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>

          <div ref={list}>
            <DataTable
              noun="payslips"
              min={860}
              cols={[
                { l: 'Name', w: 200, f: 0 },
                { l: 'Department', w: 140, f: 0 },
                { l: 'Gross', w: 130, f: 0 },
                { l: 'Deductions', w: 130, f: 0 },
                { l: 'Net', w: 130, f: 0 },
                { l: '', sort: false },
              ]}
              rows={rows.map((x) => ({
                id: x.p.id,
                onClick: () => openPayslip(x.p.id),
                label: `Open ${x.p.n}’s payslip for ${month}`,
                c: [
                  {
                    raw: (
                      <Inline gap={8}>
                        <Avatar name={x.p.n} />
                        <div className="v">{x.p.n}</div>
                      </Inline>
                    ),
                    sort: x.p.n,
                  },
                  { v: stageName(x.p.dep[0] ?? '—'), tone: 'gr', small: true },
                  {
                    v: inr(x.gross),
                    mono: true,
                    sort: x.gross,
                    s: x.unpaid ? `${x.unpaid} unpaid` : null,
                  },
                  { v: inr(x.totalDed), mono: true, tone: 'warn', sort: x.totalDed },
                  { raw: <div className="v mono ok font-[650]">{inr(x.net)}</div>, sort: x.net },
                  {
                    raw: (
                      <Btn
                        variant="outline"
                        size="sm"
                        aria-label={`Download ${x.p.n}’s ${month} payslip`}
                        onClick={() => download.payslip(x.p, month)}
                      >
                        Download
                      </Btn>
                    ),
                  },
                ],
              }))}
              emptyText={
                only === 'lop' && !query.trim()
                  ? `Nobody lost pay for unpaid days in ${month}. Choose Everyone to see every payslip.`
                  : 'Nobody matches that. Check the spelling, or choose Everyone and clear the search.'
              }
            />
          </div>

          <Note top={10}>
            Each person sees only their own, under My payslips. This list exists so whoever runs
            payroll can answer a question without asking them to forward it.
          </Note>
        </>
      )}
    </>
  )
}
