import { useStageName } from '@/domain/company/naming'
import { Avatar } from '@/shared/ui/Avatar'
import { SectionHead } from '@/shared/ui/PageHead'
import type { PayTotals } from '@/domain/payroll/payroll'
import { inr } from '@/domain/company/money'
import { DataTable } from '@/shared/ui/DataTable'
import { Inline, Note } from '@/shared/ui/Layout'

const AMOUNTS = ['Gross', 'PF', 'PT', 'ESI', 'TDS', 'Loans', 'Reimb.', 'Net pay']

const dash = (n: number, text: string) => ({ v: n ? text : '—', mono: true, tone: n ? undefined : ('gr' as const), sort: n })

export function RegisterTab({ totals, openPayslip }: { totals: PayTotals; openPayslip: (id: string) => void }) {
  const stageName = useStageName()
  return (
    <>
      <SectionHead>The register — {totals.list.length} people</SectionHead>
      <DataTable
        noun="people"
        min={960}
        cols={[
          { l: 'Name', w: 150, f: 1.6 },
          { l: 'Department', w: 90, f: 1.2 },
          { l: 'LOP', w: 40, f: 0 },
          ...AMOUNTS.map((l) => ({ l, w: 64 })),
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
                    <div className="v">{x.p.n}</div>
                  </Inline>
                ),
                sort: x.p.n,
              },
              { v: stageName(x.p.dep[0] ?? '—'), tone: 'gr', small: true },
              { v: x.lopDays || '—', mono: true, tone: x.lopDays ? 'warn' : 'gr', sort: x.lopDays },
              {
                v: inr(x.gross),
                mono: true,
                sort: x.gross,
                s: x.lopDays ? `−${inr(x.lopAmt)}` : null,
              },
              { v: inr(x.epf), mono: true, sort: x.epf },
              { v: inr(x.pt), mono: true, sort: x.pt },
              dash(x.esi, inr(x.esi)),
              dash(x.tds, inr(x.tds)),
              dash(loans, inr(loans)),
              dash(x.claims, `+${inr(x.claims)}`),
              { raw: <div className="v mono ok font-[650]">{inr(x.net)}</div>, sort: x.net },
            ],
          }
        })}
        foot={[
          { raw: <div className="v font-bold">Total</div> },
          {},
          { v: totals.list.reduce((a, x) => a + x.lopDays, 0), mono: true },
          { raw: <div className="v mono font-bold">{inr(totals.gross)}</div> },
          { v: inr(totals.pf), mono: true },
          { v: inr(totals.pt), mono: true },
          { v: inr(totals.esi), mono: true },
          { v: inr(totals.tds), mono: true },
          { v: inr(totals.loans), mono: true },
          { v: `+${inr(totals.claims)}`, mono: true },
          { raw: <div className="v mono ok font-bold">{inr(totals.net)}</div> },
        ]}
        emptyText="Nobody has a salary on record, so there is no one to pay this month. Set a CTC on someone’s staff record and they appear in the register from the next run."
      />
      <Note top={10}>
        Every figure comes from the person’s CTC and this month’s attendance. Change either and the
        register moves — there is no separately stored salary to fall out of step.
      </Note>
    </>
  )
}
