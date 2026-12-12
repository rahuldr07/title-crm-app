import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { ColumnChart } from '@/shared/ui/BarCharts'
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
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { useVariant } from '@/shared/lib/appearance'

const moneyCells = (x: MoneyRow): DataRow['c'] => [
  { v: money(x.billed), mono: true, sort: x.billed },
  { v: money(x.paid), mono: true, sort: x.paid },
  { v: x.owed ? money(x.owed) : '—', mono: true, sort: x.owed },
  { v: x.overdue ? money(x.overdue) : '—', mono: true, tone: x.overdue ? 'bad' : undefined, sort: x.overdue },
]

export function MoneyTab() {
  const reference = useVariant() === 'reference'
  const clients = useClients()
  useInvoiceStore()
  const inv = invoicesNow(clients)
  const months = moneyByMonth(inv)
  const byClient = moneyByClient(inv)
  const all = moneyTotal(inv)
  const glance = billingGlance(clients, inv)
  const ages = ageing(inv, clients)
  const ageAll = ageTotal(ages)
  useReportExport(() => moneyCsv(months, reference))
  const phone = useMediaQuery('(max-width: 639px)')
  const total = (n: number, cells: DataRow['c']): DataRow[] => (phone && n ? [{ id: 'all', c: cells.map((x, i) => ({ raw: <b className={i ? 'font-mono tabular-nums' : undefined}>{x.v}</b> })) }] : [])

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
      <Kpis plain>
        <Kpi title="Billed" valueSize="var(--text-page)" value={money(all.billed)} detail={`${all.invoices} invoices · ${all.orders.toLocaleString()} orders`} />
        <Kpi title="Paid" valueSize="var(--text-page)" value={money(all.paid)} valueTone="ok" detail={`${rate}% of what was billed`} />
        <Kpi title="Still owed" valueSize="var(--text-page)" value={money(all.owed)} valueTone={all.owed ? 'warn' : 'ok'} detail={reference ? 'Billed and not yet paid' : 'billed and not yet paid'} />
        <Kpi
          title="Overdue"
          valueSize="var(--text-page)"
          value={money(all.overdue)} valueTone={all.overdue ? 'bad' : 'ok'}
          tone={all.overdue ? 'bad' : undefined}
          detail={reference ? 'Past the payment due date' : 'past the client’s terms'}
        />
        <Kpi
          title="Ready to invoice"
          valueSize="var(--text-page)"
          value={money(glance.unbilledAmt)}
          valueTone={glance.unbilled ? 'warn' : 'ok'}
          detail={`${glance.unbilled.toLocaleString()} delivered orders · ${glance.clientsToBill} client${glance.clientsToBill === 1 ? '' : 's'}`}
        />
      </Kpis>

      {months.length ? (
        <Card top={18}>
          <CardHead title="Billed and paid" />
          <CardBody>
            <ColumnChart
              label="Billed and paid against it, by month"
              series={[
                { name: 'Billed', tone: 'accent' },
                { name: 'Paid', tone: 'green' },
              ]}
              groups={months.map((x) => ({ x: x.m, values: [x.billed, x.paid] }))}
              format={(n) => (Math.abs(n) < 1000 ? money(Math.round(n)).replace('.00', '') : `$${(n / 1000).toFixed(1)}k`)}
              spoken={money}
              peaks
            />
          </CardBody>
        </Card>
      ) : null}

      <SectionHead>By month</SectionHead>
      <DataTable
        noun="months"
        min={reference ? 760 : 900}
        mobile="cards"
       
        footer={['All months', String(all.invoices), all.orders.toLocaleString(), ...totalCells, payrollTotal ? inr(payrollTotal) : '—']}
        cols={[
          { l: 'Month', w: reference ? 96 : 120, f: 0, card: 'primary' },
          { l: 'Invoices', w: reference ? 80 : 90, f: 0, num: true, card: 'secondary' },
          { l: 'Orders invoiced', w: 90, f: 0, num: true, card: 'secondary' },
          { l: 'Billed', num: true, card: 'secondary' },
          { l: reference ? 'Paid' : 'Paid against it', num: true, card: 'secondary' },
          { l: 'Still owed', num: true, card: 'secondary' },
          { l: 'Overdue', num: true, card: 'secondary' },
          { l: 'Payroll cost (₹)', num: true, card: 'secondary' },
        ]}
        rows={[...months.map((x, i) => ({
          id: x.m,
          c: [
            { v: x.m, small: true, sort: i },
            { v: x.invoices, mono: true },
            { v: x.orders.toLocaleString(), mono: true },
            ...moneyCells(x),
            { v: payrollCost(x.m), mono: true, sort: costOf(x.m) ?? undefined },
          ],
        })), ...total(months.length, [{ v: 'All months' }, { v: all.invoices }, { v: all.orders.toLocaleString() }, ...totalCells.map((v) => ({ v })), { v: payrollTotal ? inr(payrollTotal) : '—' }])]}
        emptyText="No invoices have been raised yet, so there is nothing to total by month. Invoices raised on the Billing screen appear here."
      />
      <Note top={10}>
        {reference ? '“Paid”' : '“Paid against it”'} is paid on that month’s invoices, whenever it arrived. No margin until an exchange rate is set.
      </Note>

      <SectionHead>Ageing of what is owed</SectionHead>
      <DataTable
        noun="clients"
        min={reference ? 720 : 820}
        mobile="cards"
       
        footer={[ageAll.cl, ...AGE_BUCKETS.map((b) => (ageAll.owed[b] ? money(ageAll.owed[b]) : '—')), money(ageAll.total)]}
        cols={[{ l: 'Client', f: 1.2, card: 'primary' }, ...AGE_BUCKETS.map((b) => ({ l: b, num: true as const, card: 'secondary' as const })), { l: 'Still owed', num: true, card: 'secondary' }]}
        rows={[...ages.map((r) => ({
          id: r.cl,
          c: [
            { v: r.cl, small: true },
            ...AGE_BUCKETS.map((b, n) => ({ v: r.owed[b] ? money(r.owed[b]) : '—', mono: true, sort: r.owed[b], tone: n > 0 && r.owed[b] ? ('bad' as const) : undefined })),
            { v: money(r.total), mono: true, sort: r.total },
          ],
        })), ...total(ages.length, [{ v: ageAll.cl }, ...AGE_BUCKETS.map((b) => ({ v: ageAll.owed[b] ? money(ageAll.owed[b]) : '—' })), { v: money(ageAll.total) }])]}
        emptyText="Nothing is owed. Every invoice is paid."
      />
      <Note top={10}>Days past the due date the client’s terms give, on {fmtDate(now())} ET.</Note>

      <SectionHead>By client</SectionHead>
      <DataTable
        noun="clients"
        min={reference ? 720 : 820}
        mobile="cards"
       
        footer={['All clients', String(all.invoices), all.orders.toLocaleString(), ...totalCells]}
        cols={[
          { l: 'Client', f: 1.2, card: 'primary' },
          { l: 'Invoices', w: reference ? 80 : 90, f: 0, num: true, card: 'secondary' },
          { l: 'Orders invoiced', w: 90, f: 0, num: true, card: 'secondary' },
          { l: 'Billed', num: true, card: 'secondary' },
          { l: 'Paid', num: true, card: 'secondary' },
          { l: 'Still owed', num: true, card: 'secondary' },
          { l: 'Overdue', num: true, card: 'secondary' },
        ]}
        rows={[...byClient.map((x) => ({
          id: x.cl,
          c: [
            { v: x.cl, small: true },
            { v: x.invoices, mono: true },
            { v: x.orders.toLocaleString(), mono: true },
            ...moneyCells(x),
          ],
        })), ...total(byClient.length, [{ v: 'All clients' }, { v: all.invoices }, { v: all.orders.toLocaleString() }, ...totalCells.map((v) => ({ v }))])]}
        emptyText="No client has been invoiced yet. Raise invoices on the Billing screen and each client's totals appear here."
      />
    </>
  )
}
