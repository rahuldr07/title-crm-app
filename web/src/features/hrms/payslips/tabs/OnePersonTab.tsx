import { useStageName } from '@/domain/company/naming'
import { PAY_WORDS } from '@/domain/payroll/payWords'
import { useMemo } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Field } from '@/shared/ui/Form'
import { Combobox } from '@/shared/ui/Combobox'
import { Empty } from '@/shared/ui/Banner'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { PAYMONTHS } from '@/data/hrms'
import { useRuns } from '@/domain/payroll/payruns'
import type { Person } from '@/data/types'
import { payslipOf } from '@/domain/payroll/payroll'
import { inr } from '@/domain/company/money'
import { sumPayslips } from '@/features/hrms/payslips/payslips'
import { DataTable } from '@/shared/ui/DataTable'

export function OnePersonTab({ who, people, onPick }: { who: Person | undefined; people: Person[]; onPick: (id: string) => void }) {
  const navigate = useGo()
  const stageName = useStageName()
  const runs = useRuns()
  const months = useMemo(() => PAYMONTHS.filter((m) => runs[m]?.published), [runs])
  const rows = useMemo(() => (who ? months.map((m) => ({ m, s: payslipOf(who, m) })) : []), [who, months])
  const sum = useMemo(() => sumPayslips(rows.map((r) => r.s)), [rows])

  const openPayslip = (mn: string) => who && navigate({ to: '/payslips/$personId', params: { personId: who.id }, search: { m: mn } })

  return (
    <>
      <div className="mb-4 max-w-85">
        <Field label="Whose payslips">
          <Combobox field id="pspSel" value={who?.id ?? ''} onChange={onPick} options={people.map((p) => [p.id, `${p.n} · ${stageName(p.dep[0] ?? '')}`] as const)} />
        </Field>
      </div>

      {!rows.length ? (
        <Empty title="Nothing published yet">Payslips appear here once a payroll run is published.</Empty>
      ) : (
        <>
          <Kpis label="Published payslips so far">
            <Kpi title="Gross so far" value={inr(sum.gross)} detail={`across ${rows.length} month${rows.length === 1 ? '' : 's'}`} />
            <Kpi title="Deducted" value={inr(sum.ded)} detail={`including ${inr(sum.tds)} tax`} />
            <Kpi title={PAY_WORDS.paid} value={inr(sum.net)} detail="as credited" />
            <Kpi title="Unpaid days" value={sum.unpaid} detail={sum.unpaid ? 'open a month to see why' : 'every month paid in full'} />
          </Kpis>

          <div className="mt-(--stack)">
            <DataTable
              mobile="cards"
              noun="payslips"
              cols={[
                { l: 'Month', w: 170, f: 0, card: 'primary' },
                { l: 'Gross', w: 130, f: 0, num: true },
                { l: 'Deductions', w: 130, f: 0, num: true },
                { l: PAY_WORDS.paid, w: 150, f: 0, num: true, card: 'secondary' },
                { l: 'Unpaid days', w: 110, f: 0, num: true },
              ]}
              rows={rows.map((r, i) => ({
                id: r.m,
                onClick: () => openPayslip(r.m),
                label: `Open the ${r.m} payslip`,
                c: [
                  { v: r.m, sort: i },
                  { v: inr(r.s.gross), mono: true, sort: r.s.gross },
                  { v: inr(r.s.totalDed), mono: true, sort: r.s.totalDed },
                  { v: inr(r.s.net), mono: true, sort: r.s.net },
                  { v: String(r.s.unpaid), mono: true, sort: r.s.unpaid },
                ],
              }))}
              footer={['Total', inr(sum.gross), inr(sum.ded), inr(sum.net), String(sum.unpaid)]}
              emptyText="No month has been published yet. Payslips appear here once a payroll run is published."
            />
          </div>
        </>
      )}
    </>
  )
}
