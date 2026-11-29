import { useStageName } from '@/domain/company/naming'
import { PAY_WORDS } from '@/domain/payroll/payWords'
import { useMemo, useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Avatar } from '@/shared/ui/Avatar'
import { Pill } from '@/shared/ui/Button'
import { Banner } from '@/shared/ui/Banner'
import { runIn, useRuns } from '@/domain/payroll/payruns'
import type { PayTotals } from '@/domain/payroll/payroll'
import { inr } from '@/domain/company/money'
import { filterPayslips, payslipNote, seedSlipRun } from '@/features/hrms/payslips/payslips'
import { DataTable } from '@/shared/ui/DataTable'
import { Inline } from '@/shared/ui/Layout'
import { FilterBar } from '@/shared/ui/FilterBar'

export function ThisMonthTab({ month, totals }: { month: string; totals: PayTotals }) {
  const navigate = useGo()
  const stageName = useStageName()
  const runs = useRuns()
  const [only, setOnly] = useState<'all' | 'lop'>('all')
  const [query, setQuery] = useState('')
  const note = payslipNote(seedSlipRun(runIn(runs, month).state), 'nobody on the run', month)

  const openPayslip = (personId: string) =>
    navigate({ to: '/payslips/$personId', params: { personId }, search: { m: month } })

  const rows = useMemo(() => filterPayslips(totals.list, only, query), [totals.list, only, query])

  return (
    <>
      {note ? (
        <Banner tone="warning" title={`${month} payslips are drafts`}>
          {note}
        </Banner>
      ) : null}
          <FilterBar label="Which payslips" search={{ label: 'Find a person or department', value: query, onChange: setQuery }} facets={<>
            <Pill on={only === 'all'} onClick={() => setOnly('all')}>
              Everyone
            </Pill>
            <Pill on={only === 'lop'} onClick={() => setOnly('lop')}>
              With a deduction · {totals.lop.length}
            </Pill>
          </>} />

          <div>
            <DataTable fill
              noun="payslips"
              min={730}
              mobile="cards"
              cols={[
                { l: 'Name', w: 200, f: 0, card: 'primary' },
                { l: 'Department', w: 140, f: 0, card: 'secondary' },
                { l: 'Gross', w: 130, f: 0, num: true, card: 'secondary' },
                { l: 'Deductions', w: 130, f: 0, num: true },
                { l: PAY_WORDS.paid, w: 150, f: 0, num: true, card: 'secondary' },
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
                        <b>{x.p.n}</b>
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
                  { v: inr(x.totalDed), mono: true, tone: x.unpaid ? 'warn' : undefined, sort: x.totalDed },
                  { v: inr(x.net), mono: true, sort: x.net },
                ],
              }))}
              emptyText={
                only === 'lop' && !query.trim()
                  ? `Nobody lost pay for unpaid days in ${month}. Choose Everyone to see every payslip.`
                  : 'Nobody matches that. Check the spelling, or choose Everyone and clear the search.'
              }
            />
          </div>
    </>
  )
}
