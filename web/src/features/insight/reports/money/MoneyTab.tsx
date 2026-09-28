import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { SectionHead } from '@/shared/ui/PageHead'
import { invoicesNow } from '@/domain/invoices/invoices'
import { money } from '@/shared/lib/format'
import { companyCost, payTotals } from '@/domain/payroll/payroll'
import { inr } from '@/domain/company/money'
import { PAYMONTHS } from '@/data/hrms'
import { useClients } from '@/domain/company/clients'
import { useInvoiceStore } from '@/domain/invoices/invoiceStore'
import { useReportExport } from '@/features/insight/reports/reportExport'
import { moneyByClient, moneyByMonth, moneyCsv, moneyTotal, type MoneyRow } from './money'
import { Note } from '@/shared/ui/Layout'

const moneyCells = (x: MoneyRow): DataRow['c'] => [
  { v: money(x.billed), mono: true, sort: x.billed },
  { v: money(x.paid), mono: true, tone: x.paid ? 'ok' : undefined, sort: x.paid },
  { v: x.owed ? money(x.owed) : '—', mono: true, tone: x.owed ? 'warn' : undefined, sort: x.owed },
  { v: x.overdue ? money(x.overdue) : '—', mono: true, tone: x.overdue ? 'bad' : undefined, sort: x.overdue },
]

export function MoneyTab() {
  const clients = useClients()
  useInvoiceStore()
  const inv = invoicesNow(clients)
  const months = moneyByMonth(inv)
  const byClient = moneyByClient(inv)
  const all = moneyTotal(inv)
  useReportExport(() => moneyCsv(months))

  const rate = all.billed ? Math.round((all.paid / all.billed) * 100) : 0
  const payrollCost = (m: string) => (PAYMONTHS.includes(m) ? inr(companyCost(payTotals(m))) : '—')

  return (
    <>
      <Kpis>
        <Kpi title="Billed" value={money(all.billed)} detail={`${all.invoices} invoices · ${all.orders.toLocaleString()} orders`} />
        <Kpi title="Paid" value={<span className="ok">{money(all.paid)}</span>} detail={`${rate}% of what was billed`} />
        <Kpi title="Still owed" value={<span className={all.owed ? 'warn' : 'ok'}>{money(all.owed)}</span>} detail="billed and not yet paid" />
        <Kpi
          title="Overdue"
          value={<span className={all.overdue ? 'bad' : 'ok'}>{money(all.overdue)}</span>}
          tone={all.overdue ? 'alert' : undefined}
          detail="past the client’s terms"
        />
      </Kpis>

      <SectionHead>By month</SectionHead>
      <DataTable
        noun="months"
        min={900}
        cols={[
          { l: 'Month', w: 120, f: 0 },
          { l: 'Invoices', w: 90, f: 0 },
          { l: 'Orders', w: 90, f: 0 },
          { l: 'Billed' },
          { l: 'Paid against it' },
          { l: 'Still owed' },
          { l: 'Overdue' },
          { l: 'Payroll cost' },
        ]}
        rows={months.map((x, i) => ({
          id: x.m,
          c: [
            { v: x.m, small: true, sort: i },
            { v: x.invoices, mono: true },
            { v: x.orders.toLocaleString(), mono: true },
            ...moneyCells(x),
            { v: payrollCost(x.m), mono: true },
          ],
        }))}
        emptyText="No invoices have been raised yet, so there is nothing to total by month. Invoices raised on the Billing screen appear here."
      />
      <Note plain top={10}>
        “Paid against it” is what has been paid on that month’s invoices, whenever it arrived — the register
        records how much of an invoice is paid, not the day the money came in. Payroll cost is in rupees and
        billing in dollars, so there is no margin here until an exchange rate is set.
      </Note>

      <SectionHead>By client</SectionHead>
      <DataTable
        noun="clients"
        min={820}
        cols={[
          { l: 'Client', f: 1.2 },
          { l: 'Invoices', w: 90, f: 0 },
          { l: 'Orders', w: 90, f: 0 },
          { l: 'Billed' },
          { l: 'Paid' },
          { l: 'Still owed' },
          { l: 'Overdue' },
        ]}
        rows={byClient.map((x) => ({
          id: x.cl,
          c: [
            { v: x.cl, small: true },
            { v: x.invoices, mono: true },
            { v: x.orders.toLocaleString(), mono: true },
            ...moneyCells(x),
          ],
        }))}
        emptyText="No client has been invoiced yet. Raise invoices on the Billing screen and each client's totals appear here."
      />
    </>
  )
}
