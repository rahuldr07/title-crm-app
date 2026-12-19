import { useStageName } from '@/domain/company/naming'
import { Avatar } from '@/shared/ui/Avatar'
import { type Payslip, type PayTotals } from '@/domain/payroll/payroll'
import { PAY_WORDS, payParts } from '@/domain/payroll/payWords'
import { inr } from '@/domain/company/money'
import { DataTable } from '@/shared/ui/DataTable'
import { useVariant } from '@/shared/lib/appearance'
import { Inline, Note } from '@/shared/ui/Layout'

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

type Amount = { l: string; total: number; cell: (x: Payslip) => ReturnType<typeof num>; foot: string; keep?: boolean }

const loansOf = (x: Payslip) => x.loanDeds.reduce((a, d) => a + d.amount, 0)

export function RegisterTab({ month, totals, openPayslip }: { month: string; totals: PayTotals; openPayslip: (id: string) => void }) {
  const reference = useVariant() === 'reference'
  const stageName = useStageName()
  const paid = PAY_WORDS.paid
  const amounts = ([
    { l: 'Gross', total: totals.gross, cell: (x) => num(x.gross, inr(x.gross), x.lopAmt ? `−${inr(x.lopAmt)}` : null), foot: inr(totals.gross), keep: true },
    { l: 'PF', total: totals.pf, cell: (x) => num(x.epf, inr(x.epf)), foot: inr(totals.pf) },
    { l: 'PT', total: totals.pt, cell: (x) => num(x.pt, inr(x.pt)), foot: inr(totals.pt) },
    { l: 'ESI', total: totals.esi, cell: (x) => dash(x.esi, inr(x.esi)), foot: inr(totals.esi) },
    { l: 'TDS', total: totals.tds, cell: (x) => dash(x.tds, inr(x.tds)), foot: inr(totals.tds) },
    { l: 'Loans', total: totals.loans, cell: (x) => dash(loansOf(x), inr(loansOf(x))), foot: inr(totals.loans) },
    { l: 'Claims', total: totals.claims, cell: (x) => dash(x.claims, `+${inr(x.claims)}`), foot: `+${inr(totals.claims)}` },
    { l: paid, total: 1, cell: (x) => num(payParts(x).paid, inr(payParts(x).paid)), foot: inr(payParts(totals).paid), keep: true },
  ] satisfies Amount[]).filter((a) => a.keep || a.total)
  return (
    <>
      <Note bottom={12}>Every person’s figures for {month}, in ₹. Open a row for the payslip. A column with nothing in it this month is left out.</Note>
      <DataTable
        mobile="cards"
        noun="people"
        min={reference ? 340 + amounts.length * 80 : 420 + amounts.length * 92}
        cols={[
          { l: 'Name', w: reference ? 170 : 190, f: 0 },
          { l: 'Department', w: reference ? 100 : 110, f: 0 },
          { l: 'LOP', w: reference ? 48 : 52, f: 0, num: true },
          ...amounts.map(({ l }) =>
            reference
              ? { l, w: l === 'Gross' ? 96 : l === paid ? 120 : 76, f: 0, num: true }
              : { l, w: l === 'Gross' ? 104 : l === paid ? 132 : 88, f: 0, num: true, ...(l === paid ? { pin: 'end' as const } : {}) },
          ),
        ]}
        rows={totals.list.map((x) => ({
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
            num(x.lopDays, x.lopDays ? String(x.lopDays) : '—', null, x.lopDays ? 'text-warning-text' : undefined),
            ...amounts.map((a) => a.cell(x)),
          ],
        }))}
        footer={['Total', null, foot(String(totals.list.reduce((a, x) => a + x.lopDays, 0))), ...amounts.map((a) => foot(a.foot))]}
        emptyText="Nobody has a salary on record, so there is no one to pay this month. Set a CTC on someone’s staff record and they appear in the register from the next run."
      />
    </>
  )
}
