import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { SectionHead } from '@/shared/ui/PageHead'
import { invoicesNow } from '@/domain/invoices/invoices'
import { fmtDate, money } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { billingGlance } from '@/domain/invoices/billing'
import { AGE_BUCKETS, ageTotal, ageing } from '@/domain/invoices/aging'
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
  { v: money(x.paid), mono: true, sort: x.paid },
  { v: x.owed ? money(x.owed) : '—', mono: true, sort: x.owed },
  { v: x.overdue ? money(x.overdue) : '—', mono: true, tone: x.overdue ? 'bad' : undefined, sort: x.overdue },
]

export function MoneyTab() {
  const clients = useClients()
  useInvoiceStore()
  const inv = invoicesNow(clients)
  const months = moneyByMonth(inv)
  const byClient = moneyByClient(inv)
  const all = moneyTotal(inv)
  const glance = billingGlance(clients, inv)
  const ages = ageing(inv, clients)
  const ageAll = ageTotal(ages)
  useReportExport(() => moneyCsv(months))

  const totalCells = [money(all.billed), money(all.paid), all.owed ? money(all.owed) : '—', all.overdue ? money(all.overdue) : '—']
  const rate = all.billed ? Math.round((all.paid / all.billed) * 100) : 0
  const costOf = (m: string) => (PAYMONTHS.includes(m) ? companyCost(payTotals(m)) : null)
  const payrollCost = (m: string) => {
    const c = costOf(m)
    return c === null ? '—' : inr(c)
  }
  const payrollTotal = months.reduce((a, x) => a + (costOf(x.m) ?? 0), 0)

  return (
    <>
      <Kpis>
        <Kpi title="Billed" value={money(all.billed)} detail={`${all.invoices} invoices · ${all.orders.toLocaleString()} orders`} />
        <Kpi title="Paid" value={money(all.paid)} valueTone="ok" detail={`${rate}% of what was billed`} />
        <Kpi title="Still owed" value={money(all.owed)} valueTone={all.owed ? 'warn' : 'ok'} detail="billed and not yet paid" />
        <Kpi
          title="Overdue"
          value={money(all.overdue)} valueTone={all.overdue ? 'bad' : 'ok'}
          tone={all.overdue ? 'bad' : undefined}
          detail="past the client’s terms"
        />
        <Kpi
          title="Ready to invoice"
          value={money(glance.unbilledAmt)}
          valueTone={glance.unbilled ? 'warn' : 'ok'}
          detail={`${glance.unbilled.toLocaleString()} delivered orders · ${glance.clientsToBill} client${glance.clientsToBill === 1 ? '' : 's'}`}
        />
      </Kpis>

      <SectionHead>By month</SectionHead>
      <DataTable
        noun="months"
        min={900}
        paged={false}
        footer={['All months', String(all.invoices), all.orders.toLocaleString(), ...totalCells, payrollTotal ? inr(payrollTotal) : '—']}
        cols={[
          { l: 'Month', w: 120, f: 0 },
          { l: 'Invoices', w: 90, f: 0, num: true },
          { l: 'Orders', w: 90, f: 0, num: true },
          { l: 'Billed', num: true },
          { l: 'Paid against it', num: true },
          { l: 'Still owed', num: true },
          { l: 'Overdue', num: true },
          { l: 'Payroll cost (₹)', num: true },
        ]}
        rows={months.map((x, i) => ({
          id: x.m,
          c: [
            { v: x.m, small: true, sort: i },
            { v: x.invoices, mono: true },
            { v: x.orders.toLocaleString(), mono: true },
            ...moneyCells(x),
            { v: payrollCost(x.m), mono: true, sort: costOf(x.m) ?? undefined },
          ],
        }))}
        emptyText="No invoices have been raised yet, so there is nothing to total by month. Invoices raised on the Billing screen appear here."
      />
      <Note top={10}>
        “Paid against it” is what has been paid on that month’s invoices, whenever it arrived: the register
        records how much of an invoice is paid, not the day the money came in. A month’s invoice is issued on its
        first day for the work delivered before it, so a client on short terms can be overdue before the month ends. Payroll cost is in rupees and
        billing in dollars, so there is no margin here until an exchange rate is set.
      </Note>

      <SectionHead>Ageing of what is owed</SectionHead>
      <DataTable
        noun="clients"
        min={820}
        paged={false}
        footer={[ageAll.cl, ...AGE_BUCKETS.map((b) => (ageAll.owed[b] ? money(ageAll.owed[b]) : '—')), money(ageAll.total)]}
        cols={[{ l: 'Client', f: 1.2 }, ...AGE_BUCKETS.map((b) => ({ l: b, num: true as const })), { l: 'Still owed', num: true }]}
        rows={ages.map((r) => ({
          id: r.cl,
          c: [
            { v: r.cl, small: true },
            ...AGE_BUCKETS.map((b, n) => ({ v: r.owed[b] ? money(r.owed[b]) : '—', mono: true, sort: r.owed[b], tone: n > 0 && r.owed[b] ? ('bad' as const) : undefined })),
            { v: money(r.total), mono: true, sort: r.total },
          ],
        }))}
        emptyText="Nothing is owed. Every invoice is paid."
      />
      <Note top={10}>Days past the due date the client’s terms give, on {fmtDate(now())} ET.</Note>

      <SectionHead>By client</SectionHead>
      <DataTable
        noun="clients"
        min={820}
        paged={false}
        footer={['All clients', String(all.invoices), all.orders.toLocaleString(), ...totalCells]}
        cols={[
          { l: 'Client', f: 1.2 },
          { l: 'Invoices', w: 90, f: 0, num: true },
          { l: 'Orders', w: 90, f: 0, num: true },
          { l: 'Billed', num: true },
          { l: 'Paid', num: true },
          { l: 'Still owed', num: true },
          { l: 'Overdue', num: true },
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
