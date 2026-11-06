import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useMemo, useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { Tabs } from '@/shared/ui/Tabs'
import { Btn } from '@/shared/ui/Button'
import { QuickViews } from '@/shared/ui/QuickViews'
import { inBar } from '@/shared/ui/style'
import { Combobox } from '@/shared/ui/Combobox'
import { Select } from '@/shared/ui/Controls'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Card } from '@/shared/ui/Card'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { PageHead } from '@/shared/ui/PageHead'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useUi } from '@/shared/ui/UiProvider'
import { ISTATUS } from '@/data/business'
import { useClients } from '@/domain/company/clients'
import { fmtDate, isDate, iso, labelOf, money, parseIso, TZ } from '@/shared/lib/format'
import { useGo } from '@/shared/hooks/useGo'
import { useInvoiceStore } from '@/domain/invoices/invoiceStore'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import {
  EMPTY_RANGE,
  invoiceMonths,
  balance,
  inRange,
  normalise,
  outstandingOf,
  rangeForMonth,
  rangeMonth,
  sumBy,
  type DateRange,
  invoicesNow,
} from '@/domain/invoices/invoices'
import type { Invoice } from '@/data/types'
import { ServerInvoicing } from './ServerInvoicing'
import { ToBill } from './ToBill'
import { billingGlance } from '@/domain/invoices/billing'
import { useInvoiceBook } from '@/domain/invoices/invoiceBook'
import { InvoiceMatrix } from './InvoiceMatrix'
import { InvoiceTable } from '@/shared/editors/invoices/InvoiceTable'
import { OutstandingList } from './OutstandingList'
import { useInvoiceActions } from '@/shared/editors/invoices/useInvoiceActions'
import { periodOf, periodOptions, rangeLabelOf, rangeOfPeriod, scopeLabel, statusPills as pillsOf } from './invoiceView'
import { InvoicePeek } from '@/shared/editors/invoices/InvoicePeek'
import { filterSummary } from '@/shared/lib/filterSummary'
import { FilterBar } from '@/shared/ui/FilterBar'

type Tab = 'Invoices' | 'To bill' | 'Client × month'
const TABS: Tab[] = ['Invoices', 'To bill', 'Client × month']

function Invoicing() {
  const { toast, openModal, closeModal } = useUi()
  const [client, setClient] = useState('all')
  const [range, setRange] = useState<DateRange>(EMPTY_RANGE)
  const [dates, setDates] = useState(false)
  const [status, setStatus] = useState('all')
  const [openId, setOpenId] = useState<string | null>(null)
  const clients = useClients()
  useInvoiceStore()
  const all = invoicesNow(clients)
  const navigate = useGo()
  const openClient = (code: string) => navigate({ to: '/clients/$clientCode', params: { clientCode: code } })
  const { tab: tabParam } = useSearch({ from: '/billing' })
  const tab: Tab = TABS.find((t) => t === tabParam) ?? 'Invoices'
  const setTab = (t: Tab) => navigate({ to: '/billing', search: t === 'Invoices' ? {} : { tab: t }, replace: true })
  const actions = useInvoiceActions(openClient)
  const newInvoice = () => actions.newInvoice(client)
  const send = actions.send
  const takePayment = (i: Invoice) =>
    actions.takePayment(i, () => {
      setClient(i.cl)
      setStatus('all')
      setTab('Invoices')
    })

  const filtered = client !== 'all' || !!range.from || !!range.to || status !== 'all'

  const inScope = useMemo(
    () => all.filter((i) => (client === 'all' || i.cl === client) && inRange(i, range)),
    [all, client, range],
  )
  const rows = useMemo(
    () => inScope.filter((i) => status === 'all' || i.st === status),
    [inScope, status],
  )
  const months = invoiceMonths(all)
  const toBill = billingGlance(clients, all).clientsToBill
  const month = rangeMonth(range, months)

  const invoiced = sumBy(rows, 'amt')
  const paid = sumBy(rows, 'paid')
  const out = outstandingOf(rows)
  const overdue = rows.filter((i) => i.st === 'overdue')

  const rangeLabel = rangeLabelOf(range, month)

  const scope = scopeLabel(client, rangeLabel, status)

  const clear = () => {
    setClient('all')
    setRange(EMPTY_RANGE)
    setDates(false)
    setStatus('all')
  }

  const setMonth = (m: string) => {
    setDates(false)
    setRange(rangeForMonth(m))
  }

  const exportInvoices = () => {
    const out = downloadCSV(csvName('invoices'), [
      ['Invoice', 'Client', 'Code', 'Month', 'Orders', 'Amount', 'Paid', 'Outstanding', 'Status', 'Issued'],
      ...rows.map((i) => [
        i.id,
        i.cl,
        i.code,
        i.m,
        i.orders,
        i.amt,
        i.paid,
        balance(i),
        labelOf(ISTATUS, i.st)[0],
        fmtDate(i.issued),
      ]),
    ])
    const n = out.rows.length - 1
    toast({ title: out.name, rec: 'Export', text: `${n} invoice${n === 1 ? '' : 's'}` })
  }

  const showOutstanding = () => {
    const owing = inScope.filter((i) => balance(i) > 0)
    openModal({
      title: `Still to collect: ${money(outstandingOf(owing))}`,
      body: <OutstandingList owing={owing} />,
      footer: (
        <>
          <Btn
            variant="outline"
            onClick={() => {
              closeModal()
              setStatus('overdue')
            }}
          >
            Just the overdue ones
          </Btn>
          <Btn onClick={closeModal}>Close</Btn>
        </>
      ),
    })
  }

  const statusPills = pillsOf(inScope)
  const period = periodOf(range, months, dates)
  const setPeriod = (v: string) => {
    setDates(v === 'custom')
    setRange(rangeOfPeriod(v, range))
  }
  const opened = all.find((i) => i.id === openId) ?? null
  const fromPeek = (run: (i: Invoice) => void) => (i: Invoice) => {
    setOpenId(null)
    run(i)
  }

  return (
    <>
      <PageHead
        title="Invoicing"
        actions={
          <>
            <Btn variant="outline" onClick={exportInvoices}>
              Export
            </Btn>
            <Btn onClick={newInvoice}>New invoice</Btn>
          </>
        }
      />

      <Tabs tabs={TABS.map((t): Tab | [Tab, number | null] => (t === 'To bill' ? [t, toBill || null] : t))} value={tab} onChange={setTab}>
        {tab === 'To bill' ? <ToBill all={all} clients={clients} onInvoice={actions.newInvoice} onClient={openClient} /> : <>
        <FilterBar
          label="Invoice filters"
          facets={
            <>
              <Combobox
                facet
                label="Client"
                value={client === 'all' ? '' : client}
                onChange={(v) => setClient(v || 'all')}
                options={clients.map((c) => [c.n, c.n] as const)}
              />
              <Select label="Period" className={inBar} value={period} onChange={setPeriod} options={periodOptions(months)} />
              {period === 'custom' ? (
                <>
                  <DatePicker
                    bar
                    label="Invoices issued from"
                    id="iv-from"
                    zone={TZ}
                    className="w-[158px]"
                    value={range.from ? parseIso(range.from) : null}
                    onChange={(d) => {
                      if (!d || isDate(d)) setRange((r) => normalise({ ...r, from: d && iso(d) }))
                    }}
                  />
                  <DatePicker
                    bar
                    label="Invoices issued to"
                    id="iv-to"
                    zone={TZ}
                    className="w-[158px]"
                    value={range.to ? parseIso(range.to) : null}
                    onChange={(d) => {
                      if (!d || isDate(d)) setRange((r) => normalise({ ...r, to: d && iso(d) }))
                    }}
                  />
                </>
              ) : null}
              <QuickViews
                views={statusPills.map(([key, label, count]) => ({ key, label, count, urgent: key === 'overdue' && !!count }))}
                active={status}
                onPick={setStatus}
              />
            </>
          }
          summary={filterSummary(rows.length, all.length, 'invoices', filtered ? [scope] : [])}
          onClear={filtered ? clear : undefined}
        />

        <div className="mb-4"><Kpis>
          <Kpi
            title="Invoiced"
            value={money(invoiced)}
            valueSize="var(--text-3xl)"
            detail={filtered ? `${rows.length} invoice${rows.length === 1 ? '' : 's'} · ${scope}` : `${rows.length} invoice${rows.length === 1 ? '' : 's'}`}
            onClick={() => setStatus('all')}
          />
          <Kpi
            title="Paid"
            value={money(paid)}
            valueSize="var(--text-3xl)"
            detail={`${invoiced ? Math.round((paid / invoiced) * 100) : 0}% collected`}
            onClick={() => setStatus('paid')}
          />
          <Kpi
            title="Outstanding"
            value={money(out)}
            valueSize="var(--text-3xl)"
            detail={out > 0 ? 'still to collect' : 'all paid'}
            onClick={showOutstanding}
          />
          <Kpi
            title="Overdue"
            value={money(outstandingOf(overdue))}
            valueSize="var(--text-3xl)"
            tone={overdue.length ? 'bad' : undefined}
            detail={`${overdue.length} invoice${overdue.length === 1 ? '' : 's'}`}
            detailTone={overdue.length ? 'bad' : undefined}
            onClick={() => setStatus('overdue')}
          />
        </Kpis></div>

        {tab === 'Invoices' ? (
          <>
            <InvoiceTable
              rows={rows}
              oneClient={client !== 'all'}
              onPay={takePayment}
              onSend={send}
              onOpen={(i) => setOpenId(i.id)}
              onClient={openClient}
              clients={clients}
              emptyText={`No invoices match ${scope}. Clear the filters, or pick another client or month in the grid.`}
              emptyAction={
                <Btn size="sm" variant="outline" onClick={clear}>
                  Clear filters
                </Btn>
              }
            />
            {rows.length ? (
              <Card padded top={14} className="flex flex-wrap items-baseline gap-x-6 gap-y-1 max-[639px]:grid">
                <span className="text-13">Total for {scope}</span>
                <b className="font-mono tabular-nums text-lg">{money(invoiced)}</b>
                <span className="font-mono tabular-nums">{money(paid)} paid</span>
                <span className={`font-mono tabular-nums ${out > 0 ? 'text-warning-strong' : ''}`}>{money(out)} outstanding</span>
              </Card>
            ) : null}
            <InvoicePeek invoice={opened} clients={clients} onClose={() => setOpenId(null)} onPay={fromPeek(takePayment)} onSend={fromPeek(send)} />
          </>
        ) : (
          <>
            <InvoiceMatrix
              all={all}
              months={months}
              clients={clients}
              client={client}
              month={month}
              range={range}
              status={status}
              setClient={setClient}
              setMonth={setMonth}
              onCell={() => setTab('Invoices')}
            />
          </>
        )}
        </>}
      </Tabs>
    </>
  )
}

export default function InvoicingRoute() {
  const server = useInvoiceBook().server
  return (
    <RequireCap cap="pricing">
      <ServerScreen title="Invoicing" needs={['invoices.view']} connected={server} server={<ServerInvoicing />} seed={<Invoicing />} />
    </RequireCap>
  )
}
