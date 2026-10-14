import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Avatar } from '@/shared/ui/Avatar'
import { DataTable } from '@/shared/ui/DataTable'
import { Inline, Note } from '@/shared/ui/Layout'
import { SectionHead } from '@/shared/ui/PageHead'
import { monthName, num, rupees } from '@/domain/payroll/payroll.map'
import { usePayrollRegister } from '@/domain/payroll/usePayrollServer'
import type { WireRun } from '@/domain/payroll/payroll.api'

const AMOUNTS = ['Gross', 'PF', 'PT', 'ESI', 'TDS', 'Other', 'Net pay']

const dash = (v: string) => ({ v: num(v) ? rupees(v) : '—', mono: true, tone: num(v) ? undefined : ('gr' as const), sort: num(v) })

export function RegisterPanel({ run }: { run: WireRun }) {
  const go = useGo()
  const q = usePayrollRegister(run.id)
  if (q.isError) {
    return (
      <Banner kind="d" icon="⚑" title="The register could not be read from the server">
        Reload to try again.
      </Banner>
    )
  }
  const d = q.data
  if (!d) return <Note top={12}>Loading the register from the server.</Note>
  const t = d.totals
  return (
    <>
      <SectionHead>The register — {d.rows.length} people</SectionHead>
      <DataTable
        noun="people"
        min={960}
        cols={[{ l: 'Name', w: 150, f: 1.6 }, { l: 'Department', w: 90, f: 1.2 }, { l: 'LOP', w: 40, f: 0 }, ...AMOUNTS.map((l) => ({ l, w: 64 }))]}
        rows={d.rows.map((x) => ({
          id: x.staff_member_id,
          onClick: () => go({ to: '/payslips/$personId', params: { personId: x.staff_member_id }, search: { m: run.month } }),
          label: `Open ${x.name}’s payslip`,
          c: [
            {
              raw: (
                <Inline gap={8}>
                  <Avatar name={x.name} />
                  <div className="v">{x.name}</div>
                </Inline>
              ),
              sort: x.name,
            },
            { v: x.department || '—', tone: 'gr', small: true },
            { v: num(x.lop_days) || '—', mono: true, tone: num(x.lop_days) ? 'warn' : 'gr', sort: num(x.lop_days) },
            { v: rupees(x.gross), mono: true, sort: num(x.gross) },
            { v: rupees(x.pf), mono: true, sort: num(x.pf) },
            { v: rupees(x.pt), mono: true, sort: num(x.pt) },
            dash(x.esi),
            dash(x.tds),
            dash(x.other),
            { raw: <div className="v mono ok font-[650]">{rupees(x.net)}</div>, sort: num(x.net) },
          ],
        }))}
        foot={[
          { raw: <div className="v font-bold">Total</div> },
          {},
          { v: num(t.lop_days), mono: true },
          { raw: <div className="v mono font-bold">{rupees(t.gross)}</div> },
          { v: rupees(t.pf_employee), mono: true },
          { v: rupees(t.professional_tax), mono: true },
          { v: rupees(t.esi_employee), mono: true },
          { v: rupees(t.tds), mono: true },
          { v: rupees(t.other_deductions), mono: true },
          { raw: <div className="v mono ok font-bold">{rupees(t.net)}</div> },
        ]}
        emptyText="Nobody has a salary on record, so there is no one to pay this month. Set a CTC on someone’s staff record and they appear in the register from the next run."
      />
      <Note top={10}>
        Every figure was worked out by the server from {monthName(run.month)}’s salaries and attendance. {run.status === 'draft' ? 'The run is a draft, so they move as those change.' : 'The run is approved, so they are frozen.'}
      </Note>
    </>
  )
}
