import { useStageName } from '@/domain/company/naming'
import { Avatar } from '@/shared/ui/Avatar'
import { SectionHead } from '@/shared/ui/PageHead'
import type { PayTotals } from '@/domain/payroll/payroll'
import { inr } from '@/domain/company/money'
import { DataTable } from '@/shared/ui/DataTable'
import { Inline, Note } from '@/shared/ui/Layout'

const AMOUNTS = ['Gross', 'PF', 'PT', 'ESI', 'TDS', 'Loans', 'Reimb.', 'Net pay']

const R = 'font-mono'

const num = (n: number, text: string, sub?: string | null, tone?: string) => ({
  raw: (
    <div className={R}>
      <div className={tone}>{text}</div>
      {sub ? <div className="tf-cell-sub">{sub}</div> : null}
    </div>
  ),
  sort: n,
})

const dash = (n: number, text: string) => num(n, n ? text : '—')

const foot = (text: string, tone?: string) => <div className={`${R} ${tone ?? ''}`}>{text}</div>

export function RegisterTab({ totals, openPayslip }: { totals: PayTotals; openPayslip: (id: string) => void }) {
  const stageName = useStageName()
  return (
    <>
      <SectionHead>The register · {totals.list.length} people</SectionHead>
      <DataTable
        mobile="cards"
        noun="people"
        min={1080}
        cols={[
          { l: 'Name', w: 190, f: 0 },
          { l: 'Department', w: 110, f: 0 },
          { l: 'LOP', w: 52, f: 0, num: true },
          ...AMOUNTS.map((l) => ({ l, w: l === 'Gross' || l === 'Net pay' ? 104 : 88, f: 0, num: true, ...(l === 'Net pay' ? { pin: 'end' as const } : {}) })),
        ]}
        rows={totals.list.map((x) => {
          const loans = x.loanDeds.reduce((a, d) => a + d.amount, 0)
          return {
            id: x.p.id,
            onClick: () => openPayslip(x.p.id),
            label: `Open ${x.p.n}’s payslip`,
            c: [
              {
                raw: (
                  <Inline gap={8}>
                    <Avatar name={x.p.n} />
                    <b className="whitespace-nowrap">{x.p.n}</b>
                  </Inline>
                ),
                sort: x.p.n,
              },
              { v: stageName(x.p.dep[0] ?? '—'), tone: 'gr', small: true },
              num(x.lopDays, x.lopDays ? String(x.lopDays) : '—', null, x.lopDays ? 'text-warning-strong' : undefined),
              num(x.gross, inr(x.gross), x.lopAmt ? `−${inr(x.lopAmt)}` : null),
              num(x.epf, inr(x.epf)),
              num(x.pt, inr(x.pt)),
              dash(x.esi, inr(x.esi)),
              dash(x.tds, inr(x.tds)),
              dash(loans, inr(loans)),
              dash(x.claims, `+${inr(x.claims)}`),
              num(x.net, inr(x.net)),
            ],
          }
        })}
        footer={[
          totals.list.length > 25 ? `Total, all ${totals.list.length}` : 'Total',
          null,
          foot(String(totals.list.reduce((a, x) => a + x.lopDays, 0))),
          foot(inr(totals.gross)),
          foot(inr(totals.pf)),
          foot(inr(totals.pt)),
          foot(inr(totals.esi)),
          foot(inr(totals.tds)),
          foot(inr(totals.loans)),
          foot(`+${inr(totals.claims)}`),
          foot(inr(totals.net)),
        ]}
        emptyText="Nobody has a salary on record, so there is no one to pay this month. Set a CTC on someone’s staff record and they appear in the register from the next run."
      />
      <Note top={10}>
        Figures follow each person’s CTC and this month’s attendance.
      </Note>
    </>
  )
}
